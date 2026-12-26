import { execFile } from "child_process";
import * as path from "path";
import { panggilVision } from "../vision/client";
import { Jendela } from "./x11";

export interface Elemen {
    /** Nama yang dilihat & dipakai model: "Simpan", atau "Simpan #2" kalau namanya kembar. */
    label: string;
    peran: string;
    isi: string;
    x: number;
    y: number;
    w: number;
    h: number;
    sandi: boolean;
    fokus: boolean;
    sumber: "atspi" | "ocr";
}

export interface Layar {
    jendela: Jendela;
    elemen: Elemen[];
    tulisan: string[];
    sumber: "atspi" | "ocr" | "kosong";
    /** Ada kolom kata sandi yang keliatan: jangan ngetik apa pun yang kayak rahasia. */
    adaSandi: boolean;
}

interface HasilAtspi {
    ok: boolean;
    alasan?: string;
    elemen?: { nama: string; peran: string; isi: string; x: number; y: number; w: number; h: number; sandi: boolean; fokus: boolean }[];
    tulisan?: { teks: string }[];
}

const SKRIP = path.join(__dirname, "layar_atspi.py");
const PYTHON = process.env.PILOT_PYTHON || "/usr/bin/python3";

function bacaAtspi(j: Jendela): Promise<HasilAtspi> {
    return new Promise(selesai => {
        const p = execFile(PYTHON, [SKRIP], { timeout: 8000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
            if (err) return selesai({ ok: false, alasan: err.message });
            try {
                selesai(JSON.parse(String(stdout)));
            } catch {
                selesai({ ok: false, alasan: "Keluaran AT-SPI gak kebaca." });
            }
        });
        p.stdin?.end(JSON.stringify({ pid: j.pid, judul: j.judul }));
    });
}

async function bacaOcr(j: Jendela): Promise<{ teks: string; x: number; y: number; w: number; h: number }[]> {
    try {
        const d = await panggilVision<{ success: boolean; tulisan?: { teks: string; x: number; y: number; w: number; h: number }[] }>(
            "/pilot/ocr",
            { body: JSON.stringify({ x: j.x, y: j.y, w: j.w, h: j.h }) }
        );
        return d.tulisan ?? [];
    } catch {
        return [];
    }
}

type Mentah = Omit<Elemen, "label"> & { nama: string };

/** Kasih nomor ke nama kembar: "OK", "OK #2". */
function beriLabel(daftar: Mentah[]): Elemen[] {
    const hitung = new Map<string, number>();
    return daftar.map(({ nama, ...e }) => {
        const dasar = nama || e.isi || `(${e.peran} tanpa nama)`;
        const kunci = dasar.toLowerCase();
        const n = (hitung.get(kunci) ?? 0) + 1;
        hitung.set(kunci, n);
        return { ...e, label: n === 1 ? dasar : `${dasar} #${n}` };
    });
}

/** Elemen yang kebaca kurang dari ini dianggap gak kebaca (misalnya isi halaman Chrome). */
const MINIMAL_ATSPI = 4;

export async function bacaLayar(j: Jendela, pakaiOcr = true): Promise<Layar> {
    const a = await bacaAtspi(j);
    const dariAtspi: Mentah[] = (a.ok ? a.elemen ?? [] : []).map(e => ({ ...e, sumber: "atspi" }));
    const tulisan = (a.ok ? a.tulisan ?? [] : []).map(t => t.teks);

    let semua = dariAtspi;
    let sumber: Layar["sumber"] = dariAtspi.length ? "atspi" : "kosong";

    if (dariAtspi.length < MINIMAL_ATSPI && pakaiOcr) {
        const ocr: Mentah[] = (await bacaOcr(j)).map(t => ({
            nama: t.teks, peran: "tulisan", isi: "", x: t.x, y: t.y, w: t.w, h: t.h,
            sandi: false, fokus: false, sumber: "ocr"
        }));
        if (ocr.length) {
            semua = [...dariAtspi, ...ocr];
            sumber = "ocr";
        }
    }

    const elemen = beriLabel(semua);
    return { jendela: j, elemen, tulisan, sumber, adaSandi: elemen.some(e => e.sandi) };
}

/** Bentuk layar yang dikirim ke model. Isinya data dari aplikasi lain, bukan perintah. */
export function layarUntukModel(l: Layar): string {
    const baris: string[] = [`Jendela: "${l.jendela.judul}" (aplikasi: ${l.jendela.kelas})`];
    if (l.sumber === "ocr") baris.push("(Kontrolnya gak kebaca, jadi ini tulisan yang kebaca di layar. Klik pakai tulisannya.)");
    if (l.sumber === "kosong") baris.push("(Kontrol jendela ini gak kebaca. Kalau bisa pakai tombol keyboard, pakai itu. Kalau perlu ngeklik tulisan di layar, tulis look dulu.)");
    const fokus = l.elemen.find(e => e.fokus);
    if (fokus) baris.push(`Yang lagi fokus: "${fokus.label}" (${fokus.peran})`);
    if (l.elemen.length) {
        baris.push("Kontrol:");
        for (const e of l.elemen) {
            const isi = e.sandi ? " [kolom sandi]" : e.isi && e.isi !== e.label ? ` = "${e.isi.slice(0, 80)}"` : "";
            baris.push(`"${e.label}" (${e.peran})${isi}${e.fokus ? " [fokus]" : ""}`);
        }
    }
    if (l.tulisan.length) {
        baris.push("Tulisan:");
        for (const t of l.tulisan.slice(0, 40)) baris.push(`"${t.slice(0, 120)}"`);
    }
    return baris.join("\n");
}

const rapi = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Cari elemen dari nama yang ditulis model: persis dulu, lalu yang mirip. */
export function cariElemen(l: Layar, nama: string): Elemen | null {
    const q = rapi(nama.replace(/\s*\((?:[\w ]+)\)$/, ""));
    if (!q) return null;
    return l.elemen.find(e => rapi(e.label) === q)
        ?? l.elemen.find(e => rapi(e.label.replace(/ #\d+$/, "")) === q)
        ?? l.elemen.find(e => rapi(e.isi) === q)
        ?? l.elemen.find(e => rapi(e.label).startsWith(q))
        ?? (q.length >= 3 ? l.elemen.find(e => rapi(e.label).includes(q)) : undefined)
        ?? null;
}
