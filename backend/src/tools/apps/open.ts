import { Tool } from "../tool";
import { bukaAplikasi, cariAplikasi } from "../../services/aplikasi";

export const OpenApp: Tool = {
    name: "app.open",
    description: "Membuka aplikasi yang terpasang di laptop.",
    parameters: { app: "string — nama aplikasi" },

    async execute(args) {
        const nama = String(args.app ?? "").trim();
        if (process.platform !== "linux") return { success: false, message: "Buka aplikasi baru bisa di Linux." };

        const app = cariAplikasi(nama);
        if (!app) return { success: false, message: `Aplikasi "${nama}" tidak ditemukan di laptop ini.` };

        await bukaAplikasi(app);
        return { success: true, message: `${app.nama[0]} dibuka.` };
    }
};
