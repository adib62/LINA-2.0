import axios from "axios";

/** Cari artikel jurnal di Crossref (gratis, tanpa API key). Cuma yang abstraknya tersedia. */

export interface Jurnal {
    judul: string;
    penulis: string[];
    tahun: number | null;
    jurnal: string;
    abstrak: string;
    url: string;
}

/** Abstrak Crossref berformat XML JATS. */
function teksPolos(s: unknown): string {
    return String(s ?? "")
        .replace(/<[^>]+>/g, " ")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim();
}

const JEDA_MS = 1_200;
const tidur = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Crossref nolak (429) kalau dipanggil berbarengan, jadi semua pencarian diantre. */
let antrean: Promise<unknown> = Promise.resolve();

export function cariJurnal(query: string, limit = 5): Promise<Jurnal[]> {
    const giliran = antrean.then(async () => {
        try {
            return await ambil(query, limit);
        } catch (error) {
            if (!axios.isAxiosError(error) || error.response?.status !== 429) throw error;
            await tidur(4_000);
            return ambil(query, limit);
        }
    });
    antrean = giliran.catch(() => undefined).then(() => tidur(JEDA_MS));
    return giliran;
}

async function ambil(query: string, limit: number): Promise<Jurnal[]> {
    const { data } = await axios.get("https://api.crossref.org/works", {
        params: {
            query: query.slice(0, 200),
            rows: limit,
            filter: "has-abstract:true,type:journal-article",
            select: "title,author,issued,DOI,abstract,container-title"
        },
        headers: { "User-Agent": "LINA-assistant/1.0" },
        timeout: 20_000
    });

    return (data?.message?.items ?? [])
        .filter((x: any) => x?.DOI && x?.title?.[0])
        .map((x: any) => ({
            judul: teksPolos(x.title[0]),
            penulis: (x.author ?? [])
                .map((a: any) => a.family ? `${a.family}${a.given ? `, ${String(a.given)[0]}.` : ""}` : String(a.name ?? ""))
                .filter(Boolean),
            tahun: x.issued?.["date-parts"]?.[0]?.[0] ?? null,
            jurnal: teksPolos(x["container-title"]?.[0]),
            abstrak: teksPolos(x.abstract).replace(/^abstra(ct|k)\s*:?\s*/i, "").slice(0, 1200),
            url: `https://doi.org/${x.DOI}`
        }));
}
