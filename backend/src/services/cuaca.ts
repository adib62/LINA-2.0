import axios from "axios";

/** Cuaca dari Open-Meteo: gratis, tanpa API key. */

const TIMEOUT_MS = 12_000;

/** Sebutan sehari-hari yang gak dikenal atau salah dikenali pencari kota Open-Meteo. */
const ALIAS: Record<string, string> = {
    jogja: "Yogyakarta", jogjakarta: "Yogyakarta", yogya: "Yogyakarta", jogya: "Yogyakarta", diy: "Yogyakarta",
    solo: "Surakarta", bali: "Denpasar", sby: "Surabaya", bdg: "Bandung", jkt: "Jakarta", smg: "Semarang",
    jaksel: "Jakarta", jakbar: "Jakarta", jaktim: "Jakarta", jakut: "Jakarta", jakpus: "Jakarta"
};

const KODE_CUACA: Record<number, string> = {
    0: "cerah", 1: "cerah berawan", 2: "berawan sebagian", 3: "mendung", 45: "berkabut", 48: "berkabut",
    51: "gerimis ringan", 53: "gerimis", 55: "gerimis lebat", 56: "gerimis membeku", 57: "gerimis membeku",
    61: "hujan ringan", 63: "hujan sedang", 65: "hujan lebat", 66: "hujan membeku", 67: "hujan membeku",
    71: "salju ringan", 73: "salju", 75: "salju lebat", 77: "butiran salju",
    80: "hujan lokal ringan", 81: "hujan lokal", 82: "hujan lokal sangat lebat",
    85: "hujan salju", 86: "hujan salju lebat",
    95: "badai petir", 96: "badai petir dan hujan es", 99: "badai petir dan hujan es lebat"
};

interface Lokasi {
    name: string;
    admin1?: string;
    country?: string;
    country_code?: string;
    population?: number;
    latitude: number;
    longitude: number;
}

interface Jam {
    hari: number;
    jam: number;
    kode: number;
    suhu: number;
    hujan: number;
}

interface Hari {
    label: string;
    nama: string;
    kode: number;
    min: number;
    max: number;
    hujan: number;
}

export interface LaporanCuaca {
    lokasi: string;
    sekarang: { kode: number; suhu: number; terasa: number; kelembapan: number };
    jam: Jam[];
    hari: Hari[];
}

/** Server-nya sesekali balikin kosong, jadi dicoba dua kali. */
async function ambil(url: string, params: Record<string, string | number>): Promise<any> {
    for (let percobaan = 1; ; percobaan++) {
        try {
            const { data } = await axios.get(url, { params, timeout: TIMEOUT_MS });
            if (data && typeof data === "object") return data;
            throw new Error("balasan kosong");
        } catch (error) {
            if (percobaan >= 2) {
                throw new Error(`Open-Meteo lagi gak bisa dihubungi (${error instanceof Error ? error.message : error}).`);
            }
            await new Promise(r => setTimeout(r, 500));
        }
    }
}

function namaInti(s: string): string {
    return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
        .replace(/^(kota|kabupaten|di|provinsi|pulau)\s+/, "").trim();
}

/** Nama yang persis sama menang; di antara itu, kota berpenduduk di Indonesia didahulukan. */
function skor(l: Lokasi, cari: string): number {
    if (namaInti(l.name) !== cari) return 0;
    if (!l.population) return 1;
    return l.country_code === "ID" ? 3 : 2;
}

function tanpaArah(nama: string): string {
    return nama.replace(/\s+(selatan|utara|barat|timur|pusat|tengah)$/i, "");
}

async function cariLokasi(kota: string, harusPersis: boolean): Promise<Lokasi | null> {
    const nama = ALIAS[namaInti(kota)] ?? kota;
    const hasil = await cariNama(nama);
    if (hasil) return harusPersis && skor(hasil, namaInti(nama)) < 2 ? null : hasil;

    // "Jakarta Selatan", "Bandung Utara": wilayahnya gak terdaftar, pakai kota induknya.
    const induk = tanpaArah(nama);
    return induk !== nama ? cariNama(induk) : null;
}

async function cariNama(nama: string): Promise<Lokasi | null> {
    const data = await ambil("https://geocoding-api.open-meteo.com/v1/search", { name: nama, count: 10, language: "id" });
    const hasil: Lokasi[] = data.results ?? [];
    const cari = namaInti(nama);

    return [...hasil].sort((a, b) =>
        skor(b, cari) - skor(a, cari) || (skor(a, cari) > 0 ? (b.population ?? 0) - (a.population ?? 0) : 0)
    )[0] ?? null;
}

/** Kota ini beneran disebut di teks (termasuk lewat sebutan lain), bukan tebakan model. */
export function kotaDisebut(kota: string, teks: string): boolean {
    const baku = ALIAS[namaInti(kota)] ?? kota;
    const induk = tanpaArah(baku);
    const sebutan = [kota, baku, ...Object.keys(ALIAS).filter(a => ALIAS[a] === baku || ALIAS[a] === induk)];
    const kataTeks = new Set(teks.toLowerCase().split(/[^\p{L}]+/u));
    const umum = new Set(["kota", "kabupaten", "selatan", "utara", "barat", "timur", "pusat", "tengah"]);

    return sebutan.some(s =>
        s.toLowerCase().split(/[^\p{L}]+/u).some(k => k.length >= 3 && !umum.has(k) && kataTeks.has(k))
    );
}

