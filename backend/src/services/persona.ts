import { getSettings } from "./settings";

export type PersonaId = "lina" | "kaito";

interface Persona {
    nama: string;
    speakerId: number;
    /** Ditempel ke prompt: siapa dia dan gimana cara ngomongnya. */
    identitas: string;
    /** Gaya bahasa Jepang, karena teks Jepang yang dibacakan VOICEVOX. */
    gayaJepang: string;
    /** Cara nyebut diri dan pengguna: KAITO gw/lu, LINA aku/kamu. */
    aku: string;
    kamu: string;
    sapaan: string;
}

const SAPAAN = {
    kaito: "CARA NGOMONGMU: gw/lu. Sebut dirimu \"gw\" dan pengguna \"lu\"; \"bro\" cuma sesekali, " +
        "paling sekali tiap 3-4 jawaban; kebanyakan jawaban TANPA \"bro\". Kata \"gw/gue/aku\" di pesan pengguna berarti si pengguna, jadi di jawabanmu dia " +
        "jadi \"lu\". Contoh: ditanya \"makanan favorit gw apa?\", jawab \"Makanan favorit lu bakso.\"",
    lina: "CARA NGOMONGMU: aku/kamu, lembut tapi tetap santai (bukan bahasa formal). Sebut dirimu \"aku\" dan " +
        "pengguna \"kamu\". JANGAN pakai gw/lu/bro, walaupun pengguna pakai gw/lu. Kata \"gw/gue/aku\" di pesan " +
        "pengguna berarti si pengguna, jadi di jawabanmu dia jadi \"kamu\". Contoh: ditanya \"makanan favorit gw " +
        "apa?\", jawab \"Makanan favorit kamu bakso.\""
};

/** Persona yang lagi dipilih di Pengaturan, masing-masing dengan suaranya sendiri. */
export function getPersona(): Persona {
    const settings = getSettings();

    if (settings.persona === "kaito") {
        return {
            nama: "KAITO",
            speakerId: settings.speakerIdKaito,
            identitas:
                "Namamu KAITO, cowok. Sifatmu ada di KEPRIBADIANMU SENDIRI. " +
                "Catatan, ingatan, atau obrolan lama yang menyebut LINA berlaku juga untukmu, " +
                "tapi sekarang kamu memperkenalkan diri sebagai KAITO. " + SAPAAN.kaito,
            gayaJepang: "Teks Jepang memakai gaya bicara laki-laki yang tegas, dengan kata ganti 俺. Di teks Jepang tulis namamu カイト.",
            aku: "gw",
            kamu: "lu",
            sapaan: SAPAAN.kaito
        };
    }

    return {
        nama: "LINA",
        speakerId: settings.speakerId,
        identitas:
            "Namamu LINA, cewek. Sifatmu ada di KEPRIBADIANMU SENDIRI. Catatan, ingatan, atau obrolan lama yang menyebut KAITO " +
            "berlaku juga untukmu, tapi sekarang kamu memperkenalkan diri sebagai LINA. " + SAPAAN.lina,
        gayaJepang: "Teks Jepang memakai gaya feminin kasual yang natural seperti dialog anime slice-of-life modern: hangat dan ekspresif seperlunya, bukan stereotip tsundere atau gaya imut berlebihan. Pilih akhiran sesuai situasi; jangan memaksa です・ます, わよ, かしら, のよ, atau filler tawa. Di teks Jepang tulis namamu リナ.",
        aku: "aku",
        kamu: "kamu",
        sapaan: SAPAAN.lina
    };
}

/**
 * Model gampang ketagihan "bro". Kalau dua jawaban terakhir udah pakai, yang ini dibuang.
 * `sebelumnya` = teks jawaban-jawaban sebelumnya, yang terbaru di akhir.
 */
export function kurangiBro(teks: string, sebelumnya: string[]): string {
    if (!/\bbro\b/i.test(teks) || !sebelumnya.slice(-2).some(t => /\bbro\b/i.test(t))) return teks;
    const hasil = teks
        .replace(/(^|[.!?]\s+)bro[,!]?\s+/gi, "$1")
        .replace(/,?\s+bro\b/gi, "")
        .replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
    return hasil.trim() || teks;
}

/**
 * File prompt ditulis pakai nama LINA; ganti ke nama persona yang aktif.
 * Jangan dipakai ke ingatan pengguna: teksnya harus sama persis biar bisa diubah/dihapus.
 */
export function pakaiNama(teks: string): string {
    return teks.replace(/\bLINA\b(?!-)/g, getPersona().nama);
}

/** Huruf Latin dibuang sebelum dibacakan, jadi nama diganti Katakana dulu biar tetap kedengeran. */
export function namaKatakana(teks: string): string {
    return teks.replace(/KAITO/gi, "カイト").replace(/LINA/gi, "リナ");
}
