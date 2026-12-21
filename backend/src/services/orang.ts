import { JsonStore } from "./store";

/**
 * Orang-orang di cerita pengguna (teman, keluarga, dosen, dll), biar bisa ditanyain lagi
 * ("terus gimana sama si Raka?"). Cuma disimpan di laptop.
 */
export interface Orang {
    id: string;
    nama: string;
    hubungan: string;
    catatan: string[];
    at: number;
}

export const orangStore = new JsonStore<Orang>("orang.json");

const kunci = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
const MAX_CATATAN = 12;

/** Nama yang bukan orang di sekitar pengguna. */
const BUKAN = /^(lina|kaito|dipe|adib|gw|gue|aku|lu|kamu|bos|pengguna|asisten)$/i;

export function catatOrang(nama: string, hubungan: string, catatan: string): string | null {
    const n = nama.replace(/\s+/g, " ").trim().slice(0, 40);
    if (n.length < 2 || BUKAN.test(n)) return null;

    const ada = orangStore.all().find(o => kunci(o.nama) === kunci(n));
    if (!ada) {
        orangStore.add({ id: `or_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, nama: n,
            hubungan: hubungan.slice(0, 80), catatan: catatan ? [catatan.slice(0, 200)] : [], at: Date.now() });
        return n;
    }
    const baru = catatan && !ada.catatan.some(c => kunci(c) === kunci(catatan)) ? [...ada.catatan, catatan.slice(0, 200)] : ada.catatan;
    orangStore.update(ada.id, { hubungan: hubungan.slice(0, 80) || ada.hubungan, catatan: baru.slice(-MAX_CATATAN), at: Date.now() });
    return n;
}

/** Orang yang namanya disebut di teks (kata utuh). */
export function orangDisebut(teks: string): Orang[] {
    const t = ` ${kunci(teks)} `;
    return orangStore.all().filter(o => t.includes(` ${kunci(o.nama)} `));
}

export function namaOrang(): string[] {
    return orangStore.all().map(o => o.nama.toLowerCase());
}

export function konteksOrang(teks: string): string {
    const disebut = orangDisebut(teks).slice(0, 4);
    if (disebut.length === 0) return "";
    return "\n\nORANG YANG DISEBUT (dari cerita pengguna sebelumnya; boleh ditanyain kabarnya kalau nyambung):\n" +
        disebut.map(o => `- ${o.nama}${o.hubungan ? ` (${o.hubungan})` : ""}: ${o.catatan.join("; ") || "-"}`).join("\n");
}