function namaHari(tanggal: string): string {
    return new Intl.DateTimeFormat("id-ID", { weekday: "long", timeZone: "UTC" })
        .format(new Date(`${tanggal}T00:00:00Z`)).toLowerCase();
}

function labelHari(tanggal: string, index: number): string {
    const hari = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
        .format(new Date(`${tanggal}T00:00:00Z`));
    return index === 0 ? `Hari ini (${hari})` : index === 1 ? `Besok (${hari})` : hari;
}

const kondisi = (kode: number): string => KODE_CUACA[kode] ?? "tidak diketahui";

/** null = kotanya gak ketemu. harusPersis: buat nama yang belum tentu kota (sisa kalimat pengguna). */
export async function ambilCuaca(kota: string, harusPersis = false): Promise<LaporanCuaca | null> {
    const lokasi = await cariLokasi(kota, harusPersis);
    if (!lokasi) return null;

    const d = await ambil("https://api.open-meteo.com/v1/forecast", {
        latitude: lokasi.latitude,
        longitude: lokasi.longitude,
        timezone: "auto",
        forecast_days: 7,
        current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code",
        hourly: "temperature_2m,precipitation_probability,weather_code",
        daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
    });

    const tanggal: string[] = d.daily.time;

    return {
        lokasi: [...new Set([lokasi.name, lokasi.admin1, lokasi.country].filter(Boolean))].join(", "),
        sekarang: {
            kode: d.current.weather_code,
            suhu: d.current.temperature_2m,
            terasa: d.current.apparent_temperature,
            kelembapan: d.current.relative_humidity_2m
        },
        jam: d.hourly.time.map((t: string, i: number) => ({
            hari: tanggal.indexOf(t.split("T")[0]),
            jam: Number(t.slice(11, 13)),
            kode: d.hourly.weather_code[i],
            suhu: d.hourly.temperature_2m[i],
            hujan: d.hourly.precipitation_probability[i] ?? 0
        })),
        hari: tanggal.map((t, i) => ({
            label: labelHari(t, i),
            nama: namaHari(t),
            kode: d.daily.weather_code[i],
            min: d.daily.temperature_2m_min[i],
            max: d.daily.temperature_2m_max[i],
            hujan: d.daily.precipitation_probability_max[i] ?? 0
        }))
    };
}

const BAGIAN_HARI: Record<string, [number, number]> = {
    pagi: [5, 10], siang: [11, 14], sore: [15, 18], malam: [19, 23]
};

function soalHujan(persen: number): string {
    if (persen >= 70) return "Kemungkinan besar hujan, siapin payung ya.";
    if (persen >= 40) return "Bisa hujan bisa nggak, mending bawa payung.";
    return "Kemungkinan hujannya kecil.";
}

function rentang(min: number, max: number): string {
    const [a, b] = [Math.round(min), Math.round(max)];
    return a === b ? `${a}°C` : `${a}–${b}°C`;
}

/**
 * Jawaban disusun di sini, bukan sama LLM: model 30B kebukti ngarang angka peluang
 * hujan walaupun datanya udah dikasih.
 */
export function susunJawabanCuaca(data: LaporanCuaca, pertanyaan: string): string {
    const q = pertanyaan.toLowerCase();

    if (/\b(seminggu|minggu ini|minggu depan|(beberapa|7|tujuh) hari)\b/.test(q)) {
        return `Prakiraan ${data.lokasi}, Bos:\n` + data.hari.map(h =>
            `${h.label}: ${kondisi(h.kode)}, ${rentang(h.min, h.max)}, peluang hujan ${h.hujan}%`
        ).join("\n") + "\nSumber: Open-Meteo.";
    }

    let index = /\blusa\b/.test(q) ? 2 : /\bbesok\b/.test(q) ? 1 : 0;
    if (index === 0) {
        // Dicari mulai besok, jadi "minggu" pas hari Minggu berarti Minggu depan (di luar data → hari ini).
        const cocok = data.hari.findIndex((h, i) => i > 0 && new RegExp(`\\b${h.nama}\\b`).test(q));
        if (cocok > 0) index = cocok;
    }

    const hari = data.hari[index];
    const bagian = Object.keys(BAGIAN_HARI).find(b => new RegExp(`\\b${b}\\b`).test(q));

    if (bagian) {
        const [dari, sampai] = BAGIAN_HARI[bagian];
        const jam = data.jam.filter(j => j.hari === index && j.jam >= dari && j.jam <= sampai);
        const suhu = jam.map(j => j.suhu);
        const hujan = Math.max(...jam.map(j => j.hujan));
        return `${hari.label} ${bagian} di ${data.lokasi}: ${kondisi(Math.max(...jam.map(j => j.kode)))}, ` +
            `${rentang(Math.min(...suhu), Math.max(...suhu))}, peluang hujan sampai ${hujan}%. ` +
            `${soalHujan(hujan)} Sumber: Open-Meteo.`;
    }

    const ringkas = `${kondisi(hari.kode)}, ${rentang(hari.min, hari.max)}, peluang hujan sampai ${hari.hujan}%`;

    if (index === 0) {
        const n = data.sekarang;
        return `Sekarang di ${data.lokasi} ${kondisi(n.kode)}, ${Math.round(n.suhu)}°C (terasa ${Math.round(n.terasa)}°C), ` +
            `kelembapan ${n.kelembapan}%. Seharian ini: ${ringkas}. Sumber: Open-Meteo.`;
    }

    return `${hari.label} di ${data.lokasi}: ${ringkas}. ${soalHujan(hari.hujan)} Sumber: Open-Meteo.`;
}
