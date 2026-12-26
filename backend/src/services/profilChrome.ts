import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawn } from "child_process";
import { getPersona } from "./persona";
import { rapikanUrl } from "../tools/browser/openUrl";

/**
 * Chrome dengan banyak akun: sebelum dibuka, tanya dulu mau pakai akun (profil) yang mana,
 * lalu buka langsung di profil itu (--profile-directory). Email akunnya gak pernah disebut.
 */

export interface Profil {
    /** Nama folder profil, misal "Profile 2". */
    folder: string;
    /** Nama yang diucapkan ke pengguna. */
    label: string;
    /** Kata-kata yang boleh dipakai pengguna buat nyebut profil ini. */
    kunci: string[];
}

const FOLDER_CHROME = () => process.env.CHROME_CONFIG || path.join(os.homedir(), ".config/google-chrome");
const TUNGGU_MS = 2 * 60_000;

const rapi = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const judul = (s: string) => s.toLowerCase().replace(/\b\p{L}/gu, h => h.toUpperCase());

/** Nama akun Google tanpa NIM/angka di belakangnya: "MUHAMMAD ADIB 24.83.1065" -> "Muhammad Adib". */
function namaOrang(s: string): string {
    return judul(s.replace(/[\d.]+/g, " ").replace(/\s+/g, " ").trim());
}

export function bacaProfil(localState: string): Profil[] {
    let data: any;
    try { data = JSON.parse(localState); } catch { return []; }
    const info: Record<string, any> = data?.profile?.info_cache ?? {};
    const urutan: string[] = (data?.profile?.profiles_order ?? []).filter((f: string) => info[f]);
    for (const f of Object.keys(info)) if (!urutan.includes(f)) urutan.push(f);

    const nama = urutan.map(f => String(info[f]?.name ?? "").trim());
    return urutan.map((folder, i) => {
        const orang = namaOrang(String(info[folder]?.gaia_name ?? ""));
        // Nama profil yang kembar atau berupa domain ("students.amikom.ac.id") susah diucapin: pakai nama akunnya.
        const kembar = nama.filter(n => n === nama[i]).length > 1;
        const label = (kembar || /\.|@/.test(nama[i]) || !nama[i]) && orang ? orang : nama[i] || folder;
        return { folder, label, kunci: [rapi(nama[i]), rapi(orang), rapi(label)].filter(Boolean) };
    });
}

export function daftarProfil(): Profil[] {
    try {
        return bacaProfil(fs.readFileSync(path.join(FOLDER_CHROME(), "Local State"), "utf-8"));
    } catch {
        return [];
    }
}

const URUTAN = ["pertama", "kedua", "ketiga", "keempat", "kelima", "keenam", "ketujuh", "kedelapan", "kesembilan", "kesepuluh"];
const ANGKA = ["satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh"];
const ISIAN = /\b(akun|profil|profile|pake|pakai|pakek|yang|yg|aja|ajah|dong|deh|sih|chrome|google|nya|punya|buat|di|ke|nomor|no|lina|kaito|itu|si)\b/g;

/** Profil yang dimaksud jawaban pengguna. Lebih dari satu: jawabannya masih ambigu. */
export function pilihProfil(jawaban: string, daftar: Profil[]): Profil[] {
    const q = rapi(jawaban).replace(ISIAN, " ").replace(/\s+/g, " ").trim();
    if (!q) return [];

    const nomor = q.match(/^(\d{1,2})$/)?.[1] ?? null;
    const ke = nomor ? Number(nomor) - 1 : Math.max(URUTAN.indexOf(q), ANGKA.indexOf(q));
    if (ke >= 0 && daftar[ke]) return [daftar[ke]];

    const persis = daftar.filter(p => p.kunci.includes(q));
    if (persis.length) return persis;

    const kata = q.split(" ").filter(k => k.length >= 3);
    if (!kata.length) return [];
    return daftar.filter(p => kata.every(k => p.kunci.some(n => ` ${n} `.includes(` ${k} `) || n.startsWith(k))));
}

export function sebutDaftar(daftar: Profil[]): string {
    const nama = daftar.map(p => p.label);
    return nama.length <= 1 ? nama.join("") : `${nama.slice(0, -1).join(", ")}, atau ${nama[nama.length - 1]}`;
}

/** Buka Chrome di profil itu. Tanpa shell; folder profil cuma dari daftar, bukan dari model. */
export function bukaChrome(p: Profil, url?: string): Promise<void> {
    const args = ["--force-renderer-accessibility", `--profile-directory=${p.folder}`];
    const alamat = url ? rapikanUrl(url) : null;
    if (alamat) args.push(alamat);
    return new Promise((selesai, gagal) => {
        const c = spawn(process.env.CHROME_BIN || "google-chrome-stable", args, { detached: true, stdio: "ignore" });
        c.on("error", gagal);
        c.on("spawn", () => { c.unref(); selesai(); });
    });
}

interface Menunggu {
    sampai: number;
    url?: string;
    /** Sisa permintaan Pilot ("buka chrome terus cari kucing di youtube"): dijalanin sesudah Chrome kebuka. */
    sisa?: string;
    pilot: boolean;
}

let menunggu: Menunggu | null = null;

export function lagiNanyaProfil(): boolean {
    if (menunggu && Date.now() > menunggu.sampai) menunggu = null;
    return menunggu !== null;
}

/** Aplikasi yang dimaksud itu Google Chrome (bukan Chromium). */
export function iniChrome(app: { id: string } | null): boolean {
    return !!app && /google-chrome|com\.google\.chrome/i.test(app.id);
}

