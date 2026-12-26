import express from 'express';
import cors from 'cors';
import path from 'path';

import { HOST, PORT } from './config/env';
import { addHistory, riwayatUntuk } from './services/history';
import { setupWebsocketServer, kirimKeFrontend, broadcast } from './websocket/websocket';
import { generateVoice, pecahKalimat } from './services/voicevox';
import { bacaEmosi, Emosi } from './services/emosi';
import { initMemory, updateMemory } from './services/memory';
import { initVaultIndex } from './services/vaultIndex';
import { buildKonteks } from './services/context';
import { catatObrolan, startLearning } from './services/learning';
import { buildPrompt } from './prompts/buildPrompt';
import { catatMood } from './services/mood';
import { chatWithTools } from './services/chat';
import { translateToJapanese } from './services/translator';
import { asalDiizinkan } from './utils/asalLokal';
import { getCurrentTime } from './utils/time';
import { coerceResponse } from './utils/json';
import { dibatalkan, pesanError } from './utils/pesanError';
import { logRawResponse, logError, logInfo } from './utils/logger';
import { VOICE_SPEED, DEFAULT_JAPANESE, DEFAULT_INDONESIAN, VOICE_EXCLUDED_TOOLS } from './config/constants';
import { ChatMessage } from './services/history';
import { registerTools } from './tools';
import { getSettings } from './services/settings';
import { getPersona, namaKatakana } from './services/persona';
import { startScheduler } from './services/scheduler';
import { promptsSourceInfo } from './prompts/buildPrompt';
import apiRouter from './routes/api';

const app = express();
app.use((req, res, next) => {
    if (asalDiizinkan(req)) return next();
    res.status(403).json({ success: false, error: "Permintaan dari situs lain ditolak." });
});
// Origin yang sampai sini udah lolos saringan di atas.
app.use(cors());
// Batas dinaikkan karena upload file dikirim sebagai base64 di body JSON
app.use(express.json({ limit: '25mb' }));

// Sajikan frontend langsung dari backend, jadi cukup buka http://localhost:5000
app.use(express.static(path.join(process.cwd(), '..', 'frontend')));

// Registrasi tool SEKALI saja, sebelum server jalan
const tools = registerTools();

console.log("========== REGISTERED TOOLS ==========");
console.log(tools.map(t => t.name).join("\n"));
console.log("======================================");

app.use("/api", apiRouter);

const server = app.listen(PORT, HOST, async () => {
    console.log("==================================================");
    console.log("🤖 L.I.N.A. CORE BACKEND v38.0");
    console.log(`🚀 API & WebSocket aktif di port ${PORT}`);
    console.log(`🖥  UI: http://localhost:${PORT}`);
    console.log(`ℹ  VoiceVox: chmod +x ~/.voicevox/VOICEVOX.AppImage`);
    console.log(`📓 Prompts dibaca dari: ${promptsSourceInfo()}`);
    console.log("==================================================");
    await initMemory();
    initVaultIndex();
    startScheduler();
    startLearning();
});

let currentAbortController: AbortController | null = null;

setupWebsocketServer(server, () => {
    if (currentAbortController) {
        currentAbortController.abort();
        currentAbortController = null;
    }
});

/**
 * Endpoint voice mode: jawaban dikirim lewat WebSocket bareng audio.
 * Chat mode pakai POST /api/chat yang balikin teks langsung.
 */
