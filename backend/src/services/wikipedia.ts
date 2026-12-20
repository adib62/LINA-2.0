import axios from "axios";

/**
 * Sumber internet LINA (tanpa API key): Wikipedia buat pengetahuan umum,
 * Wiktionary Indonesia buat arti kata, termasuk banyak kata gaul.
 */

export interface WebResult {
    judul: string;
    isi: string;
    url: string;
}

const TIMEOUT_MS = 12_000;
const MAX_ISI = 1500;

interface WikiPage {
    title: string;
    index?: number;
    extract?: string;
    fullurl?: string;
    missing?: boolean;
}

async function panggil(host: string, params: Record<string, string | number>): Promise<WikiPage[]> {
    const { data } = await axios.get(`https://${host}/w/api.php`, {
        params: {
            action: "query",
            prop: "extracts|info",
            inprop: "url",
            explaintext: 1,
            format: "json",
            formatversion: 2,
            ...params
        },
        headers: { "User-Agent": "LINA-assistant/1.0" },
        timeout: TIMEOUT_MS
    });

    // MediaWiki balikin HTTP 200 walaupun gagal — jangan sampai dianggap "gak ada hasil".
    if (data?.error) throw new Error(`${host}: ${data.error.info ?? "error"}`);

    return data?.query?.pages ?? [];
}

function rapikan(pages: WikiPage[]): WebResult[] {
    return pages
        .filter(p => !p.missing && p.extract?.trim())
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .map(p => ({
            judul: p.title,
            isi: p.extract!.trim().slice(0, MAX_ISI),
            url: p.fullurl ?? ""
        }));
}

/** Cari artikel: Wikipedia Indonesia dulu, jatuh ke Inggris kalau kosong. */
export async function cariWikipedia(query: string, limit = 3): Promise<WebResult[]> {
    for (const host of ["id.wikipedia.org", "en.wikipedia.org"]) {
        const hasil = rapikan(await panggil(host, {
            generator: "search",
            gsrsearch: query.slice(0, 200),
            gsrlimit: limit,
            exintro: 1,
            exlimit: limit
        }));
        if (hasil.length > 0) return hasil;
    }
    return [];
}

/** Ambil entri kamus persis untuk satu kata; null kalau gak ada. */
export async function cariKata(kata: string): Promise<WebResult | null> {
    const hasil = rapikan(await panggil("id.wiktionary.org", {
        titles: kata.replace(/\|/g, " ").toLowerCase(),
        redirects: 1
    }));
    return hasil[0] ?? null;
}
