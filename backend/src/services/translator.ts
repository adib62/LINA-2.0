import { GROQ_MODEL, DEFAULT_JAPANESE } from "../config/constants";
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
                kamu adalah mesin penerjemah.

                Terjemahkan kalimat pengguna ke dalam bahasa Jepang.

                WAJIB menggunakan:
                - Kanji
                - Hiragana
                - Katakana

                DILARANG:
                - Romaji
                - Penjelasan

                ${getPersona().gayaJepang}

                Jika gagal, cukup tulis:
                こんにちは

                Output hanya hasil terjemahan.`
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

    return terjemahan?.trim() || DEFAULT_JAPANESE;
}
