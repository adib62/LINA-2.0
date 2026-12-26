import express, { Router } from "express";
import * as fs from "fs";
import * as path from "path";

import { AVAILABLE_MODELS } from "../config/models";
import { getSettings, updateSettings, Settings } from "../services/settings";
import { getPersona, namaKatakana } from "../services/persona";
import {
    listThreads,
    getThread,
    createThread,
    updateThread,
    deleteThread,
    appendMessage
} from "../services/threads";
import { chatWithTools } from "../services/chat";
import { buildPrompt } from "../prompts/buildPrompt";
import { removeMemory, updateMemory } from "../services/memory";
import { buildKonteks } from "../services/context";
import { catatObrolan, jalankanBelajar, lupakanThread, sinkronBelajar, statusBelajar, renungkanSekarang } from "../services/learning";
import { knowledgeStore, slangStore, summaryStore } from "../services/learningStore";
import { getCurrentTime } from "../utils/time";
import { coerceResponse } from "../utils/json";
import { translateToJapanese } from "../services/translator";
import { generateVoice, listVoices } from "../services/voicevox";
import { bacaEmosi } from "../services/emosi";
import { bacakanLampiran, ringkasBilaPerlu, riwayatThread, tempelLampiran } from "../services/riwayat";
import { dibatalkan, pesanError } from "../utils/pesanError";
import { DEFAULT_INDONESIAN, DEFAULT_JAPANESE } from "../config/constants";
import { logError } from "../utils/logger";
import { runAgentTask, reviseAgentSession, finalizeAgentSession, getSession, hapusSesi, listSessions, FileContext } from "../services/agent";
import { extractFileText } from "../utils/fileText";
import { listReminders, createReminder, removeReminder, markDone } from "../services/reminder";
import { listEvents, createEvent, removeEvent, Rentang } from "../services/calendar";
import { parseWaktu } from "../utils/datetime";
import { OUTPUT_DIR, UPLOAD_DIR, ensureOutputDir } from "../config/paths";
import { runSchedulerOnce } from "../services/scheduler";
import { broadcast } from "../websocket/websocket";
import { getSystemStats } from "../services/systemStats";
import { captureScreenshot } from "../vision/screenshot";
import { batalkanTerakhir, putuskan, statusKepribadian } from "../services/kepribadian";
import { PersonaId } from "../services/persona";
import { catatMood } from "../services/mood";
import { orangStore } from "../services/orang";
import { sttCloudSiap, transkripCloud } from "../services/sttCloud";
import { panggilVision } from "../vision/client";
import { kameraAktif, matikanKamera } from "../vision/kamera";
import { VISION_SERVICE_URL } from "../config/env";
import { Readable } from "stream";

const router = Router();

/* ============================ MODELS ============================ */

router.get("/models", (_req, res) => {
    res.json({ success: true, models: AVAILABLE_MODELS });
});

/* ============================ SYSTEM ============================ */

router.get("/system", async (_req, res) => {
    try {
        res.json({ success: true, ...(await getSystemStats()) });
    } catch (error) {
        logError("Gagal membaca status sistem.", error);
        res.status(500).json({ success: false, error: "Gagal membaca status sistem." });
    }
});

/* ============================ SETTINGS ============================ */

router.get("/settings", (_req, res) => {
    res.json({ success: true, settings: getSettings(), groqSiap: sttCloudSiap() });
});

router.post("/settings", (req, res) => {
    const patch = req.body as Partial<Settings>;
    const settings = updateSettings(patch);

    // Beritahu semua tab yang lagi kebuka
    broadcast({ status: "SETTINGS_UPDATE", settings });

    res.json({ success: true, settings });
});

/* ============================ THREADS ============================ */

router.get("/threads", (_req, res) => {
    res.json({ success: true, threads: listThreads() });
});

router.get("/threads/:id", (req, res) => {
    const thread = getThread(req.params.id);

    if (!thread) {
        return res.status(404).json({ success: false, error: "Thread tidak ditemukan." });
    }

    res.json({ success: true, thread });
});

