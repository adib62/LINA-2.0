import * as path from "path";
import { bacaJson, tulisJson } from "../utils/simpanJson";

/** Mood pengguna, ditebak model dari tiap pesan (field "mood" di jawabannya). Disimpan per hari. */

export const MOOD = ["senang", "semangat", "santai", "biasa", "capek", "sedih", "kesal", "cemas", "bosan"] as const;
export type Mood = typeof MOOD[number];

export const PROMPT_MOOD =
    `Field "mood" WAJIB diisi dengan tebakan suasana hati PENGGUNA dari pesan terakhirnya: salah satu dari ` +
    `${MOOD.join(", ")}. Lihat pilihan kata, panjang pesan, tanda seru, "wkwk", keluhan, dan konteks. Kalau ` +
    `nggak kelihatan, isi "biasa". Ini mood pengguna, beda dengan "emosi" yang nada suaramu sendiri.`;

interface Catatan {
    at: number;
    mood: Mood;
}

const filePath = path.join(process.cwd(), "src", "data", "mood.json");
const MAX = 300;

export function bacaMood(teks: unknown): Mood | null {
    const m = String(teks ?? "").trim().toLowerCase();
    return (MOOD as readonly string[]).includes(m) ? m as Mood : null;
}

export function catatMood(teks: unknown): void {
    const mood = bacaMood(teks);
    if (!mood) return;
    const semua = bacaJson<Catatan[]>(filePath, []);
    semua.push({ at: Date.now(), mood });
    tulisJson(filePath, semua.slice(-MAX));
}

const jam = (t: number) => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

/** Mood hari ini, yang berurutan sama digabung: "05.10 capek, 05.40 kesal". */
export function moodHariIni(sekarang = new Date()): Catatan[] {
    const awal = new Date(sekarang); awal.setHours(0, 0, 0, 0);
    const hasil: Catatan[] = [];
    for (const c of bacaJson<Catatan[]>(filePath, []).filter(c => c.at >= awal.getTime())) {
        if (hasil[hasil.length - 1]?.mood !== c.mood) hasil.push(c);
    }
    return hasil;
}

export function konteksMood(): string {
    const hari = moodHariIni().filter(c => c.mood !== "biasa").slice(-6);
    if (hari.length === 0) return "";
    return "\n\nMOOD PENGGUNA HARI INI (tebakan dari pesan-pesannya, urut waktu): " +
        hari.map(c => `${jam(c.at)} ${c.mood}`).join(", ") +
        ". Sesuaikan sikapmu dengan mood terakhirnya; kalau seharian dia kelihatan berat, boleh disinggung dengan halus.";
}
