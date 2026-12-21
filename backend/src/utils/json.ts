import { logError } from "./logger";
import { ToolCall } from "../tools/toolCall";

export interface GroqResponse {
    indo: string;
    jepang: string;
    action: string;
    old_memory: string;
    ingatan_baru: string;
    topik?: string;
    /** Nada suara jawaban, lihat services/emosi.ts. */
    emosi?: string;
    /** Tebakan mood pengguna dari pesannya, lihat services/mood.ts. */
    mood?: string;
    toolCall?: ToolCall;
}

/**
 * Ambil objek JSON dari teks yang mungkin "kotor":
 * - dibungkus code fence ```json ... ```
 * - ada basa-basi sebelum/sesudah objek
 * NVIDIA/Llama kadang gak sepatuh Groq soal JSON-only, jadi parser dibikin toleran
 * biar jawaban tetap kebaca tanpa gampang gagal.
 */
export function extractJsonObject(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;

    // Buang code fence kalau ada.
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : trimmed).trim();

    // Ambil dari kurung kurawal pertama sampai yang terakhir.
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
        return candidate.slice(start, end + 1);
    }

    // Ke-truncate sebelum kurung tutup — biar caller yang coba nyelametin.
    return candidate.startsWith("{") ? candidate : null;
}

/** Bentuk default kosong biar caller gak perlu ngurus field satu-satu. */
function emptyResponse(): GroqResponse {
    return { indo: "", jepang: "", action: "none", old_memory: "", ingatan_baru: "", topik: "" };
}

/** Buang code fence & rapikan jadi teks biasa buat ditaruh di `indo`. */
function cleanToText(raw: string): string {
    return raw
        .replace(/```[a-zA-Z]*\n?/g, "")
        .replace(/```/g, "")
        .trim();
}

/**
 * Selalu balikin jawaban yang bisa dipakai — gak pernah null.
 * Model NVIDIA (Nemotron/Qwen) kadang gak patuh format JSON (apalagi buat jawaban
 * panjang) atau ke-truncate di tengah JSON. Daripada nampilin "Maaf, sistem memproses.",
 * kita selamatkan: ambil JSON kalau valid, kalau nggak ambil teks mentahnya apa adanya.
 */
export function coerceResponse(raw: string): GroqResponse {
    const hasil = selamatkan(raw);
    hasil.indo = potongUlangan(hasil.indo);
    return hasil;
}

/** Model kadang kejebak ngulang kalimat yang sama puluhan kali. Dipotong di pengulangan pertama. */
export function potongUlangan(teks: string): string {
    const kalimat = teks.match(/[^.!?\n]+[.!?]*\s*/g) ?? [];
    const jumlah = new Map<string, number>();
    const kunci = (k: string) => k.trim().toLowerCase();
    for (const k of kalimat) if (kunci(k).length > 5) jumlah.set(kunci(k), (jumlah.get(kunci(k)) ?? 0) + 1);

    const macet = new Set([...jumlah].filter(([, n]) => n >= 5).map(([k]) => k));
    if (macet.size === 0) return teks;
    const i = kalimat.findIndex(k => macet.has(kunci(k)));
    return kalimat.slice(0, i + 1).join("").trim();
}

function selamatkan(raw: string): GroqResponse {
    const parsed = parseGroqResponse(raw);
    if (parsed && parsed.indo.trim()) return parsed;

    const out = emptyResponse();

    // JSON ke-truncate tapi field "indo" mungkin masih keburu lengkap — coba ambil via regex.
    // Kutip penutupnya boleh gak ada: itu yang kejadian kalau jawabannya kepotong.
    const m = raw.match(/"indo"\s*:\s*"((?:[^"\\]|\\.)*)/);
    if (m) {
        try {
            out.indo = JSON.parse(`"${m[1]}"`);
            return out;
        } catch {
            out.indo = m[1];
            return out;
        }
    }

    // Bukan JSON sama sekali (model nulis prosa biasa) — pakai teksnya langsung.
    const teks = cleanToText(raw);
    if (teks) out.indo = teks;
    return out;
}

export function parseGroqResponse(
    raw: string
): GroqResponse | null {
    const source = extractJsonObject(raw);
    if (!source) {
        // Bukan JSON — ini normal buat model tertentu; coerceResponse yang nanganin.
        return null;
    }

    try {
        const data = JSON.parse(source) as GroqResponse;

        if (!data.indo) data.indo = "";
        if (!data.jepang) data.jepang = "";
        if (!data.action) data.action = "none";
        if (!data.old_memory) data.old_memory = "";
        if (!data.ingatan_baru) data.ingatan_baru = "";
        if (!data.topik) data.topik = "";
        // Sebagian model ngirim "toolCall": {} / null kalau gak butuh tool.
        if (!data.toolCall?.name) delete data.toolCall;
        else data.toolCall.args ??= {};

        return data;
    } catch (error) {
        logError("Gagal nge-parse JSON dari LLM!", error);
        return null;
    }
}
