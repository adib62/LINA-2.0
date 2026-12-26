import * as path from "path";

import { askGroq } from "./groq";
import { getSettings } from "./settings";
import { getPersona, pakaiNama } from "./persona";
import { bacaEmosi, Emosi, PROMPT_EMOSI } from "./emosi";
import { adaKlien, broadcast } from "../websocket/websocket";
import { generateVoice } from "./voicevox";
import { parseGroqResponse } from "../utils/json";
import { formatWaktu, jarakWaktu } from "../utils/datetime";
import { logError, logInfo } from "../utils/logger";
import { bacaJson, tulisJson } from "../utils/simpanJson";
import { readPrompt } from "../prompts/buildPrompt";
import { konteksDiri } from "./kepribadian";
import { dueReminders, listReminders, markNotified as markReminderNotified, Reminder } from "./reminder";
import { listEvents, upcomingEvents, markNotified as markEventNotified, CalendarEvent } from "./calendar";
import { listTugas, namaTugas, tandaiDiingatkan, Tugas, tugasPerluDiingatkan } from "./tugas";
import { ambilCuaca, susunJawabanCuaca } from "./cuaca";

/* =====================================================================
   KONFIGURASI
   ===================================================================== */

/** Seberapa sering scheduler jalan. Spec: mulai dari 1-5 menit. */
const TICK_MS = 60 * 1000;

/** Reminder dicek maju sejauh satu tick, supaya tidak ada yang kelewat di antara dua putaran. */
const REMINDER_LEAD_MS = TICK_MS;

/** Event kalender diberi tahu 15 menit sebelum mulai (contoh dari spec). */
const CALENDAR_LEAD_MS = 15 * 60 * 1000;

/** Maksimal 1 notifikasi per 10 menit, kecuali ada yang urgent. */
const RATE_LIMIT_MS = 10 * 60 * 1000;

/** Event dianggap urgent kalau mulai dalam 5 menit ke depan. */
const CALENDAR_URGENT_MS = 5 * 60 * 1000;

/** Tugas dianggap urgent kalau deadline-nya tinggal 3 jam. */
const TUGAS_URGENT_MS = 3 * 60 * 60 * 1000;

/* =====================================================================
   STATE — kapan terakhir kali benar-benar mendorong notifikasi.
   Disimpan ke disk supaya restart backend tidak mereset rate limit.
   ===================================================================== */

interface SchedulerState {
    lastNotifyAt: number;
    /** Tanggal (YYYY-MM-DD) sapaan pagi terakhir. */
    sapaPagi?: string;
}

const statePath = path.join(process.cwd(), "src", "data", "scheduler-state.json");

const loadState = (): SchedulerState => ({ lastNotifyAt: 0, ...bacaJson<Partial<SchedulerState>>(statePath, {}) });
const saveState = (state: SchedulerState): void => tulisJson(statePath, state);

let state = loadState();

/* =====================================================================
   CANDIDATE — bentuk seragam dari checker manapun sebelum masuk decision logic
   ===================================================================== */

interface Candidate {
    kind: "reminder" | "calendar" | "tugas";
    id: string;
    /** Kalimat mentah yang dikirim ke AI core sebagai bahan, bukan hasil akhir. */
    context: string;
    urgent: boolean;
}

/* =====================================================================
   CHECKERS
   ===================================================================== */

function checkReminder(): { shouldNotify: boolean; candidates: Candidate[] } {
    const items: Reminder[] = dueReminders(REMINDER_LEAD_MS);

    const candidates: Candidate[] = items.map(r => ({
        kind: "reminder",
        id: r.id,
        urgent: r.dueAt <= Date.now(),
        context: `Pengingat "${r.text}" (${jarakWaktu(r.dueAt)}).`
    }));

    return { shouldNotify: candidates.length > 0, candidates };
}

function checkCalendar(): { shouldNotify: boolean; candidates: Candidate[] } {
    const items: CalendarEvent[] = upcomingEvents(CALENDAR_LEAD_MS);

    const candidates: Candidate[] = items.map(e => ({
        kind: "calendar",
        id: e.id,
        urgent: e.startAt - Date.now() <= CALENDAR_URGENT_MS,
        context:
            `Jadwal "${e.title}" ${jarakWaktu(e.startAt)}` +
            (e.location ? ` di ${e.location}` : "") + "."
    }));

    return { shouldNotify: candidates.length > 0, candidates };
}

