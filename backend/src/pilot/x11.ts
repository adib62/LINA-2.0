import { execFile } from "child_process";

/**
 * Tangan Pilot di desktop Linux (X11): baca jendela lewat xprop, gerakin mouse & keyboard lewat
 * xdotool. Semua lewat execFile tanpa shell, jadi teks yang diketik gak mungkin jadi perintah.
 */

function jalankan(program: string, args: string[], timeout = 8000): Promise<string> {
    return new Promise((selesai, gagal) => {
        execFile(program, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
            if (err) gagal(err);
            else selesai(String(stdout));
        });
    });
}

export interface Jendela {
    id: string;
    pid: number;
    judul: string;
    kelas: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Jendela LINA sendiri gak boleh disetir. */
const KELAS_LINA = /\b(electron|lina|kaito)\b/i;
const JUDUL_LINA = /^(LINA|KAITO)$/;

async function properti(id: string): Promise<Record<string, string>> {
    const teks = await jalankan("xprop", ["-id", id, "WM_CLASS", "_NET_WM_PID", "_NET_WM_NAME", "WM_NAME", "_NET_WM_WINDOW_TYPE", "_NET_WM_STATE"]);
    const hasil: Record<string, string> = {};
    for (const baris of teks.split("\n")) {
        const m = baris.match(/^(\w+)\([^)]*\)\s*=\s*(.*)$/);
        if (m) hasil[m[1]] = m[2];
    }
    return hasil;
}

const tanpaKutip = (s = "") => s.replace(/^"|"$/g, "").replace(/\\"/g, "\"");

async function geometri(id: string): Promise<{ x: number; y: number; w: number; h: number }> {
    const teks = await jalankan("xwininfo", ["-id", id]);
    const angka = (label: string) => Number(teks.match(new RegExp(`${label}:\\s*(-?\\d+)`))?.[1] ?? 0);
    return { x: angka("Absolute upper-left X"), y: angka("Absolute upper-left Y"), w: angka("Width"), h: angka("Height") };
}

/** Jendela aplikasi paling atas (yang keliatan), selain jendela LINA, panel, dan desktop. */
export async function jendelaTeratas(): Promise<Jendela | null> {
    const daftar = await jendelaSemua();
    return daftar[0] ?? null;
}

/** Semua jendela aplikasi yang keliatan, dari yang paling atas. */
export async function jendelaSemua(): Promise<Jendela[]> {
    const teks = await jalankan("xprop", ["-root", "_NET_CLIENT_LIST_STACKING"]);
    const ids = (teks.split("#")[1] ?? "").split(",").map(s => s.trim()).filter(Boolean).reverse();
    const hasil: Jendela[] = [];
    for (const id of ids) {
        try {
            const p = await properti(id);
            const jenis = p._NET_WM_WINDOW_TYPE ?? "";
            if (jenis && !jenis.includes("_NET_WM_WINDOW_TYPE_NORMAL") && !jenis.includes("_NET_WM_WINDOW_TYPE_DIALOG")) continue;
            if (/DOCK|DESKTOP|NOTIFICATION/.test(jenis)) continue;
            if ((p._NET_WM_STATE ?? "").includes("_NET_WM_STATE_HIDDEN")) continue;
            const kelas = p.WM_CLASS ?? "";
            const judul = tanpaKutip(p._NET_WM_NAME ?? p.WM_NAME ?? "");
            if (KELAS_LINA.test(kelas) || JUDUL_LINA.test(judul)) continue;
            const g = await geometri(id);
            if (g.w < 50 || g.h < 50) continue;
            hasil.push({
                id,
                pid: Number(p._NET_WM_PID ?? 0),
                judul,
                kelas: kelas.split(",").map(s => tanpaKutip(s.trim())).pop() ?? "",
                ...g
            });
        } catch {
            /* jendelanya keburu ditutup */
        }
    }
    return hasil;
}

export async function jendelaAktif(): Promise<number> {
    try {
        return Number((await jalankan("xdotool", ["getactivewindow"], 2000)).trim());
    } catch {
        return 0;
    }
}

