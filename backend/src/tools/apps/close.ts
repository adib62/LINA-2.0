import { Tool } from "../tool";
import { cariAplikasi, tutupAplikasi } from "../../services/aplikasi";

export const CloseApp: Tool = {
    name: "app.close",
    description: "Menutup aplikasi yang lagi jalan.",
    parameters: { app: "string — nama aplikasi" },

    async execute(args) {
        const nama = String(args.app ?? "").trim();
        if (process.platform !== "linux") return { success: false, message: "Tutup aplikasi baru bisa di Linux." };

        const app = cariAplikasi(nama);
        if (!app) return { success: false, message: `Aplikasi "${nama}" tidak ditemukan di laptop ini.` };

        return tutupAplikasi(app) > 0
            ? { success: true, message: `${app.nama[0]} diminta menutup. Kalau ada kerjaan yang belum disimpan, aplikasinya bisa nanya dulu.` }
            : { success: false, message: `${app.nama[0]} lagi gak jalan.` };
    }
};
