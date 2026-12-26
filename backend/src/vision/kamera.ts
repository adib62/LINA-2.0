import { panggilVision } from "./client";
import { broadcast } from "../websocket/websocket";

/**
 * Mode kamera: "coba liat ini" nyalain kamera dan UI pindah ke tampilan kamera. Kameranya
 * nyala terus (tiap pesan dijawab sambil ngeliat) sampai pengguna bilang "out".
 */

export async function kameraAktif(): Promise<boolean> {
    try {
        return !!(await panggilVision<{ aktif?: boolean }>("/kamera/status")).aktif;
    } catch {
        return false;
    }
}

/** Nyalain mode kamera, lalu suruh UI pindah. False kalau webcam-nya gak kebuka. */
export async function nyalakanKamera(): Promise<boolean> {
    try {
        const d = await panggilVision<{ success?: boolean }>("/kamera/nyala");
        broadcast({ status: "KAMERA", aktif: !!d.success });
        return !!d.success;
    } catch {
        broadcast({ status: "KAMERA", aktif: false });
        return false;
    }
}

export async function matikanKamera(): Promise<void> {
    // UI balik duluan, gak usah nunggu kameranya beres dimatiin.
    broadcast({ status: "KAMERA", aktif: false });
    try {
        await panggilVision("/kamera/mati");
    } catch {
        /* vision-service mati: kameranya juga udah mati */
    }
}

const NAMA = /\b(lina|kaito|kai\s?to)\b[,.!\s]*/gi;
const KATA_KELUAR = /\b(out|aut|keluar|udahan|selesai|cukup|tutup|matiin|matikan|off|stop)\b/i;
const MATIIN_KAMERA = new RegExp(
    "\\b(?:kamera|webcam|camera)(?:nya)?\\b.*\\b(?:mati|matiin|matikan|tutup|off|udahan)\\b" +
    "|\\b(?:matiin|matikan|tutup|keluar\\s+dari)\\s+(?:kamera|webcam|camera)",
    "i"
);

/**
 * Pengguna mau keluar dari mode kamera? "out", "udahan", "tutup kameranya". Kata kayak
 * "cukup" atau "stop" cuma dihitung kalau kalimatnya pendek, biar "cukup bagus gak?" gak kena.
 */
export function keluarKamera(pesan: string): boolean {
    const bersih = pesan.replace(NAMA, " ").trim();
    if (MATIIN_KAMERA.test(bersih)) return true;
    return bersih.split(/\s+/).filter(Boolean).length <= 4 && KATA_KELUAR.test(bersih);
}