router.post("/threads", (req, res) => {
    const name = String(req.body?.name ?? "Chat baru");
    res.json({ success: true, thread: createThread(name) });
});

router.patch("/threads/:id", (req, res) => {
    const thread = updateThread(req.params.id, {
        name: req.body?.name,
        pinned: req.body?.pinned
    });

    if (!thread) {
        return res.status(404).json({ success: false, error: "Thread tidak ditemukan." });
    }

    res.json({ success: true, thread });
});

router.delete("/threads/:id", (req, res) => {
    const ok = deleteThread(req.params.id);

    if (!ok) {
        return res.status(404).json({ success: false, error: "Thread tidak ditemukan." });
    }

    lupakanThread(req.params.id);
    res.json({ success: true });
});

/* ============================ CHAT (TEKS) ============================ */

let chatAbort: AbortController | null = null;

router.post("/chat", async (req, res) => {
    const pesan = String(req.body?.pesan ?? "").trim();
    const threadId = req.body?.threadId ? String(req.body.threadId) : null;
    const wantVoice = req.body?.voice === true;

    if (!pesan) {
        return res.status(400).json({ success: false, error: "Pesan kosong." });
    }

    if (chatAbort) chatAbort.abort();
    chatAbort = new AbortController();
    const signal = chatAbort.signal;

    const settings = getSettings();
    const thread = threadId ? getThread(threadId) : undefined;
    const file = req.body?.file?.path && req.body?.file?.name
        ? { name: String(req.body.file.name).replace(/[\r\n]+/g, " "), path: String(req.body.file.path).replace(/[\r\n]+/g, " ") }
        : null;

    try {
        // Riwayat diambil per-thread, bukan global, biar tiap chat terpisah
        const riwayat = riwayatThread(thread, settings.persona);
        const isi = tempelLampiran(pesan, file);

        // Disimpan duluan, jadi pesannya gak hilang walau jawabannya gagal atau dibatalkan.
        if (thread) appendMessage(thread.id, "user", isi);

        const messages = await bacakanLampiran([
            { role: "system", content: buildPrompt(getCurrentTime(), await buildKonteks(pesan)) },
            ...riwayat,
            { role: "user", content: isi }
        ]);

        const outcome = await chatWithTools(messages, signal, {
            model: settings.model,
            effort: settings.effort
        });

        if (signal.aborted) {
            return res.json({ success: false, aborted: true });
        }

        let indo = DEFAULT_INDONESIAN;
        let jepang = DEFAULT_JAPANESE;

        // coerceResponse gak pernah null: kalau model gak balik JSON valid, teks
        // mentahnya dipakai apa adanya — jadi user tetap dapet jawaban, bukan "Maaf...".
        const parsed = coerceResponse(outcome.raw);

        if (parsed.indo) indo = parsed.indo;

        const jepangModel = parsed.jepang
            ? namaKatakana(parsed.jepang).replace(/[a-zA-Z0-9:]/g, "").trim()
            : "";

        if (wantVoice && settings.autoSpeak) {
            // Audio harus membacakan terjemahan dari teks Indonesia yang ditampilkan.
            jepang = await translateToJapanese(indo) || jepangModel || DEFAULT_JAPANESE;
        } else {
            jepang = jepangModel || DEFAULT_JAPANESE;
        }

        const ingatan = coerceResponse(outcome.memoryRaw);
        await updateMemory(
            ingatan.action || "none",
            ingatan.old_memory || "",
            ingatan.ingatan_baru || "",
            ingatan.topik || ""
        );

        catatObrolan(pesan, indo, thread?.id ?? null);
        catatMood(parsed.mood);

        if (thread) {
            appendMessage(thread.id, "assistant", indo, settings.persona);
            void ringkasBilaPerlu(thread.id, settings.model);
        }

        // Suara opsional: chat mode default diam, voice mode minta audio
        let audioBase64 = "";

        if (wantVoice && settings.autoSpeak) {
            try {
                audioBase64 = await generateVoice(jepang, getPersona().speakerId, signal, bacaEmosi(parsed.emosi), settings.persona);
            } catch (error) {
                logError("VoiceVox gagal, lanjut tanpa audio.", error);
            }
        }

        return res.json({
            success: true,
            indo,
            jepang,
            audioBase64,
            toolCall: outcome.toolCall ?? null,
            toolResult: outcome.toolResult ?? null,
            threadId: thread?.id ?? null
        });

    } catch (error) {
        if (dibatalkan(error, signal)) return res.json({ success: false, aborted: true });
        logError("Chat gagal!", error);
        return res.status(500).json({ success: false, error: pesanError(error) });
    }
});

