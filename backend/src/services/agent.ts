import * as fs from "fs";
import * as path from "path";
import { askGroq } from "./groq";
import { getPersona } from "./persona";
import { getSettings } from "./settings";
import { broadcast } from "../websocket/websocket";
import { ChatMessage } from "./history";
import { logError } from "../utils/logger";
import { extractJsonObject } from "../utils/json";
import { AVAILABLE_MODELS } from "../config/models";
import { GROQ_API_KEY } from "../config/env";
import { sendTelegramMessage, StatusTelegram } from "./telegram";
import { resolveOutputPath } from "../config/paths";
import { markdownKeDocx } from "../utils/markdownDocx";
import { pesanError } from "../utils/pesanError";
import { bacaJson, tulisJson } from "../utils/simpanJson";
import { readPrompt } from "../prompts/buildPrompt";
import { blokSumber, lupakanSumber, pasangPustaka, periksaKutipan, riset, saringSumber, Sumber } from "./risetAgent";

/**
 * Model buat sub-agent paralel, dipisah dari model chat biasa (`groq/compound`
 * gak masuk karena internalnya udah fan-out ke beberapa model sendiri).
 * Tiap sub-agent dijatah model beda giliran (round-robin) supaya limit token/menit
 * Groq (per-model, bukan per-akun) gak numpuk di satu model pas 2-5 sub-agent
 * nembak bersamaan. Tanpa GROQ_API_KEY, semua sub-agent pakai model yang dipilih pengguna.
 */
const SUB_AGENT_MODELS = AVAILABLE_MODELS
    .filter(m => GROQ_API_KEY !== "" && m.provider === "groq" && m.id !== "groq/compound")
    .map(m => m.id);

function pickSubAgentModel(index: number, fallback: string): string {
    if (SUB_AGENT_MODELS.length === 0) return fallback;
    return SUB_AGENT_MODELS[index % SUB_AGENT_MODELS.length];
}

/** Isi file yang dilampirkan pengguna buat konteks tugas (lihat utils/fileText.ts). */
export interface FileContext {
    name: string;
    /** Null kalau tipe filenya belum bisa diekstrak (misal gambar/docx). */
    teks: string | null;
}

export type AgentStatus = "queued" | "running" | "preview" | "done" | "failed";

export interface SubAgent {
    id: string;
    label: string;
    role: string;
    task: string;
    /** Kata kunci yang dicari di internet sebelum mulai nulis. */
    cari: string[];
    model: string;
    status: AgentStatus;
    progress: number;
    logs: string[];
    output?: string;
}

export interface AgentSession {
    id: string;
    task: string;
    status: AgentStatus;
    createdAt: number;
    agents: SubAgent[];
    summary?: string;
    /** Nama file Word hasil akhirnya, bisa diunduh lewat /api/files. */
    file?: string;
}

/** Draft utuh gampang lewat 2048 token; kalau mentok, ujungnya kepotong. */
const TULISAN_PANJANG = { maxTokens: 8192, timeoutMs: 120_000 };

/** Riwayat tugas disimpan ke disk, jadi drafnya gak hilang pas LINA ditutup. */
const MAX_SESI = 30;
const sesiPath = path.join(process.cwd(), "src", "data", "agent-sessions.json");
const sessions = new Map<string, AgentSession>(
    bacaJson<AgentSession[]>(sesiPath, []).map(s => [s.id, s.status === "running" ? gagalkan(s, "Terputus karena LINA ditutup.") : s])
);

function gagalkan(session: AgentSession, alasan: string): AgentSession {
    for (const a of session.agents) {
        if (a.status === "running" || a.status === "queued") Object.assign(a, { status: "failed", progress: 100 });
    }
    return Object.assign(session, { status: "failed", summary: alasan });
}

function simpanSesi(): void {
    for (const s of listSessions().slice(MAX_SESI)) sessions.delete(s.id);
    tulisJson(sesiPath, listSessions());
}

export function hapusSesi(id: string): boolean {
    const ada = sessions.get(id)?.status !== "running" && sessions.delete(id);
    if (ada) simpanSesi();
    return ada;
}

export function getSession(id: string): AgentSession | undefined {
    return sessions.get(id);
}

export function listSessions(): AgentSession[] {
    return [...sessions.values()].sort((a, b) => b.createdAt - a.createdAt);
}

function emit(session: AgentSession): void {
    broadcast({ status: "AGENT_UPDATE", session });
}

