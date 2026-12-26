import { GROQ_MODEL } from "../config/constants";
import { chatComplete } from "./llm";
import { getPersona } from "./persona";
import { logError } from "../utils/logger";

export async function translateToJapanese(
    text: string
): Promise<string> {

    // Terjemahan cuma buat suara; kalau gagal, jawaban teksnya jangan ikut hilang.
    const terjemahan = await chatComplete({
        model: GROQ_MODEL,
        temperature: 0,
        messages: [
            {
                role: "system",
                content: `
                ${getPersona().gayaJepang}

                Kamu adalah penerjemah, bukan penjawab percakapan.
                Terjemahkan SELURUH teks sumber dari Bahasa Indonesia ke Bahasa Jepang percakapan
                yang natural untuk diucapkan.

                ATURAN WAJIB:
                - Terjemahkan setiap kalimat dalam urutan yang sama; jangan menghilangkan detail.
                - Jangan menambah sapaan, permintaan maaf, nasihat, alasan, atau kalimat baru.
                - Jangan menanggapi isi teks; tugasmu hanya menerjemahkan.
                - Pertahankan maksud, nada, emosi, nama, dan hubungan antarpenutur.
                - Jangan meringkas atau mengubah beberapa kalimat menjadi satu kalimat umum.
                - Gunakan Kanji, Hiragana, dan Katakana saja. Jangan gunakan romaji atau penjelasan.
                - Ikuti gaya bicara persona aktif tanpa mengubah makna sumber.
                - Jika sumber kurang jelas, pilih terjemahan paling dekat tanpa mengarang konteks.

                Keluarkan HANYA hasil terjemahan Jepang. Tidak boleh ada label atau komentar.
                `
            },

            {
                role: "user",
                content: text
            }
        ]
    }).catch(error => {
        logError("Terjemahan Jepang gagal, pakai kalimat bawaan.", error);
        return "";
    });

    return terjemahan?.trim() || "";
}
