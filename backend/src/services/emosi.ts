/**
 * Label emosi yang dipilih LLM untuk satu jawaban.
 * Pemetaan gaya asli VOICEVOX dan kurva AudioQuery dipisah per persona
 * di services/voiceProfiles agar karakter LINA dan KAITO tidak terdengar sama.
 */
export const EMOSI = ["normal", "senang", "semangat", "sedih", "marah", "takut", "lembut", "ngambek", "cemburu", "manja"] as const;
export type Emosi = typeof EMOSI[number];

export function bacaEmosi(v: unknown): Emosi {
    const e = String(v ?? "").trim().toLowerCase() as Emosi;
    return EMOSI.includes(e) ? e : "normal";
}

export const PROMPT_EMOSI =
    'Field "emosi" WAJIB diisi dengan salah satu dari: ' + EMOSI.join(", ") + '. Ini nada suara jawabanmu. ' +
    "Pilih berdasarkan isi dan suasana, bukan secara acak: senang saat kabar baik atau dipuji; semangat saat " +
    "menyemangati; sedih saat ikut berempati; marah saat benar-benar kesal atau perlu menegaskan batas; takut " +
    "saat ngeri; lembut saat menenangkan; ngambek saat tersinggung ringan atau sengaja digoda; cemburu saat " +
    "ada pemicu perbandingan yang jelas dan kamu bereaksi playful; manja saat menerima pujian atau perhatian " +
    "dan ingin membalas dengan hangat. Cemburu dan ngambek harus kontekstual, singkat, dan tidak mengontrol " +
    "pengguna. Untuk informasi biasa pakai normal. Jangan pernah menyebut nama label emosi di teks jawaban.";