function log(session: AgentSession, agent: SubAgent, line: string): void {
    agent.logs.push(line);
    // Batasi log biar memori gak membengkak kalau task-nya panjang
    if (agent.logs.length > 60) agent.logs.shift();
    emit(session);
}

/**
 * Minta LLM memecah task jadi beberapa sub-agent.
 * Kalau gagal parse, jatuh ke pembagian default 3 agent.
 */
function withFileContext(text: string, fileContexts?: FileContext[]): string {
    if (!fileContexts || fileContexts.length === 0) return text;

    const blocks = fileContexts
        .map((fc, i) => {
            const label = fileContexts.length > 1 ? `LAMPIRAN ${i + 1}` : "LAMPIRAN";
            return fc.teks
                ? `[${label}: ${fc.name}]\n${fc.teks}`
                : `[${label}: ${fc.name}] (tipe file ini belum bisa dibaca otomatis)`;
        })
        .join("\n\n");

    return `${text}\n\n${blocks}`;
}

async function planAgents(
    task: string,
    signal: AbortSignal,
    fileContexts?: FileContext[]
): Promise<Array<{ label: string; role: string; task: string; cari: string[] }>> {

    const settings = getSettings();

    const messages: ChatMessage[] = [
        {
            role: "system",
            content:
                "Kamu adalah perencana tugas. Pecah tugas pengguna menjadi 2 sampai 5 sub-tugas " +
                "yang bisa dikerjakan PARALEL dan tidak saling bergantung.\n\n" +
                "Kalau ada satu atau lebih [LAMPIRAN] di pesan pengguna (bisa berupa deskripsi " +
                "beberapa foto berurutan), pastikan sub-tugas yang kamu susun benar-benar " +
                "memanfaatkan isi semua lampiran itu, bukan cuma tugas umum.\n\n" +
                "Balas HANYA JSON dengan bentuk:\n" +
                '{"agents":[{"label":"RESEARCH","role":"peneliti yang mengumpulkan fakta",' +
                '"task":"kumpulkan fakta tentang X","cari":["dampak X terhadap Y"]}]}\n\n' +
                "Aturan:\n" +
                "- label: SATU KATA huruf kapital (RESEARCH, ANALYSIS, WRITER, REVIEW, OUTLINE).\n" +
                "- role: deskripsi singkat peran agen tersebut.\n" +
                "- task: instruksi konkret untuk agen tersebut. Kalau task-nya berupa penulisan " +
                "(laporan/makalah/ringkasan), sebutkan gaya & format di bawah ini di dalam instruksinya.\n" +
                "- cari: 1-2 kata kunci untuk dicari di jurnal dan Wikipedia, 3-6 kata, spesifik ke topik. Tulis lengkap, " +
                "JANGAN disingkat (\"kecerdasan buatan\", bukan \"AI\"), tanpa nama orang atau data pribadi. Buat berbeda " +
                "antar agen. Hasilnya dibagikan ke semua agen. Kosongkan [] kalau tugasnya tidak butuh fakta dari luar, " +
                "misalnya cuma menyusun ulang lampiran.\n" +
                "- Jangan bikin sub-tugas yang harus menunggu hasil sub-tugas lain.\n\n" +
                readPrompt("report-style")
        },
        { role: "user", content: withFileContext(task, fileContexts) }
    ];

    const raw = await askGroq(messages, signal, {
        model: settings.model,
        effort: settings.effort,
        jsonMode: true
    });

    try {
        // Toleran: NVIDIA/Llama kadang bungkus JSON pakai code-fence / teks tambahan.
        const parsed = JSON.parse(extractJsonObject(raw) ?? raw);
        const agents = Array.isArray(parsed?.agents) ? parsed.agents : [];

        const cleaned = agents
            .filter((a: any) => a && a.task)
            .slice(0, 5)
            .map((a: any) => ({
                label: String(a.label || "AGENT").toUpperCase().slice(0, 12),
                role: String(a.role || "asisten"),
                task: String(a.task),
                cari: (Array.isArray(a.cari) ? a.cari : []).map((q: unknown) => String(q).trim()).filter(Boolean).slice(0, 2)
            }));

        if (cleaned.length > 0) return cleaned;
    } catch (error) {
        logError("Gagal parse rencana agent, pakai fallback.", error);
    }

    return [
        { label: "RESEARCH", role: "peneliti", task: `Kumpulkan poin penting untuk: ${task}`, cari: [task.slice(0, 80)] },
        { label: "ANALYSIS", role: "penganalisis", task: `Analisis dan susun kerangka untuk: ${task}`, cari: [] },
        { label: "WRITER", role: "penulis", task: `Tulis draf jawaban untuk: ${task}`, cari: [] }
    ];
}

