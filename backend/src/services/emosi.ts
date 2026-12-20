/**
 * Emosi suara. LLM milih emosinya per jawaban, lalu di sini dicarikan gaya bicara
 * karakter VOICEVOX yang cocok. Banyak karakter cuma punya gaya normal, jadi buat
 * mereka emosinya ditiru lewat tempo, nada, dan intonasi.
 */
export const EMOSI = ["normal", "senang", "semangat", "sedih", "marah", "takut", "lembut"] as const;
export type Emosi = typeof EMOSI[number];

/** Nama gaya di VOICEVOX, yang paling cocok di depan. */
const GAYA: Record<Emosi, string[]> = {
    normal: ["ノーマル", "ふつう"],
    senang: ["喜び", "たのしい", "わーい", "うきうき", "明るい", "元気", "楽々"],
    semangat: ["熱血", "元気", "つよつよ", "覚醒", "喜び", "うきうき"],
    sedih: ["悲しみ", "かなしみ", "かなしい", "哀しみ", "なみだめ", "泣き"],
    marah: ["怒り", "おこ", "不機嫌", "ツンギレ", "人間（怒り）ver.", "ツンツン"],
    takut: ["びくびく", "こわがり", "恐怖", "おどおど"],
    lembut: ["しっとり", "おちつき", "のんびり"]
};

/** Pengali tempo, intonasi, dan volume; nada ditambahkan. */
const TIRUAN: Record<Emosi, { tempo: number; nada: number; intonasi: number; volume: number }> = {
    normal: { tempo: 1, nada: 0, intonasi: 1, volume: 1 },
    senang: { tempo: 1.08, nada: 0.04, intonasi: 1.35, volume: 1.05 },
    semangat: { tempo: 1.14, nada: 0.03, intonasi: 1.5, volume: 1.15 },
    sedih: { tempo: 0.86, nada: -0.04, intonasi: 0.6, volume: 0.9 },
    marah: { tempo: 1.1, nada: -0.03, intonasi: 1.6, volume: 1.2 },
    takut: { tempo: 1.12, nada: 0.06, intonasi: 0.75, volume: 0.85 },
    lembut: { tempo: 0.92, nada: -0.01, intonasi: 0.85, volume: 0.9 }
};

export function bacaEmosi(v: unknown): Emosi {
    const e = String(v ?? "").trim().toLowerCase() as Emosi;
    return EMOSI.includes(e) ? e : "normal";
}

/** Gaya yang dipakai; `tiruan` cuma diisi kalau karakternya gak punya gaya buat emosi itu. */
export function pilihGaya(gaya: { id: number; nama: string }[], emosi: Emosi) {
    const cari = (e: Emosi) => GAYA[e].map(n => gaya.find(g => g.nama === n)).find(Boolean);
    const cocok = cari(emosi);
    if (cocok) return { id: cocok.id, tiruan: null };
    return { id: (cari("normal") ?? gaya[0]).id, tiruan: TIRUAN[emosi] };
}

export const PROMPT_EMOSI =
    `Field "emosi" WAJIB diisi dengan salah satu dari: ${EMOSI.join(", ")}. Ini nada suaramu saat mengucapkan ` +
    "jawaban, jadi pilih yang pas dengan isi jawaban dan suasana obrolan: ikut senang kalau pengguna dapat kabar " +
    "baik, semangat saat menyemangati, sedih atau lembut saat pengguna sedih atau capek, marah kalau kesal, takut " +
    "kalau ngeri. Untuk jawaban informasi biasa pakai normal. Jangan menyebut emosinya di teks jawaban.";