/**
 * Jadiin jendela ini yang aktif. True kalau beneran aktif: ngetik, nekan tombol, atau mindahin
 * jendela ke jendela yang salah itu bahaya, jadi yang manggil wajib ngecek hasilnya.
 */
export async function aktifkan(id: string): Promise<boolean> {
    const target = Number(id);
    if (await jendelaAktif() === target) return true;
    try {
        await jalankan("xdotool", ["windowactivate", id], 2000);
    } catch {
        /* dicek di bawah */
    }
    for (let i = 0; i < 10; i++) {
        if (await jendelaAktif() === target) return true;
        await tidur(100);
    }
    return false;
}

export async function posisiMouse(): Promise<{ x: number; y: number }> {
    const teks = await jalankan("xdotool", ["getmouselocation", "--shell"]);
    return {
        x: Number(teks.match(/X=(-?\d+)/)?.[1] ?? 0),
        y: Number(teks.match(/Y=(-?\d+)/)?.[1] ?? 0)
    };
}

const tidur = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Mouse "terbang" ke tujuan, biar kelihatan apa yang mau diklik. */
async function meluncur(x: number, y: number): Promise<void> {
    const awal = await posisiMouse();
    const langkah = 12;
    for (let i = 1; i <= langkah; i++) {
        const t = i / langkah;
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const px = Math.round(awal.x + (x - awal.x) * e);
        const py = Math.round(awal.y + (y - awal.y) * e);
        await jalankan("xdotool", ["mousemove", String(px), String(py)]);
        await tidur(18);
    }
}

export async function klik(x: number, y: number, opsi: { dobel?: boolean; kanan?: boolean } = {}): Promise<void> {
    await meluncur(Math.round(x), Math.round(y));
    await tidur(80);
    const args = ["click"];
    if (opsi.dobel) args.push("--repeat", "2", "--delay", "90");
    args.push(opsi.kanan ? "3" : "1");
    await jalankan("xdotool", args);
}

export async function ketik(teks: string): Promise<void> {
    // Baris baru diketik sebagai Enter oleh xdotool; jadi Enter cuma lewat "tekan" yang dicek.
    await jalankan("xdotool", ["type", "--clearmodifiers", "--delay", "14", "--", teks.replace(/[\r\n]+/g, " ")], 60_000);
}

const NAMA_TOMBOL: Record<string, string> = {
    enter: "Return", return: "Return", esc: "Escape", escape: "Escape", tab: "Tab", space: "space",
    spasi: "space", backspace: "BackSpace", delete: "Delete", del: "Delete", hapus: "Delete",
    up: "Up", down: "Down", left: "Left", right: "Right", atas: "Up", bawah: "Down", kiri: "Left", kanan: "Right",
    home: "Home", end: "End", pageup: "Prior", pagedown: "Next", pgup: "Prior", pgdn: "Next",
    ctrl: "ctrl", control: "ctrl", alt: "alt", shift: "shift", super: "super", win: "super", meta: "super",
    insert: "Insert", menu: "Menu", printscreen: "Print"
};