async function runSubAgent(
    session: AgentSession,
    agent: SubAgent,
    sumber: Sumber[],
    signal: AbortSignal,
    fileContexts?: FileContext[]
): Promise<void> {

    const settings = getSettings();

    agent.status = "running";
    agent.progress = 5;
    log(session, agent, `Sub-agent ${agent.label} dijalankan (model: ${agent.model}).`);

    // Progress semu supaya bar-nya bergerak selama nunggu LLM
    const ticker = setInterval(() => {
        if (agent.progress < 90) {
            agent.progress = Math.min(90, agent.progress + Math.random() * 8);
            emit(session);
        }
    }, 700);

    try {
        log(session, agent, "Mengirim instruksi ke model...");

        const output = await askGroq(
            [
                {
                    role: "system",
                    content:
                        `Kamu adalah sub-agent "${agent.label}" milik ${getPersona().nama}. Peranmu: ${agent.role}. ` +
                        "Kerjakan HANYA bagianmu. Jawab ringkas, padat, dalam Bahasa Indonesia. " +
                        "Jangan menyapa, jangan basa-basi, langsung isi.\n\n" +
                        readPrompt("report-style")
                },
                { role: "user", content: withFileContext(agent.task, fileContexts) + blokSumber(sumber) }
            ],
            signal,
            { model: agent.model, effort: settings.effort, jsonMode: false }
        );

        clearInterval(ticker);

        agent.output = output.trim();
        agent.progress = 100;
        agent.status = "done";

        log(session, agent, `Selesai. ${agent.output.length} karakter dihasilkan.`);

    } catch (error) {
        clearInterval(ticker);
        agent.status = "failed";
        agent.progress = 100;
        log(
            session,
            agent,
            `Gagal: ${error instanceof Error ? error.message : "error tidak diketahui"}`
        );
    }
}