function checkTugas(): { shouldNotify: boolean; candidates: Candidate[] } {
    const items: Tugas[] = tugasPerluDiingatkan();

    const candidates: Candidate[] = items.map(t => ({
        kind: "tugas",
        id: t.id,
        urgent: t.deadline - Date.now() <= TUGAS_URGENT_MS,
        context: t.deadline <= Date.now()
            ? `Deadline tugas "${namaTugas(t)}" sudah lewat (${jarakWaktu(t.deadline)}) dan belum ditandai selesai. Tanyakan sudah dikumpul atau belum.`
            : `Tugas "${namaTugas(t)}" deadline-nya ${formatWaktu(new Date(t.deadline))} (${jarakWaktu(t.deadline)}).`
    }));

    return { shouldNotify: candidates.length > 0, candidates };
}

/* =====================================================================
   AI CORE — generate pesan natural pakai personality LINA.
   Sengaja TIDAK memuat daftar tool: sistem inisiatif tidak boleh
   memanggil tool reaktif (office, dsb), cuma boleh bicara.
   ===================================================================== */

async function generateNotificationMessage(
    candidates: Candidate[],
    arahan = `Kamu baru teringat sendiri hal-hal berikut dan ingin menyampaikannya
ke pengguna TANPA diminta lebih dulu:`
): Promise<{ indo: string; jepang: string; emosi: Emosi }> {
    const settings = getSettings();
    const persona = getPersona();
    const personality = pakaiNama(readPrompt("personality"));
    const character = readPrompt(settings.persona === "lina" ? "persona-lina" : "persona-kaito");
    const japanese = readPrompt("japanes");

    const daftar = candidates.map(c => `- ${c.context}`).join("\n");

    const systemPrompt = `
${personality}
${japanese}

${persona.identitas}
${konteksDiri(settings.persona)}
${character}
${persona.gayaJepang}
${PROMPT_EMOSI}

KONTEKS SAAT INI:

${arahan}

${daftar}

Sampaikan secara natural, singkat, dan hangat sesuai kepribadianmu.
Jangan pakai kata "notifikasi", "sistem", atau "pengingat otomatis" —
anggap ini benar-benar hal yang baru kamu ingat sendiri.
Kalau lebih dari satu hal, gabungkan jadi satu kalimat yang enak dibaca,
jangan didaftar satu-satu pakai bullet.

WAJIB balas HANYA JSON dengan bentuk:
{"indo":"...","jepang":"...","emosi":"..."}
`.trim();

    // NVIDIA mati atau internet putus gak boleh bikin pengingatnya ikut ketahan.
    const raw = await askGroq(
        [{ role: "system", content: systemPrompt }],
        new AbortController().signal,
        { model: settings.model, effort: "low", jsonMode: true, timeoutMs: 20_000 }
    ).catch(error => {
        logError("Scheduler: LLM gagal, pengingat disampaikan apa adanya.", error);
        return "";
    });

    const parsed = parseGroqResponse(raw);

    if (parsed?.indo) {
        return { indo: parsed.indo, jepang: parsed.jepang || "ボス、お知らせがあります。", emosi: bacaEmosi(parsed.emosi) };
    }

    // Fallback kalau LLM ngaco — tetap kasih tahu pengguna, jangan diam saja
    const fallback = candidates.map(c => c.context).join(" ");
    return { indo: fallback, jepang: "ボス、お知らせがあります。画面を見てください。", emosi: "normal" };
}

/* =====================================================================
   PUSH MECHANISM
   ===================================================================== */

async function pushNotification(candidates: Candidate[], arahan?: string): Promise<void> {
    const settings = getSettings();
    const { indo, jepang, emosi } = await generateNotificationMessage(candidates, arahan);

    let audioBase64 = "";

    if (settings.autoSpeak) {
        try {
            audioBase64 = await generateVoice(jepang, getPersona().speakerId, new AbortController().signal, emosi, settings.persona);
        } catch (error) {
            logError("Scheduler: VoiceVox gagal, notifikasi dikirim tanpa audio.", error);
        }
    }

    broadcast({
        status: "INITIATIVE",
        indo,
        jepang,
        audioBase64,
        items: candidates.map(c => ({ kind: c.kind, id: c.id, context: c.context }))
    });

    logInfo(`🔔 Inisiatif terkirim: ${indo}`);
}

/* =====================================================================
   SAPAAN PAGI — sekali sehari, pas pertama kali LINA kebuka setelah jamnya (sampai jam 12).
   ===================================================================== */

