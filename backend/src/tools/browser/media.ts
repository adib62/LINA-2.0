import { execFile } from "child_process";
import { promisify } from "util";
import { Tool } from "../tool";

const jalan = promisify(execFile);

/**
 * Kontrol lagu/video yang lagi diputar (YouTube di browser, Spotify, dll) lewat MPRIS,
 * standar Linux yang dipakai tombol media keyboard. Gak perlu install apa-apa.
 */
const PERINTAH: Record<string, { metode: string; kabar: string }> = {
    jeda: { metode: "Pause", kabar: "dijeda" },
    lanjut: { metode: "Play", kabar: "dilanjutin" },
    stop: { metode: "Stop", kabar: "dihentikan" },
    berikutnya: { metode: "Next", kabar: "diganti ke berikutnya" },
    sebelumnya: { metode: "Previous", kabar: "balik ke sebelumnya" }
};

async function gdbus(...args: string[]): Promise<string> {
    return (await jalan("gdbus", ["call", "--session", ...args], { timeout: 5000 })).stdout;
}

async function daftarPemutar(): Promise<string[]> {
    const nama = await gdbus("--dest", "org.freedesktop.DBus", "--object-path", "/org/freedesktop/DBus",
        "--method", "org.freedesktop.DBus.ListNames");
    return [...nama.matchAll(/'(org\.mpris\.MediaPlayer2\.[^']+)'/g)].map(m => m[1]);
}

async function status(pemutar: string): Promise<string> {
    const keluaran = await gdbus("--dest", pemutar, "--object-path", "/org/mpris/MediaPlayer2",
        "--method", "org.freedesktop.DBus.Properties.Get", "org.mpris.MediaPlayer2.Player", "PlaybackStatus")
        .catch(() => "");
    return keluaran.match(/'(\w+)'/)?.[1] ?? "";
}

export const MediaControl: Tool = {
    name: "browser.media",
    description: "Jeda, lanjutkan, hentikan, atau ganti lagu/video yang sedang diputar.",
    parameters: { perintah: `string — salah satu dari: ${Object.keys(PERINTAH).join(" | ")}` },

    async execute(args) {
        const perintah = PERINTAH[String(args.perintah ?? "").trim().toLowerCase()];
        if (!perintah) return { success: false, message: `Perintah media gak dikenal. Pilihan: ${Object.keys(PERINTAH).join(", ")}.` };
        if (process.platform !== "linux") return { success: false, message: "Kontrol lagu baru bisa di Linux." };

        let pemutar: string[];
        try {
            pemutar = await daftarPemutar();
        } catch {
            return { success: false, message: "Kontrol media sistem gak bisa diakses." };
        }

        // Yang lagi bunyi diutamakan; "lanjut" ke yang lagi dijeda.
        const dicari = perintah.metode === "Play" ? "Paused" : "Playing";
        const sasaran = [];
        for (const p of pemutar) if (await status(p) === dicari) sasaran.push(p);
        if (sasaran.length === 0) {
            return { success: false, message: perintah.metode === "Play" ? "Gak ada lagu yang lagi dijeda." : "Gak ada lagu atau video yang lagi diputar." };
        }

        for (const p of sasaran) {
            await gdbus("--dest", p, "--object-path", "/org/mpris/MediaPlayer2", "--method", `org.mpris.MediaPlayer2.Player.${perintah.metode}`);
        }
        return { success: true, message: `Lagu/video ${perintah.kabar}.` };
    }
};
