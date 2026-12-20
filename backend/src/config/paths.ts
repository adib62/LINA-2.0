import * as fs from "fs";
import * as path from "path";

/** Semua file yang dibuat tool office mendarat di sini. */
export const OUTPUT_DIR = path.join(process.cwd(), "src", "data", "output");

/** Lampiran dari pengguna. */
export const UPLOAD_DIR = path.join(process.cwd(), "src", "data", "uploads");

export function ensureOutputDir(): void {
    if (!fs.existsSync(OUTPUT_DIR)) {
        fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    }
}

/**
 * Ubah nama file yang diminta LLM jadi path absolut di dalam OUTPUT_DIR.
 * LLM tidak pernah menentukan path secara bebas — hanya nama file, dan
 * `path.basename()` di sini membuang segala bentuk "../" atau path absolut
 * yang coba diselipkan. Timestamp ditambahkan supaya tidak saling menimpa.
 */
export function resolveOutputPath(requestedName: string, extension: string): string {
    ensureOutputDir();

    const base = path.basename(String(requestedName || "").trim());
    const safe = base.replace(/[^\w.\- ]/g, "_") || "output";

    const withoutExt = safe.toLowerCase().endsWith(`.${extension}`)
        ? safe.slice(0, -(extension.length + 1))
        : safe;

    const fileName = `${Date.now()}_${withoutExt}.${extension}`;

    return path.join(OUTPUT_DIR, fileName);
}

/**
 * Resolusi path INPUT (dibaca, bukan ditulis). Cuma file yang dilampirkan pengguna atau
 * yang dibuat LINA sendiri; .env, data obrolan, dan file lain di laptop gak bisa dibaca.
 */
export function resolveExistingPath(inputPath: string): string {
    const resolved = path.resolve(process.cwd(), inputPath);
    if (!fs.existsSync(resolved)) throw new Error("File tidak ditemukan.");

    // realpath: tautan di dalam folder gak boleh nunjuk ke luar.
    const asli = fs.realpathSync(resolved);
    const boleh = [OUTPUT_DIR, UPLOAD_DIR].some(d => fs.existsSync(d) && asli.startsWith(fs.realpathSync(d) + path.sep));
    if (!boleh) throw new Error("Cuma file yang dilampirkan atau hasil buatan LINA yang boleh dibaca.");
    return asli;
}
