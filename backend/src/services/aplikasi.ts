import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { execFileSync, spawn } from "child_process";

/**
 * Buka/tutup aplikasi yang terpasang di laptop (Linux). Yang bisa dibuka cuma aplikasi
 * dari menu (file .desktop), jadi model gak bisa nyelipin perintah bebas.
 */
export interface Aplikasi {
    id: string;
    nama: string[];
    perintah: string[];
}

const FOLDER = [
    path.join(os.homedir(), ".local/share/applications"),
    path.join(os.homedir(), ".local/share/flatpak/exports/share/applications"),
    "/var/lib/flatpak/exports/share/applications",
    "/var/lib/snapd/desktop/applications",
    "/usr/local/share/applications",
    "/usr/share/applications"
];

/** Program yang dipakai banyak aplikasi sekaligus, jadi gak aman dijadiin patokan buat nutup. */
const UMUM = new Set(["sh", "bash", "zsh", "env", "python", "python3", "java", "node", "electron", "perl", "pkexec", "sudo", "snap"]);

const rapi = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function bacaDesktop(id: string, isi: string): Aplikasi | null {
    const bagian = isi.split(/^\[/m).find(b => b.startsWith("Desktop Entry]")) ?? "";
    const ambil = (k: string) => bagian.match(new RegExp(`^${k}\\s*=\\s*(.+)$`, "m"))?.[1].trim();
    if (/^(NoDisplay|Hidden)\s*=\s*true/mi.test(bagian) || !ambil("Exec")) return null;

    const nama = ["Name", "Name\\[id\\]", "GenericName", "GenericName\\[id\\]"].map(ambil).filter((x): x is string => !!x);
    const perintah = (ambil("Exec")!.match(/"[^"]*"|\S+/g) ?? [])
        .map(x => x.replace(/^"|"$/g, "")).filter(x => !/^%[a-zA-Z]$/.test(x));
    return { id, nama: [...nama, id.split(".").pop()!], perintah };
}

function daftarAplikasi(): Aplikasi[] {
    const hasil = new Map<string, Aplikasi>();
    for (const folder of FOLDER) {
        if (!fs.existsSync(folder)) continue;
        for (const f of fs.readdirSync(folder)) {
            const id = f.replace(/\.desktop$/, "");
            if (id === f || hasil.has(id)) continue;
            try {
                const app = bacaDesktop(id, fs.readFileSync(path.join(folder, f), "utf-8"));
                if (app) hasil.set(id, app);
            } catch { /* tautan rusak, lewati */ }
        }
    }
    return [...hasil.values()];
}

/** Nama persis menang, lalu awalan, lalu yang mengandung semua katanya. */
export function cocokkan(daftar: Aplikasi[], cari: string): Aplikasi | null {
    const q = rapi(cari.replace(/\b(aplikasi|app|program)\b/gi, " "));
    if (q.length < 2) return null;
    const uji: ((n: string) => boolean)[] = [
        n => n === q,
        n => n.startsWith(`${q} `),
        n => q.split(" ").every(k => ` ${n} `.includes(` ${k} `))
    ];
    for (const cocok of uji) {
        const ada = daftar.filter(a => a.nama.some(n => cocok(rapi(n)))).sort((a, b) => a.nama[0].length - b.nama[0].length);
        if (ada[0]) return ada[0];
    }
    return null;
}

export function cariAplikasi(nama: string): Aplikasi | null {
    return cocokkan(daftarAplikasi(), nama);
}

export function bukaAplikasi(app: Aplikasi): Promise<void> {
    return new Promise((selesai, gagal) => {
        const p = spawn("gtk-launch", [app.id], { detached: true, stdio: "ignore" });
        p.on("error", gagal);
        p.on("exit", kode => kode === 0 ? selesai() : gagal(new Error(`${app.nama[0]} gagal dibuka.`)));
        p.unref();
    });
}

interface Proses { pid: number; ppid: number; nama: Set<string> }

function daftarProses(): Proses[] {
    const uid = process.getuid?.();
    return fs.readdirSync("/proc").filter(d => /^\d+$/.test(d)).flatMap(d => {
        try {
            if (fs.statSync(`/proc/${d}`).uid !== uid) return [];
            const stat = fs.readFileSync(`/proc/${d}/stat`, "utf-8");
            const nama = new Set<string>([stat.slice(stat.indexOf("(") + 1, stat.lastIndexOf(")"))]);
            nama.add(path.basename(fs.readFileSync(`/proc/${d}/cmdline`, "utf-8").split("\0")[0]));
            try { nama.add(path.basename(fs.readlinkSync(`/proc/${d}/exe`))); } catch { /* gak boleh dibaca */ }
            return [{ pid: Number(d), ppid: Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]), nama }];
        } catch {
            return [];
        }
    });
}

/** Minta aplikasinya nutup baik-baik (SIGTERM). Balikin jumlah proses yang diminta tutup. */
export function tutupAplikasi(app: Aplikasi): number {
    const [program, ...sisa] = app.perintah;
    if (path.basename(program) === "flatpak") {
        execFileSync("flatpak", ["kill", sisa.find(x => /^[\w-]+(\.[\w-]+){2,}$/.test(x)) ?? app.id], { stdio: "ignore" });
        return 1;
    }

    const target = new Set([path.basename(program)]);
    try {
        const lokasi = path.isAbsolute(program) ? program : execFileSync("which", [program], { encoding: "utf-8" }).trim();
        target.add(path.basename(fs.realpathSync(lokasi)));
    } catch { /* cukup pakai namanya */ }
    if (/libreoffice|soffice/.test([...target].join())) target.add("soffice.bin");
    for (const u of UMUM) target.delete(u);
    if (target.size === 0) throw new Error(`${app.nama[0]} gak bisa ditutup otomatis dengan aman.`);

    const semua = daftarProses();
    const cocok = semua.filter(p => [...p.nama].some(n => target.has(n)));
    const pidCocok = new Set(cocok.map(p => p.pid));

    for (let pid = process.pid; pid > 1;) {
        if (pidCocok.has(pid)) throw new Error(`${app.nama[0]} gak aku tutup, soalnya aku jalan di situ.`);
        pid = semua.find(p => p.pid === pid)?.ppid ?? 0;
    }

    const induk = cocok.filter(p => !pidCocok.has(p.ppid));
    for (const p of induk) process.kill(p.pid, "SIGTERM");
    return induk.length;
}
