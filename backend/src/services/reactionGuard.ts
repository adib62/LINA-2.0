import type { ChatMessage } from "./history";

type PersonaId = "lina" | "kaito";

const SAPAAN_UMUM = new Set([
    "aku", "saya", "gw", "gue", "kamu", "lu", "lo", "bro", "sis", "bos", "boss",
    "kak", "bang", "min", "sayang", "beb", "dear", "guys", "oi", "woi",
    "pagi", "siang", "sore", "malam", "selamat",
    "eh", "oh", "iya", "ya", "nah", "jadi", "terus", "btw", "hmm", "hahaha",
    "hehe", "wkwk", "kok", "loh", "lah", "duh", "aduh", "waduh", "tolong",
    "coba", "bisa", "boleh", "mau", "aku", "5"
]);

function teksAsisten(content: string): string {
    try {
        const parsed = JSON.parse(content) as { indo?: unknown };
        if (typeof parsed.indo === "string") return parsed.indo;
    } catch {
        // Riwayat lama bisa berupa teks biasa.
    }
    return content;
}

function sudahMengoreksiNama(content: string): boolean {
    const teks = teksAsisten(content);
    return (
        /\b(?:panggil|sebut)(?:lah)?\s+aku\s+(?:itu\s+)?lina\b/i.test(teks) ||
        /\bpanggilanku\s+lina\b/i.test(teks) ||
        /\bnamaku\s+lina\b/i.test(teks) ||
        /\baku\s+lina\s*[,،-]\s*bukan\s+kaito\b/i.test(teks)
    );
}

/**
 * Hanya anggap nama salah jika dipakai sebagai sapaan langsung di awal pesan.
 * "Kaito lebih santai" atau cerita tentang KAITO tidak memicu reaksi.
 */
function menyapaDenganNamaLain(pesan: string): boolean {
    const bersih = pesan.trim().replace(
        /^(?:(?:hai|halo|hei|hey|oi|woi)\s*[,!]*\s*|selamat\s+(?:pagi|siang|sore|malam)\s*[,!]*\s*|(?:pagi|siang|sore|malam)\s*[,!]*\s*)/i,
        ""
    );
    const cocok = bersih.match(
        /^([\p{L}][\p{L}'-]{1,23})(?=\s*(?:[,!:?]|$)|\s+(?:kamu|lu|lo|lagi|apa kabar|apa|boleh|bisa|udah|sudah|denger|dengar|lihat|tolong)\b)/iu
    );
    if (!cocok) return false;
    const nama = cocok[1].toLocaleLowerCase("id-ID");
    return nama !== "lina" && !SAPAAN_UMUM.has(nama);
}

/**
 * Reaksi ngambek adalah peristiwa satu kali, bukan suasana permanen.
 * Guard aktif hanya jika balasan asisten tepat sebelumnya sudah mengoreksi nama.
 */
export function buildReactionInstruction(
    messages: ChatMessage[],
    persona: PersonaId
): string | null {
    if (persona !== "lina") return null;

    let pesanTerakhir = "";
    let jawabanTerakhir = "";

    for (let i = messages.length - 1; i >= 0; i--) {
        if (!pesanTerakhir && messages[i].role === "user") {
            pesanTerakhir = messages[i].content;
            continue;
        }
        if (pesanTerakhir && messages[i].role === "assistant") {
            jawabanTerakhir = messages[i].content;
            break;
        }
    }

    if (!jawabanTerakhir || !sudahMengoreksiNama(jawabanTerakhir)) return null;

    if (menyapaDenganNamaLain(pesanTerakhir)) {
        return [
            "STATUS REAKSI LINA — PEMICU SALAH NAMA BARU:",
            "Kamu sudah pernah mengoreksi nama pada balasan sebelumnya, dan sekarang pengguna kembali menyapamu langsung dengan nama lain.",
            "Kamu boleh bereaksi lebih tegas, tetapi cukup SATU kalimat pendek dengan susunan kata yang berbeda.",
            "Jangan menyalin atau mengulang kalimat protes sebelumnya. Setelah itu, ikuti isi percakapan."
        ].join("\n");
    }

    return [
        "STATUS REAKSI LINA — PROTES SEBELUMNYA SUDAH SELESAI:",
        "Kamu sudah mengoreksi nama pada balasan tepat sebelumnya. Jangan mengulang koreksi, jangan meminta pengguna memanggilmu LINA lagi, dan jangan membahas rasa ngambek yang sama.",
        "Jawab inti pesan terbaru seolah obrolan berjalan normal. Pilih emosi berdasarkan isi pesan terbaru; jangan memakai ngambek atau marah hanya karena kejadian nama sebelumnya.",
        "Penyebutan KAITO atau nama lain sebagai topik/perbandingan bukan salah panggil. Jangan menambahkan kalimat protes ke jawaban yang tidak berkaitan."
    ].join("\n");
}