const tanggal = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const jamMenit = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Bahan sapaan pagi: jadwal & pengingat hari ini, plus cuaca kalau kotanya diisi. */
export async function bahanSapaPagi(sekarang = new Date()): Promise<Candidate[]> {
    const settings = getSettings();
    const besok = new Date(sekarang); besok.setHours(24, 0, 0, 0);
    const bahan: Candidate[] = [];

    for (const e of listEvents("hari-ini")) {
        bahan.push({ kind: "calendar", id: e.id, urgent: false,
            context: `Jadwal hari ini: "${e.title}" jam ${jamMenit(new Date(e.startAt))}${e.location ? ` di ${e.location}` : ""}.` });
    }
    for (const r of listReminders().filter(r => r.dueAt >= sekarang.getTime() && r.dueAt < besok.getTime())) {
        bahan.push({ kind: "reminder", id: r.id, urgent: false,
            context: `Pengingat hari ini: "${r.text}" jam ${jamMenit(new Date(r.dueAt))}.` });
    }
    for (const t of listTugas().filter(t => t.deadline >= sekarang.getTime() && t.deadline < besok.getTime())) {
        bahan.push({ kind: "tugas", id: t.id, urgent: false,
            context: `Deadline tugas hari ini: "${namaTugas(t)}" jam ${jamMenit(new Date(t.deadline))}.` });
    }
    if (settings.kota) {
        try {
            const data = await ambilCuaca(settings.kota);
            if (data) bahan.push({ kind: "reminder", id: "cuaca", urgent: false, context: susunJawabanCuaca(data, "cuaca hari ini") });
        } catch (error) {
            logError("Sapaan pagi: cuaca gagal diambil.", error);
        }
    }
    if (bahan.length === 0) {
        bahan.push({ kind: "reminder", id: "kosong", urgent: false, context: "Hari ini gak ada jadwal atau pengingat yang tercatat." });
    }
    return bahan;
}

async function sapaPagi(): Promise<boolean> {
    const settings = getSettings();
    const sekarang = new Date();
    const hariIni = tanggal(sekarang);
    if (!settings.sapaPagi || state.sapaPagi === hariIni) return false;
    if (jamMenit(sekarang) < settings.jamSapaPagi || sekarang.getHours() >= 12) return false;

    // Ditandai duluan: kalau gagal, gak dicoba terus tiap menit.
    state = { ...state, sapaPagi: hariIni, lastNotifyAt: Date.now() };
    saveState(state);

    await pushNotification(await bahanSapaPagi(sekarang),
        "Ini sapaan pagi buat pengguna, sekali sehari. Sapa selamat pagi, lalu sampaikan rangkuman hari ini " +
        "dari bahan di bawah secara singkat (maksimal 3 kalimat). Cuaca cukup inti dan saran kecil (misal bawa payung).");
    return true;
}

/* =====================================================================
   DECISION LOGIC
   ===================================================================== */

let ticking = false;

async function runCycle(): Promise<void> {
    // Jangan tumpang tindih kalau satu putaran belum selesai (misal VoiceVox lambat)
    if (ticking) return;
    ticking = true;

    try {
        const settings = getSettings();

        if (!settings.initiativeEnabled) return;

        // Belum ada layar yang terhubung: ditahan dulu, jangan sampai dianggap udah disampaikan.
        if (!adaKlien()) return;

        if (await sapaPagi()) return;

        const reminderResult = checkReminder();
        const calendarResult = checkCalendar();

        const candidates = [...reminderResult.candidates, ...calendarResult.candidates, ...checkTugas().candidates];

        if (candidates.length === 0) return;

        const urgent = candidates.some(c => c.urgent);
        const now = Date.now();
        const sejakTerakhir = now - state.lastNotifyAt;

        if (!urgent && sejakTerakhir < RATE_LIMIT_MS) {
            // Belum waktunya notif lagi. Candidate TIDAK ditandai notified,
            // jadi akan dicoba ulang di tick berikutnya — dan kalau sudah
            // semakin dekat/lewat, bisa jadi urgent dan menembus rate limit.
            logInfo(
                `🔕 Inisiatif ditahan (rate limit), ${candidates.length} item menunggu.`
            );
            return;
        }

        await pushNotification(candidates);

        for (const c of candidates) {
            if (c.kind === "reminder") markReminderNotified(c.id);
            else if (c.kind === "tugas") tandaiDiingatkan(c.id, now);
            else markEventNotified(c.id);
        }

        state = { ...state, lastNotifyAt: now };
        saveState(state);

    } catch (error) {
        logError("Scheduler gagal jalan satu putaran.", error);
    } finally {
        ticking = false;
    }
}

/* =====================================================================
   LIFECYCLE
   ===================================================================== */

let timer: ReturnType<typeof setInterval> | null = null;

export function startScheduler(): void {
    if (timer) return; // sudah jalan

    timer = setInterval(runCycle, TICK_MS);
    logInfo(`⏰ Scheduler inisiatif aktif, interval ${TICK_MS / 1000} detik.`);
}

export function stopScheduler(): void {
    if (timer) {
        clearInterval(timer);
        timer = null;
    }
}

/** Dipakai endpoint/tool buat trigger manual pas testing, di luar jadwal. */
export function runSchedulerOnce(): Promise<void> {
    return runCycle();
}