/* ============================ UPLOAD ============================ */

/**
 * Terima file sebagai base64 dari frontend (FileReader).
 * Dibikin begini biar gak perlu nambah dependency multer.
 */
router.post("/upload", (req, res) => {
    try {
        const name = String(req.body?.name ?? "").trim();
        const data = String(req.body?.data ?? "");

        if (!name || !data) {
            return res.status(400).json({ success: false, error: "Nama atau data file kosong." });
        }

        // Buang path traversal — cuma ambil nama filenya
        const safeName = path.basename(name).replace(/[^\w.\- ]/g, "_");
        const base64 = data.includes(",") ? data.split(",")[1] : data;

        fs.mkdirSync(UPLOAD_DIR, { recursive: true });

        const target = path.join(UPLOAD_DIR, `${Date.now()}_${safeName}`);
        fs.writeFileSync(target, Buffer.from(base64, "base64"));

        return res.json({
            success: true,
            file: { name: safeName, path: target, size: fs.statSync(target).size }
        });

    } catch (error) {
        logError("Upload gagal!", error);
        return res.status(500).json({ success: false, error: "Gagal menyimpan file." });
    }
});

/* ============================ SCREENSHOT ============================ */

router.post("/screenshot", async (_req, res) => {
    try {
        const result = await captureScreenshot();
        return res.json({ success: true, result });
    } catch (error) {
        logError("Screenshot gagal!", error);
        return res.status(500).json({
            success: false,
            error: "Vision service tidak merespons. Pastikan vision-service jalan."
        });
    }
});

/* ============================ SUARA ============================ */

router.get("/voices", async (_req, res) => {
    try {
        res.json({ success: true, voices: await listVoices() });
    } catch {
        res.status(502).json({ success: false, error: "VOICEVOX belum siap." });
    }
});

/** Contoh suara buat tombol "Coba" di Pengaturan. */
router.post("/voices/coba", async (req, res) => {
    const id = Number(req.body?.id);
    if (!Number.isInteger(id)) {
        return res.status(400).json({ success: false, error: "ID suara tidak valid." });
    }
    try {
        const teks = `こんにちは、${getPersona().nama}です。今日もよろしくお願いします。`;
        return res.json({ success: true, audioBase64: await generateVoice(teks, id, AbortSignal.timeout(30_000), "normal", getSettings().persona) });
    } catch (error) {
        logError("Contoh suara gagal dibuat!", error);
        return res.status(502).json({ success: false, error: "VOICEVOX gagal membuat contoh suara." });
    }
});

/* ============================ MIC APLIKASI DESKTOP ============================ */

/** Rekaman PCM dari aplikasi desktop, ditulis jadi teks oleh Whisper di vision-service. */
router.post("/stt", express.raw({ type: "application/octet-stream", limit: "2mb" }), async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ success: false, error: "Rekaman kosong." });
    }
    // Pilihan Groq (lebih akurat); kalau gagal atau key-nya kosong, balik ke Whisper lokal.
    if (getSettings().sttCloud && sttCloudSiap()) {
        try {
            return res.json({ success: true, text: await transkripCloud(req.body) });
        } catch (error) {
            logError("STT Groq gagal, pakai Whisper lokal.", error);
        }
    }
    try {
        return res.json(await panggilVision("/stt", { body: new Uint8Array(req.body) }));
    } catch (error) {
        logError("Gagal mengubah suara jadi teks!", error);
        return res.status(502).json({ success: false, error: "Vision-service belum siap, jadi mic belum bisa dipakai." });
    }
});

