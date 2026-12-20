import axios from "axios";
import { TAVILY_API_KEY } from "../config/env";

/** Sumber info terkini (berita, harga). 1 pencarian = 1 kredit Tavily. */

export type JenisTerkini = "berita" | "harga";

export interface HasilTerkini {
    judul: string;
    isi: string;
    url: string;
    tanggal: string | null;
}

const TOPIK: Record<JenisTerkini, object> = {
    berita: { topic: "news", time_range: "week" },
    harga: { topic: "finance", include_published_date: true }
};

export function tavilyAktif(): boolean {
    return TAVILY_API_KEY !== "";
}

function jelaskanError(error: unknown): Error {
    if (!axios.isAxiosError(error)) return error instanceof Error ? error : new Error(String(error));

    switch (error.response?.status) {
        case 401: return new Error("TAVILY_API_KEY salah atau gak berlaku. Cek backend/.env.");
        case 429: return new Error("Tavily lagi kena rate limit, coba lagi sebentar.");
        case 432:
        case 433: return new Error("Kredit Tavily habis.");
        default: return new Error(`Pencarian Tavily gagal (${error.response?.status ?? error.code ?? "jaringan"}).`);
    }
}

async function cari(query: string, opsi: object): Promise<HasilTerkini[]> {
    try {
        const { data } = await axios.post(
            "https://api.tavily.com/search",
            { query: query.slice(0, 300), search_depth: "basic", max_results: 5, ...opsi },
            { headers: { Authorization: `Bearer ${TAVILY_API_KEY}` }, timeout: 20_000 }
        );

        return (data?.results ?? []).map((r: Record<string, unknown>) => ({
            judul: String(r.title ?? ""),
            isi: String(r.content ?? "").slice(0, 900),
            url: String(r.url ?? ""),
            tanggal: typeof r.published_date === "string" ? r.published_date : null
        }));
    } catch (error) {
        // Error axios bawa header Authorization; jangan sampai key-nya ikut ke log.
        throw jelaskanError(error);
    }
}

export async function cariTerkini(query: string, jenis: JenisTerkini): Promise<HasilTerkini[]> {
    const hasil = await cari(query, TOPIK[jenis]);
    if (hasil.length > 0) return hasil;

    // Topik news/finance kadang kosong buat kata kunci Indonesia.
    return cari(query, { topic: "general", time_range: "week", include_published_date: true });
}
