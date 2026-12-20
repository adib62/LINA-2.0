import * as path from "path";
import { bacaJson, tulisJson } from "../utils/simpanJson";
import { DEFAULT_SPEAKER, DEFAULT_SPEAKER_KAITO, GROQ_MODEL } from "../config/constants";

export type Effort = "low" | "medium" | "high";
export type UiMode = "voice" | "chat" | "agent";

export interface Settings {
    model: string;
    effort: Effort;
    /** Asisten yang aktif: LINA (cewek) atau KAITO (cowok). */
    persona: "lina" | "kaito";
    /** Suara LINA (ID gaya di VOICEVOX). */
    speakerId: number;
    /** Suara KAITO. */
    speakerIdKaito: number;
    autoSpeak: boolean;
    /** Izin kamera. Kameranya sendiri cuma nyala pas diminta (lihat vision/webcam.ts). */
    webcam: boolean;
    /** Kirim hasil akhir Agent ke Telegram (butuh token di .env). */
    telegramNotif: boolean;
    /** Omongan asisten boleh dipotong lewat suara (aplikasi desktop). */
    bargeIn: boolean;
    mode: UiMode;
    /** Sistem inisiatif (scheduler): boleh nyeletuk sendiri atau tidak. */
    initiativeEnabled: boolean;
    /** Belajar mandiri dari obrolan & Wikipedia pas lagi idle. */
    learningEnabled: boolean;
    /** Maksimal panggilan LLM per hari buat belajar. */
    learningDailyLimit: number;
    /** Mic nyala terus, tapi cuma dijawab kalau namanya dipanggil (aplikasi desktop). */
    panggilNama: boolean;
    /** Sapaan pagi sekali sehari: jadwal, pengingat, cuaca. */
    sapaPagi: boolean;
    /** Paling cepat jam berapa sapaan pagi boleh muncul (HH:MM). */
    jamSapaPagi: string;
    /** Kota buat cuaca di sapaan pagi; kosong = tanpa cuaca. */
    kota: string;
    /** Ubah suara jadi teks lewat Groq (lebih akurat, butuh internet & GROQ_API_KEY). */
    sttCloud: boolean;
}

const settingsPath = path.join(
    process.cwd(),
    "src",
    "data",
    "settings.json"
);

const defaults: Settings = {
    model: GROQ_MODEL,
    effort: "medium",
    persona: "lina",
    speakerId: DEFAULT_SPEAKER,
    speakerIdKaito: DEFAULT_SPEAKER_KAITO,
    autoSpeak: true,
    webcam: false,
    telegramNotif: false,
    bargeIn: true,
    mode: "voice",
    initiativeEnabled: true,
    learningEnabled: true,
    learningDailyLimit: 30,
    panggilNama: false,
    sapaPagi: true,
    jamSapaPagi: "07:00",
    kota: "",
    sttCloud: false
};

let cache: Settings | null = null;

/** Cuma field yang dikenal dan tipenya benar yang diterima, baik dari file maupun dari tampilan. */
function saring(data: Record<string, unknown>): Partial<Settings> {
    const pilihan: Partial<Record<keyof Settings, string[]>> = {
        effort: ["low", "medium", "high"], persona: ["lina", "kaito"], mode: ["voice", "chat", "agent"]
    };
    const pola: Partial<Record<keyof Settings, RegExp>> = {
        jamSapaPagi: /^([01]\d|2[0-3]):[0-5]\d$/, kota: /^[\p{L} .'-]{0,60}$/u
    };
    const bolehKosong = new Set<keyof Settings>(["kota"]);
    return Object.fromEntries(
        (Object.keys(defaults) as (keyof Settings)[])
            .filter(k => typeof data[k] === typeof defaults[k] && (data[k] !== "" || bolehKosong.has(k)) && !Number.isNaN(data[k]))
            .filter(k => !pilihan[k] || pilihan[k]!.includes(data[k] as string))
            .filter(k => !pola[k] || pola[k]!.test(String(data[k])))
            .map(k => [k, data[k]])
    ) as Partial<Settings>;
}

export function getSettings(): Settings {
    cache ??= { ...defaults, ...saring(bacaJson<Record<string, unknown>>(settingsPath, {})) };
    return cache;
}

export function updateSettings(patch: Partial<Settings>): Settings {
    cache = { ...getSettings(), ...saring((patch ?? {}) as Record<string, unknown>) };
    tulisJson(settingsPath, cache);
    return cache;
}
