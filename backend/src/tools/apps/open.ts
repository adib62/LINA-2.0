import { Tool } from "../tool";
import { bukaAplikasi, cariAplikasi } from "../../services/aplikasi";
import { iniChrome, tanyaProfil } from "../../services/profilChrome";

export const OpenApp: Tool = {
    name: "app.open",
    description: "Membuka aplikasi yang terpasang di laptop.",
    parameters: { app: "string — nama aplikasi" },

    async execute(args) {
        const nama = String(args.app ?? "").trim();
        if (process.platform !== "linux") return { success: false, message: "Buka aplikasi baru bisa di Linux." };

        const app = cariAplikasi(nama);
        if (!app) return { success: false, message: `Aplikasi "${nama}" tidak ditemukan di laptop ini.` };

        // Chrome punya banyak akun: tanya dulu mau yang mana, jawabannya ditangkap di alur chat.
        if (iniChrome(app)) {
            const tanya = tanyaProfil();
            if (tanya) return { success: true, message: `Chrome BELUM dibuka. Tanyakan ke pengguna persis begini: "${tanya}"` };
        }

        await bukaAplikasi(app);
        return { success: true, message: `${app.nama[0]} dibuka.` };
    }
};
