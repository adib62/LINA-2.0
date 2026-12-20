import { IncomingMessage } from "http";
import { isIP } from "net";
import { HOST } from "../config/env";

const LOKAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
const TERBUKA = !["localhost", "127.0.0.1", "::1"].includes(HOST);

function hostname(url: string): string | null {
    try {
        return new URL(url).hostname;
    } catch {
        return null;
    }
}

/**
 * Cuma terima permintaan dari halaman LINA sendiri, bukan dari website lain yang
 * kebetulan dibuka di browser yang sama.
 *
 * - Host dicek buat nangkal DNS rebinding (domain luar yang diarahkan ke 127.0.0.1).
 * - Origin kosong = bukan permintaan lintas situs (curl, buka halaman langsung).
 * - Origin "null" ditolak, karena iframe sandbox di situs lain juga ngirim itu.
 */
export function asalDiizinkan(req: IncomingMessage): boolean {
    const host = hostname(`http://${req.headers.host ?? ""}`);
    if (!host) return false;

    // Alamat IP jaringan cuma berlaku kalau HOST_LINA sengaja dibuka.
    if (!LOKAL.has(host) && !(TERBUKA && isIP(host))) return false;

    const origin = req.headers.origin;
    if (!origin) return true;

    const asal = hostname(origin);
    return asal !== null && (LOKAL.has(asal) || origin === `http://${req.headers.host}`);
}