app.post('/api/tanya', async (req, res) => {
    const pesan = String(req.body?.pesan ?? "").trim();
    const voice_id = req.body?.voice_id;

    if (!pesan) return res.status(400).json({ success: false, error: "Pesan kosong." });

    const settings = getSettings();
    const speakerId = voice_id ? parseInt(voice_id) : getPersona().speakerId;

    if (currentAbortController) {
        currentAbortController.abort();
    }

    currentAbortController = new AbortController();
    const signal = currentAbortController.signal;

    try {
        const waktuSekarang = getCurrentTime();
        const konteksRelevan = await buildKonteks(pesan);
        const sifatLina = buildPrompt(waktuSekarang, konteksRelevan, VOICE_EXCLUDED_TOOLS);

        const messagesForGroq: ChatMessage[] = [
            { role: "system", content: sifatLina },
            ...riwayatUntuk(settings.persona),
            { role: "user", content: pesan }
        ];

        const outcome = await chatWithTools(messagesForGroq, signal, {
            model: settings.model,
            effort: settings.effort
        });

        const raw = outcome.raw;

        if (signal.aborted) {
            console.log("🛑 Chat dibatalkan");
            return res.json({ success: false });
        }

        addHistory("user", pesan);
        addHistory("assistant", raw, settings.persona);

        logRawResponse(waktuSekarang, raw);

        let teksIndo = DEFAULT_INDONESIAN;
        let teksJepang = DEFAULT_JAPANESE;
        let emosi: Emosi = "normal";

        try {
            // Gak pernah null — teks mentah diselamatkan jadi jawaban kalau bukan JSON.
            const parseData = coerceResponse(raw);

            if (parseData.indo) teksIndo = parseData.indo;
            emosi = bacaEmosi(parseData.emosi);

            const jepangModel = parseData.jepang
                ? namaKatakana(parseData.jepang).replace(/[a-zA-Z0-9:]/g, "").trim()
                : "";

            // Teks suara harus menerjemahkan jawaban Indonesia yang benar-benar ditampilkan.
            // Field "jepang" dari LLM tetap jadi fallback jika layanan penerjemah gagal.
            if (settings.autoSpeak) {
                teksJepang = await translateToJapanese(teksIndo) || jepangModel || DEFAULT_JAPANESE;
            } else {
                teksJepang = jepangModel || DEFAULT_JAPANESE;
            }

            // Nyimpen ingatan (plus embedding-nya) gak perlu ditunggu sebelum ngomong.
            const ingatan = coerceResponse(outcome.memoryRaw);
            void updateMemory(
                ingatan.action || "none",
                ingatan.old_memory || "",
                ingatan.ingatan_baru || "",
                ingatan.topik || ""
            );

            catatObrolan(pesan, teksIndo);
            catatMood(parseData.mood);

        } catch (error) {
            logError("Gagal nge-parse JSON dari Groq!", error);
        }

        let audioBase64 = "";
        // Kalimat pertama langsung dibacain; sisanya disiapin sambil dia ngomong.
        const potongan = settings.autoSpeak ? pecahKalimat(teksJepang) : [];

        if (potongan.length > 0) {
            // VOICEVOX mati: jawabannya tetap sampai, cuma tanpa suara.
            try {
                audioBase64 = await generateVoice(potongan[0], speakerId, signal, emosi, settings.persona);
            } catch (error) {
                if (!signal.aborted) logError("VoiceVox gagal, jawaban dikirim tanpa suara.", error);
                potongan.length = 0;
            }
        }

        if (signal.aborted) {
            console.log("🛑 Voice dibatalkan");
            return res.json({ success: false });
        }

        logInfo("💬 dikirim ke frontend");
        kirimKeFrontend("SPEAKING", pesan, teksIndo, VOICE_SPEED, audioBase64);
        res.json({ success: true, indo: teksIndo });

        // Pesan baru atau "stop" membatalkan signal ini, jadi sisa kalimat ikut berhenti.
        for (const kalimat of potongan.slice(1)) {
            try {
                const audio = await generateVoice(kalimat, speakerId, signal, emosi, settings.persona);
                if (signal.aborted) return;
                broadcast({ status: "SPEAKING_MORE", audioBase64: audio });
            } catch (error) {
                if (!signal.aborted) logError("VoiceVox gagal di tengah jawaban.", error);
                return;
            }
        }
        return;

    } catch (error) {
        if (dibatalkan(error, signal)) return res.json({ success: false, aborted: true });
        logError("Request gagal!", error);
        return res.status(500).json({ success: false, error: pesanError(error) });
    }
});