/** Orchestrator: rencanakan, spawn paralel, lalu gabungkan hasilnya. */
export async function runAgentTask(
    task: string,
    signal: AbortSignal,
    fileContexts?: FileContext[]
): Promise<AgentSession> {

    const session: AgentSession = {
        id: `ag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        task,
        status: "running",
        createdAt: Date.now(),
        agents: []
    };

    sessions.set(session.id, session);
    emit(session);

    try {
        await kerjakan(session, signal, fileContexts);
    } catch (error) {
        // Distop atau gagal di tengah jalan: sesinya harus berhenti juga di tampilan.
        if (!signal.aborted) logError("Tugas agent gagal.", error);
        gagalkan(session, signal.aborted ? "Dihentikan." : pesanError(error));
    } finally {
        lupakanSumber(session.id);
    }

    emit(session);
    simpanSesi();
    return session;
}

async function kerjakan(session: AgentSession, signal: AbortSignal, fileContexts?: FileContext[]): Promise<void> {
    const settings = getSettings();
    const { task } = session;

    // 1. Rencanakan
    const plan = await planAgents(task, signal, fileContexts);

    session.agents = plan.map((p, i) => ({
        id: `A${i + 1}`,
        label: p.label,
        role: p.role,
        task: p.task,
        cari: p.cari,
        model: pickSubAgentModel(i, settings.model),
        status: "queued",
        progress: 0,
        logs: []
    }));

    emit(session);

    // 2. Cari bahan di internet dulu, hasilnya dibagi ke semua sub-agent
    const ketemu = await Promise.all(
        session.agents.map(agent => riset(session.id, agent.cari, baris => log(session, agent, baris)))
    );
    const sumber = await saringSumber(session.id, task, [...new Set(ketemu.flat())], signal, settings.model);
    for (const agent of session.agents) {
        if (agent.cari.length > 0) log(session, agent, `${sumber.length} sumber relevan dipakai bersama.`);
    }

    // 3. Jalankan semua sub-agent berbarengan
    await Promise.all(
        session.agents.map(agent => runSubAgent(session, agent, sumber, signal, fileContexts))
    );

    signal.throwIfAborted();

    // 4. Gabungkan hasil
    const finished = session.agents.filter(a => a.status === "done");

    if (finished.length === 0) {
        session.status = "failed";
        session.summary = "Semua sub-agent gagal dijalankan.";
        return;
    }

    const combined = finished
        .map(a => `### ${a.label}\n${a.output}`)
        .join("\n\n");

    try {
        session.summary = (
            await askGroq(
                [
                    {
                        role: "system",
                        content:
                            `Kamu adalah ${getPersona().nama}, orchestrator. Gabungkan hasil sub-agent di bawah ` +
                            "menjadi satu jawaban akhir yang rapi dan enak dibaca untuk pengguna. " +
                            "Bahasa Indonesia. Jangan sebut-sebut soal sub-agent.\n" +
                            "Pertahankan nomor sumber seperti [1] persis di pernyataannya masing-masing. Jangan menambah " +
                            "nomor, peneliti, jurnal, atau angka statistik baru, dan jangan menulis daftar pustaka karena " +
                            "itu disusun otomatis.\n\n" +
                            readPrompt("report-style")
                    },
                    { role: "user", content: `Tugas asli: ${task}\n\n${combined}` }
                ],
                signal,
                { model: settings.model, effort: settings.effort, jsonMode: false, ...TULISAN_PANJANG }
            )
        ).trim();

        try {
            session.summary = await periksaKutipan(session.id, session.summary, signal, settings.model);
        } catch (error) {
            logError("Kutipan gagal diperiksa.", error);
            session.summary += "\n\n> Catatan: kutipan di draft ini belum sempat dicocokkan dengan sumbernya.";
        }
        session.summary = pasangPustaka(session.id, session.summary);
        session.status = "preview";
    } catch (error) {
        if (signal.aborted) throw error;
        logError("Gagal menyusun ringkasan agent.", error);
        session.summary = pasangPustaka(session.id, combined);
        session.status = "preview";
    }
}

/**
 * Revisi draft preview berdasarkan feedback pengguna — LLM nulis ulang draftnya.
 * `currentText` diambil dari textarea di frontend (bukan session.summary), biar
 * editan manual yang belum disimpan tetep jadi basis revisi. Sesi tetap di status
 * "preview" setelahnya, jadi bisa direvisi lagi atau langsung difinalisasi.
 */
export async function reviseAgentSession(id: string, currentText: string, feedback: string): Promise<AgentSession> {
    const session = sessions.get(id);

    if (!session) {
        throw new Error("Sesi tidak ditemukan.");
    }

    if (session.status !== "preview") {
        throw new Error(`Sesi berstatus "${session.status}", cuma bisa direvisi dari status "preview".`);
    }

    const settings = getSettings();

    const revised = await askGroq(
        [
            {
                role: "system",
                content:
                    `Kamu adalah ${getPersona().nama}. Di bawah ada draft hasil tugas yang sudah ada, dan feedback ` +
                    "revisi dari pengguna. Tulis ulang draftnya supaya sesuai feedback itu. Balas HANYA " +
                    "teks hasil revisi final dalam Bahasa Indonesia — tanpa embel-embel seperti " +
                    "'berikut hasil revisinya' atau catatan soal proses revisi. Nomor sumber seperti [1] dan isi " +
                    "Daftar Pustaka jangan ditambah atau dikarang; pertahankan apa adanya kecuali diminta mengubahnya.\n\n" +
                    readPrompt("report-style")
            },
            {
                role: "user",
                content: `Draft saat ini:\n${currentText}\n\nFeedback/revisi yang diminta:\n${feedback}`
            }
        ],
        new AbortController().signal,
        { model: settings.model, effort: settings.effort, jsonMode: false, ...TULISAN_PANJANG }
    );

    session.summary = revised.trim();
    emit(session);
    simpanSesi();

    return session;
}

/**
 * Finalisasi hasil Agent Mode setelah pengguna meninjau/mengedit preview-nya.
 * Teks yang dikirim dianggap final apa adanya (gak diproses ulang LLM), lalu
 * disimpan jadi Word dan dikirim ke Telegram kalau diaktifkan dan sudah dikonfigurasi.
 */
export async function finalizeAgentSession(
    id: string,
    finalText: string
): Promise<{ session: AgentSession; telegram: StatusTelegram }> {
    const session = sessions.get(id);

    if (!session) {
        throw new Error("Sesi tidak ditemukan.");
    }

    if (session.status !== "preview") {
        throw new Error(`Sesi berstatus "${session.status}", cuma bisa difinalisasi dari status "preview".`);
    }

    session.summary = finalText.trim();

    const judul = session.summary.match(/^#\s+(.+)$/m)?.[1] ?? session.task;
    const tujuan = resolveOutputPath(judul.replace(/[*_`]/g, "").slice(0, 60).trim(), "docx");
    fs.writeFileSync(tujuan, await markdownKeDocx(session.summary));

    session.file = path.basename(tujuan);
    session.status = "done";
    emit(session);
    simpanSesi();

    return { session, telegram: await sendTelegramMessage(session.summary) };
}