export function batalNanyaProfil(): void {
    menunggu = null;
}

const NANYA = (daftar: Profil[]) => {
    const { kamu } = getPersona();
    return `Chrome-nya mau pakai akun yang mana? Ada ${sebutDaftar(daftar)}. Sebut aja namanya, ${kamu}.`;
};

/** Mulai nanya profil. Null kalau cuma ada satu profil (gak perlu nanya). */
export function tanyaProfil(opsi: Omit<Menunggu, "sampai"> = { pilot: false }): string | null {
    const daftar = daftarProfil();
    if (daftar.length < 2) return null;
    menunggu = { ...opsi, sampai: Date.now() + TUNGGU_MS };
    return NANYA(daftar);
}

const MINTA_CHROME = new RegExp(
    "^\\s*(?:(?:lina|kaito|kai\\s?to)[\\s,.!]*)?(?:tolong\\s+|coba\\s+|bisa\\s+)?" +
    "(?:buka|bukain|bukakan|open|jalanin|jalankan|nyalain|nyalakan)\\s+(?:aplikasi\\s+)?(?:google\\s+)?chrome\\b(.*)$",
    "is"
);
const DI_AKUN = /^\s*(?:(?:pake|pakai|pakek|di|dengan)\s+)?(?:akun|profil|profile)\s+(.+?)\s*[.!?]*$/i;
const BATAL = /^\s*(?:(?:lina|kaito)[\s,.!]*)?(gak|ga|nggak|enggak|tidak|jangan|no|batal|cancel|gak jadi|ga jadi|udah|udahan)\b/i;
const pendek = (s: string, n = 6) => s.trim().split(/\s+/).length <= n;

export interface HasilProfil {
    teks: string;
    /** Diisi kalau Chrome udah kebuka dan Pilot masih punya sisa permintaan. */
    lanjutPilot?: string;
}

async function buka(p: Profil, m: Omit<Menunggu, "sampai">): Promise<HasilProfil> {
    const { aku } = getPersona();
    try {
        await bukaChrome(p, m.url);
    } catch (e) {
        return { teks: `Chrome-nya gagal ${aku} buka: ${e instanceof Error ? e.message : String(e)}` };
    }
    const teks = `Oke, Chrome akun ${p.label} ${aku} buka.`;
    return m.pilot && m.sisa ? { teks, lanjutPilot: m.sisa } : { teks };
}

/**
 * "buka chrome" (boleh "... pakai akun Nayla"). Null kalau pesannya bukan itu, atau cuma ada
 * satu profil. Sisa kalimat ("terus buka youtube") disimpan buat Pilot.
 */
export async function mintaChrome(pesan: string, pilot = false): Promise<HasilProfil | null> {
    const cocok = pesan.match(MINTA_CHROME);
    if (!cocok) return null;
    const daftar = daftarProfil();
    if (daftar.length < 2) return null;

    let sisa = cocok[1].trim().replace(/^[,.!]+\s*/, "");
    const akun = sisa.match(/^(?:(?:pake|pakai|pakek|di|dengan)\s+)?(?:akun|profil|profile)\s+(\S+)(\s+\S+)?/i);
    if (akun) {
        // Nama akun bisa dua kata ("budi santoso") atau satu ("kerja terus buka youtube").
        for (const nama of akun[2] ? [akun[1] + akun[2], akun[1]] : [akun[1]]) {
            const pilih = pilihProfil(nama, daftar);
            if (pilih.length !== 1) continue;
            const awal = sisa.indexOf(nama) + nama.length;
            sisa = sisa.slice(awal).replace(/^[,.\s]*(?:terus|trus|trs|lalu|habis itu|abis itu|dan)?\s*/i, "").trim();
            return buka(pilih[0], { pilot, sisa: sisa || undefined });
        }
    }
    sisa = sisa.replace(/^[,.\s]*(?:terus|trus|trs|lalu|habis itu|abis itu|dan)?\s*/i, "").trim();
    return { teks: tanyaProfil({ pilot, sisa: sisa || undefined })! };
}

/** Jawaban pengguna waktu lagi ditanya akunnya. Null: bukan jawaban, lanjut alur biasa. */
export async function jawabProfil(pesan: string): Promise<HasilProfil | null> {
    if (!lagiNanyaProfil()) return null;
    const m = menunggu!;
    const { aku } = getPersona();

    if (pendek(pesan, 4) && BATAL.test(pesan)) {
        menunggu = null;
        return { teks: `Oke, Chrome-nya gak jadi ${aku} buka.` };
    }

    const daftar = daftarProfil();
    const isi = pesan.match(DI_AKUN)?.[1] ?? pesan;
    const pilih = pilihProfil(isi, daftar);
    if (pilih.length === 1) {
        menunggu = null;
        return buka(pilih[0], m);
    }
    if (pilih.length > 1) {
        m.sampai = Date.now() + TUNGGU_MS;
        return { teks: `Yang mana nih: ${sebutDaftar(pilih)}?` };
    }
    // Gak nyebut akun apa pun: kalau pendek, tanya ulang; kalau panjang, berarti udah ngomongin hal lain.
    if (pendek(pesan, 3)) {
        m.sampai = Date.now() + TUNGGU_MS;
        return { teks: `${aku[0].toUpperCase() + aku.slice(1)} gak nemu akun itu. ${NANYA(daftar)}` };
    }
    menunggu = null;
    return null;
}