/* ============================ MODE KAMERA ============================ */

router.get("/kamera", async (_req, res) => {
    res.json({ success: true, aktif: await kameraAktif() });
});

router.post("/kamera/mati", async (_req, res) => {
    await matikanKamera();
    res.json({ success: true, aktif: false });
});

/**
 * Gambar langsung dari mode kamera buat ditampilin di UI. Cuma buat halaman LINA sendiri:
 * <img> dari situs lain gak bawa header Origin, jadi dicek lewat Sec-Fetch-Site.
 * Kamera gak dinyalain di sini; kalau mode kamera mati, jawabannya 409.
 */
router.get("/kamera/stream", async (req, res) => {
    const situs = req.headers["sec-fetch-site"];
    if (situs && situs !== "same-origin" && situs !== "none") {
        return res.status(403).end();
    }
    const putus = new AbortController();
    req.on("close", () => putus.abort());
    try {
        const r = await fetch(`${VISION_SERVICE_URL}/stream`, { headers: { "X-LINA": "1" }, signal: putus.signal });
        if (!r.ok || !r.body) return res.status(409).end();
        res.setHeader("Content-Type", r.headers.get("content-type") ?? "multipart/x-mixed-replace; boundary=frame");
        res.setHeader("Cache-Control", "no-store");
        const arus = Readable.fromWeb(r.body as import("stream/web").ReadableStream);
        arus.on("error", () => res.end());
        arus.pipe(res);
    } catch {
        if (!res.headersSent) res.status(502).end();
        else res.end();
    }
});

/* ============================ REMINDER ============================ */

router.get("/reminders", (req, res) => {
    const includeDone = req.query.done === "true";
    res.json({ success: true, reminders: listReminders(includeDone) });
});

router.post("/reminders", (req, res) => {
    const text = String(req.body?.text ?? "").trim();
    const waktu = String(req.body?.waktu ?? "").trim();

    if (!text) {
        return res.status(400).json({ success: false, error: "Teks pengingat kosong." });
    }

    const parsed = parseWaktu(waktu);

    if (!parsed) {
        return res.status(400).json({
            success: false,
            error: `Waktu "${waktu}" tidak bisa dipahami.`
        });
    }

    res.json({
        success: true,
        reminder: createReminder(text, parsed.at),
        label: parsed.label
    });
});

router.delete("/reminders/:id", (req, res) => {
    const ok = removeReminder(req.params.id);

    if (!ok) {
        return res.status(404).json({ success: false, error: "Pengingat tidak ditemukan." });
    }

    res.json({ success: true });
});

router.post("/reminders/:id/done", (req, res) => {
    const r = markDone(req.params.id);

    if (!r) {
        return res.status(404).json({ success: false, error: "Pengingat tidak ditemukan." });
    }

    res.json({ success: true, reminder: r });
});

/* ============================ CALENDAR ============================ */

router.get("/calendar", (req, res) => {
    const rentang = String(req.query.rentang ?? "semua") as Rentang;
    res.json({ success: true, events: listEvents(rentang) });
});

router.post("/calendar", (req, res) => {
    const title = String(req.body?.title ?? "").trim();
    const waktu = String(req.body?.waktu ?? "").trim();

    if (!title) {
        return res.status(400).json({ success: false, error: "Judul acara kosong." });
    }

    const mulai = parseWaktu(waktu);

    if (!mulai) {
        return res.status(400).json({
            success: false,
            error: `Waktu "${waktu}" tidak bisa dipahami.`
        });
    }

    const selesaiTeks = String(req.body?.selesai ?? "").trim();
    const selesai = selesaiTeks ? parseWaktu(selesaiTeks, new Date(mulai.at)) : null;

    res.json({
        success: true,
        event: createEvent({
            title,
            startAt: mulai.at,
            endAt: selesai ? selesai.at : null,
            location: req.body?.location,
            note: req.body?.note
        }),
        label: mulai.label
    });
});

