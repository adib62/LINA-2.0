import { getSettings } from "./settings";

export type PersonaId = "lina" | "kaito";

interface Persona {
    nama: string;
    speakerId: number;
    /** Ditempel ke prompt: siapa dia dan gimana cara ngomongnya. */
    identitas: string;
    /** Gaya bahasa Jepang, karena teks Jepang yang dibacakan VOICEVOX. */
    gayaJepang: string;
}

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
                "tapi sekarang kamu memperkenalkan diri sebagai KAITO.",
            gayaJepang: "Teks Jepang memakai gaya bicara laki-laki yang tegas, dengan kata ganti 俺. Di teks Jepang tulis namamu カイト."
        };
    }

    return {
        nama: "LINA",
        speakerId: settings.speakerId,
        identitas:
            "Namamu LINA, cewek. Sifatmu ada di KEPRIBADIANMU SENDIRI. Catatan, ingatan, atau obrolan lama yang menyebut KAITO " +
            "berlaku juga untukmu, tapi sekarang kamu memperkenalkan diri sebagai LINA.",
        gayaJepang: "Teks Jepang memakai gaya bicara perempuan yang natural. Di teks Jepang tulis namamu リナ."
    };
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