/** "ctrl+t" -> "ctrl+t", "alt+tab" -> "alt+Tab", "f5" -> "F5". Null kalau ada tombol aneh. */
export function namaTombolX(kombinasi: string): string | null {
    const bagian = kombinasi.toLowerCase().replace(/\s+/g, "").split("+").filter(Boolean);
    if (!bagian.length || bagian.length > 4) return null;
    const hasil: string[] = [];
    for (const b of bagian) {
        if (NAMA_TOMBOL[b]) hasil.push(NAMA_TOMBOL[b]);
        else if (/^f([1-9]|1[0-2])$/.test(b)) hasil.push(b.toUpperCase());
        else if (/^[a-z0-9]$/.test(b)) hasil.push(b);
        else if (/^[-=[\];',./`\\]$/.test(b)) hasil.push(b);
        else return null;
    }
    return hasil.join("+");
}

export async function tekan(kombinasi: string): Promise<void> {
    const x = namaTombolX(kombinasi);
    if (!x) throw new Error(`Tombol "${kombinasi}" gak dikenal.`);
    await jalankan("xdotool", ["key", "--clearmodifiers", x]);
}

export async function gulir(arah: "atas" | "bawah", x?: number, y?: number): Promise<void> {
    if (x !== undefined && y !== undefined) await jalankan("xdotool", ["mousemove", String(Math.round(x)), String(Math.round(y))]);
    await jalankan("xdotool", ["click", "--repeat", "5", "--delay", "30", arah === "atas" ? "4" : "5"]);
}

/* ============================ LAYAR (MONITOR) ============================ */

export interface Monitor {
    nama: string;
    laptop: boolean;
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Monitor yang kesambung, dari xrandr. Layar bawaan laptop namanya eDP/LVDS/DSI. */
export async function daftarMonitor(): Promise<Monitor[]> {
    // Monitor yang sambungannya goyang bikin xrandr sesekali gagal: anggap belum ada yang kedetek.
    const teks = await jalankan("xrandr", ["--current", "--listmonitors"]).catch(() => "");
    const hasil: Monitor[] = [];
    for (const baris of teks.split("\n")) {
        // " 0: +*eDP-1 1366/276x768/155+1920+0  eDP-1"
        const m = baris.match(/^\s*\d+:\s+\S+\s+(\d+)\/\d+x(\d+)\/\d+\+(-?\d+)\+(-?\d+)\s+(\S+)/);
        if (m) {
            const nama = m[5];
            hasil.push({ nama, laptop: /^(eDP|LVDS|DSI)/i.test(nama), w: +m[1], h: +m[2], x: +m[3], y: +m[4] });
        }
    }
    return hasil;
}

export function monitorDari(j: { x: number; y: number; w: number; h: number }, daftar: Monitor[]): Monitor | null {
    const cx = j.x + j.w / 2, cy = j.y + j.h / 2;
    return daftar.find(m => cx >= m.x && cx < m.x + m.w && cy >= m.y && cy < m.y + m.h) ?? null;
}

/** Nama monitor buat manusia: "laptop", atau "monitor (HDMI-2)" kalau ada lebih dari satu monitor luar. */
export function namaMonitor(m: Monitor, daftar: Monitor[]): string {
    if (m.laptop) return "laptop";
    return daftar.filter(x => !x.laptop).length > 1 ? `monitor ${m.nama}` : "monitor";
}

/** "laptop", "monitor", "HDMI-2" -> monitor yang dimaksud. */
export function cariMonitor(tujuan: string, daftar: Monitor[]): Monitor | null {
    const t = tujuan.toLowerCase();
    return daftar.find(m => t.includes(m.nama.toLowerCase()))
        ?? (/laptop|internal|bawaan|edp/.test(t) ? daftar.find(m => m.laptop) : undefined)
        ?? (/monitor|eksternal|external|hdmi|layar (?:besar|luar)|tv/.test(t) ? daftar.find(m => !m.laptop) : undefined)
        ?? null;
}

/**
 * Pindahin jendela ke monitor lain. Lewat KWin ("Window to Next Screen"), jadi jendela yang
 * di-maximize tetap ke-maximize di layar tujuan. Tanpa KWin: digeser pakai xdotool.
 */
export async function pindahKeMonitor(j: Jendela, tujuan: Monitor, daftar: Monitor[]): Promise<boolean> {
    for (let i = 0; i < daftar.length; i++) {
        const kini = monitorDari(await geometri(j.id), daftar);
        if (kini?.nama === tujuan.nama) return true;
        // Shortcut KWin mindahin jendela yang lagi aktif, jadi pastiin dulu itu jendela yang dimaksud.
        if (!await aktifkan(j.id)) return false;
        await tidur(150);
        try {
            await jalankan("qdbus6", ["org.kde.kglobalaccel", "/component/kwin", "org.kde.kglobalaccel.Component.invokeShortcut", "Window to Next Screen"]);
        } catch {
            await jalankan("xdotool", ["windowmove", j.id, String(tujuan.x + 40), String(tujuan.y + 40)]);
        }
        await tidur(500);
    }
    return monitorDari(await geometri(j.id), daftar)?.nama === tujuan.nama;
}
