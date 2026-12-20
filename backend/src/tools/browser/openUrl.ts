import { spawn } from "child_process";
import { Tool } from "../tool";

/** Cuma alamat web biasa. Skema lain (file:, javascript:, dll) ditolak. */
export function rapikanUrl(masukan: string): string | null {
    const teks = masukan.trim();
    try {
        const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(teks) ? teks : `https://${teks}`);
        return /^https?:$/.test(url.protocol) && url.hostname ? url.href : null;
    } catch {
        return null;
    }
}

/** Tanpa shell, jadi isi URL gak mungkin kebaca sebagai perintah. */
export function bukaDiBrowser(url: string): Promise<void> {
    const [program, args] =
        process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] as const
        : process.platform === "darwin" ? ["open", [url]] as const
        : ["xdg-open", [url]] as const;

    return new Promise((selesai, gagal) => {
        const p = spawn(program, [...args], { detached: true, stdio: "ignore" });
        // xdg-open kadang nempel selama browsernya hidup, jadi gak ditunggu lama.
        const timer = setTimeout(selesai, 3000);
        p.on("error", e => { clearTimeout(timer); gagal(e); });
        p.on("exit", kode => { clearTimeout(timer); kode ? gagal(new Error("Browser gagal dibuka.")) : selesai(); });
        p.unref();
    });
}

export const OpenUrl: Tool = {
    name: "browser.open",
    description: "Open URL using default browser.",
    parameters: { url: "string" },

    async execute(args) {
        const url = rapikanUrl(String(args.url ?? ""));
        if (!url) return { success: false, message: "Alamatnya bukan alamat web yang valid." };

        await bukaDiBrowser(url);
        return { success: true, message: `URL ${url} berhasil dibuka.` };
    }
};