router.delete("/calendar/:id", (req, res) => {
    const ok = removeEvent(req.params.id);

    if (!ok) {
        return res.status(404).json({ success: false, error: "Jadwal tidak ditemukan." });
    }

    res.json({ success: true });
});

/* ============================ FILES (output office tools) ============================ */

router.get("/files", (_req, res) => {
    ensureOutputDir();

    const files = fs.readdirSync(OUTPUT_DIR)
        .map(name => {
            const stat = fs.statSync(path.join(OUTPUT_DIR, name));
            return { name, size: stat.size, mtime: stat.mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);

    res.json({ success: true, files });
});

router.get("/files/:name", (req, res) => {
    // basename supaya "../../../etc/passwd" tidak bisa keluar dari OUTPUT_DIR
    const safeName = path.basename(req.params.name);
    const filePath = path.join(OUTPUT_DIR, safeName);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ success: false, error: "File tidak ditemukan." });
    }

    res.download(filePath, safeName);
});

/* ============================ SCHEDULER (debug) ============================ */

router.post("/scheduler/run-once", async (_req, res) => {
    try {
        await runSchedulerOnce();
        res.json({ success: true, message: "Satu putaran scheduler dijalankan." });
    } catch (error) {
        logError("Trigger manual scheduler gagal!", error);
        res.status(500).json({ success: false, error: "Gagal menjalankan scheduler." });
    }
});

/* ============================ BELAJAR MANDIRI ============================ */

router.get("/learning", (_req, res) => {
    res.json({ success: true, ...statusBelajar() });
});

router.post("/learning/run", async (_req, res) => {
    try {
        res.json({ success: true, ...(await jalankanBelajar(true)) });
    } catch (error) {
        logError("Belajar manual gagal!", error);
        res.status(500).json({
            success: false,
            error: error instanceof Error ? error.message : "LINA gagal belajar."
        });
    }
});

/** id = id entri; buat ingatan (yang gak punya id) = teks ingatannya. */
/* Kepribadian yang tumbuh: buku harian tiap asisten, usulan perubahan, dan mood hari ini. */
const personaDari = (v: unknown): PersonaId => v === "kaito" ? "kaito" : "lina";

router.get("/kepribadian", (_req, res) => {
    res.json({ success: true, ...statusKepribadian() });
});

router.post("/kepribadian/renungkan", async (req, res) => {
    try {
        const baru = await renungkanSekarang(personaDari(req.body?.persona));
        res.json({ success: true, baru, ...statusKepribadian() });
    } catch (error) {
        logError("Renungan kepribadian gagal.", error);
        res.status(500).json({ success: false, error: pesanError(error) });
    }
});

router.post("/kepribadian/usulan/:id", (req, res) => {
    try {
        res.json({ success: true, usulan: putuskan(req.params.id, req.body?.terima === true) });
    } catch (error) {
        res.status(400).json({ success: false, error: pesanError(error) });
    }
});

router.post("/kepribadian/batal", (req, res) => {
    if (!batalkanTerakhir(personaDari(req.body?.persona))) {
        return res.status(400).json({ success: false, error: "Belum ada perubahan yang bisa dibatalin." });
    }
    res.json({ success: true, ...statusKepribadian() });
});

router.post("/learning/delete", (req, res) => {
    const id = String(req.body?.id ?? "");
    const hapus: Record<string, (id: string) => boolean> = {
        memori: removeMemory,
        gaul: x => slangStore.remove(x),
        pengetahuan: x => knowledgeStore.remove(x),
        ringkasan: x => summaryStore.remove(x),
        orang: x => orangStore.remove(x)
    };
    const jenis = String(req.body?.jenis ?? "");

    if (!Object.hasOwn(hapus, jenis) || !hapus[jenis](id)) {
        return res.status(404).json({ success: false, error: "Catatan tidak ditemukan." });
    }
    sinkronBelajar();
    res.json({ success: true });
});

