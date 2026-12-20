import { Tool } from "../tool";
import { bukaDiBrowser } from "./openUrl";

export const BrowserSearch: Tool = {
    name: "browser.search",
    description: "Membuka hasil pencarian Google di browser.",
    parameters: { query: "string" },

    async execute(args) {
        const query = String(args.query ?? "").trim();
        if (!query) return { success: false, message: "Kata kunci pencarian kosong." };

        await bukaDiBrowser(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
        return { success: true, message: `Hasil pencarian "${query}" dibuka di browser. Isinya tidak kamu baca, jadi jangan mengarang hasilnya.` };
    }
};
