import * as dotenv from 'dotenv';
dotenv.config();

export const PORT = Number(process.env.PORT) || 5000;

// Cuma bisa diakses dari laptop ini. API-nya gak pakai login, jadi jangan dibuka ke
// jaringan (HOST_LINA=0.0.0.0) kecuali jaringannya dipercaya.
export const HOST = process.env.HOST_LINA || '127.0.0.1';

/* ============================ OTAK LINA (LLM) ============================ */

// NVIDIA jadi otak utama LINA (ala JARVIS). API-nya OpenAI-compatible, jadi
// cukup dipanggil lewat REST biasa — gak perlu SDK khusus.
export const NVIDIA_API_KEY = process.env.NVIDIA_API_KEY || '';
export const NVIDIA_BASE_URL =
    (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');

// Groq tetap didukung sebagai provider alternatif (opsional).
export const GROQ_API_KEY = process.env.GROQ_API_KEY || '';

// Minimal salah satu otak harus ada, kalau enggak LINA gak bisa mikir sama sekali.
if (!NVIDIA_API_KEY && !GROQ_API_KEY) {
    throw new Error(
        "Belum ada API key LLM. Isi NVIDIA_API_KEY (disarankan) atau GROQ_API_KEY di backend/.env."
    );
}

export const VOICEVOX_API_URL = process.env.VOICEVOX_API_URL || 'http://127.0.0.1:50021';

// URL vision-service (Python) — buat LINA "melihat" layar & webcam.
export const VISION_SERVICE_URL =
    (process.env.VISION_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

// Opsional — buat cari berita dan harga terkini (Wikipedia dan cuaca jalan tanpa ini).
export const TAVILY_API_KEY = (process.env.TAVILY_API_KEY || '').trim();

// Opsional — kalau kosong, hasil final Agent Mode gak dikirim ke Telegram (fitur nonaktif diam-diam).
export const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
export const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';