/* ============================ AGENT ============================ */

let agentAbort: AbortController | null = null;

router.get("/agent/sessions", (_req, res) => {
    res.json({ success: true, sessions: listSessions() });
});

router.get("/agent/sessions/:id", (req, res) => {
    const session = getSession(req.params.id);

    if (!session) {
        return res.status(404).json({ success: false, error: "Sesi tidak ditemukan." });
    }

    res.json({ success: true, session });
});

router.delete("/agent/sessions/:id", (req, res) => {
    if (!hapusSesi(req.params.id)) {
        return res.status(404).json({ success: false, error: "Sesi tidak ditemukan atau masih berjalan." });
    }
    res.json({ success: true });
});

/** Batas lampiran per tugas — jaga-jaga biar prompt gabungannya gak kena 413/rate-limit Groq. */
const MAX_AGENT_FILES = 10;

router.post("/agent/run", async (req, res) => {
    const task = String(req.body?.task ?? "").trim();

    // "files" (array) — cara baru, bisa lampirin beberapa file sekaligus (misal beberapa
    // foto langkah-langkah). "file" (satu objek) masih diterima buat kompatibilitas lama.
    const rawFiles: Array<{ name?: string; path?: string }> = Array.isArray(req.body?.files)
        ? req.body.files
        : req.body?.file
            ? [req.body.file]
            : [];

    if (!task) {
        return res.status(400).json({ success: false, error: "Task kosong." });
    }

    if (rawFiles.length > MAX_AGENT_FILES) {
        return res.status(400).json({
            success: false,
            error: `Maksimal ${MAX_AGENT_FILES} lampiran per tugas.`
        });
    }

    if (agentAbort) agentAbort.abort();
    agentAbort = new AbortController();

    try {
        const fileContexts: FileContext[] = [];

        for (const file of rawFiles) {
            if (file?.path && file?.name) {
                fileContexts.push({ name: String(file.name), teks: await extractFileText(String(file.path)) });
            }
        }

        const session = await runAgentTask(
            task,
            agentAbort.signal,
            fileContexts.length > 0 ? fileContexts : undefined
        );
        return res.json({ success: true, session });
    } catch (error) {
        logError("Agent run gagal!", error);
        return res.status(500).json({ success: false, error: "Agent gagal dijalankan." });
    }
});

router.post("/agent/sessions/:id/revise", async (req, res) => {
    const text = String(req.body?.text ?? "").trim();
    const feedback = String(req.body?.feedback ?? "").trim();

    if (!text || !feedback) {
        return res.status(400).json({ success: false, error: "Teks draft atau feedback revisi kosong." });
    }

    try {
        const session = await reviseAgentSession(req.params.id, text, feedback);
        return res.json({ success: true, session });
    } catch (error) {
        logError("Revisi agent gagal!", error);
        return res.status(400).json({
            success: false,
            error: error instanceof Error ? error.message : "Gagal merevisi sesi."
        });
    }
});

router.post("/agent/sessions/:id/finalize", async (req, res) => {
    const text = String(req.body?.text ?? "").trim();

    if (!text) {
        return res.status(400).json({ success: false, error: "Teks final kosong." });
    }

    try {
        return res.json({ success: true, ...(await finalizeAgentSession(req.params.id, text)) });
    } catch (error) {
        logError("Finalisasi agent gagal!", error);
        return res.status(400).json({
            success: false,
            error: error instanceof Error ? error.message : "Gagal memfinalisasi sesi."
        });
    }
});

router.post("/agent/stop", (_req, res) => {
    if (agentAbort) {
        agentAbort.abort();
        agentAbort = null;
    }
    res.json({ success: true });
});

export default router;
