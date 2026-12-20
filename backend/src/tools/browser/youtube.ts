import { Tool } from "../tool";
import { bukaDiBrowser } from "./openUrl";

/** Video pertama dari halaman hasil pencarian YouTube; null kalau gak ketemu. */
export async function videoPertama(query: string): Promise<string | null> {
    const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
        headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "id,en;q=0.8" },
        signal: AbortSignal.timeout(10_000)
    });
    if (!res.ok) return null;
    const id = (await res.text()).match(/"videoId":"([\w-]{11})"/)?.[1];
    return id ? `https://www.youtube.com/watch?v=${id}` : null;
}

/** Diputar di browser pengguna sendiri, jadi bisa dijeda/di-skip kayak biasa (lihat media.ts). */
export const BrowserYoutube: Tool = {
    name: "browser.youtube",
    description: "Putar video YouTube pertama yang cocok di browser pengguna.",
    parameters: { query: "string" },

    async execute(args) {
        const query = String(args.query ?? "").trim();
        if (!query) return { success: false, message: "Mau diputerin apa? Judul atau penyanyinya belum disebut." };

        const video = await videoPertama(query).catch(() => null);
        await bukaDiBrowser(video ?? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`);

        return video
            ? { success: true, message: `Video YouTube "${query}" dibuka di browser dan mulai diputar.` }
            : { success: true, message: `Video yang pas gak ketemu otomatis, jadi hasil pencarian YouTube "${query}" dibuka di browser.` };
    }
};
