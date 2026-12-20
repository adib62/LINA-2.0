/**
 * Parser waktu Bahasa Indonesia.
 *
 * LLM sering salah kalau disuruh menghitung tanggal sendiri, jadi tool
 * menerima teks apa adanya ("besok jam 9", "5 menit lagi") dan konversi
 * ke timestamp dilakukan di sini.
 *
 * Semua perhitungan memakai waktu lokal mesin. Jalankan backend dengan
 * TZ=Asia/Jakarta kalau lokasi server berbeda.
 */

export interface ParsedTime {
    /** Epoch milidetik. */
    at: number;
    /** Bentuk yang enak dibaca manusia, buat konfirmasi ke pengguna. */
    label: string;
}

const HARI = [
    "minggu", "senin", "selasa", "rabu", "kamis", "jumat", "sabtu"
];

const SATUAN_MS: Record<string, number> = {
    detik: 1000,
    menit: 60 * 1000,
    jam: 60 * 60 * 1000,
    hari: 24 * 60 * 60 * 1000,
    minggu: 7 * 24 * 60 * 60 * 1000,
    bulan: 30 * 24 * 60 * 60 * 1000
};

export function formatWaktu(date: Date): string {
    return new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    }).format(date);
}

/** Terapkan kata pagi/siang/sore/malam ke jam 12-an. */
function terapkanPeriode(jam: number, teks: string): number {
    if (/malam/.test(teks)) {
        if (jam === 12) return 0;
        return jam < 12 ? jam + 12 : jam;
    }
    if (/sore|petang/.test(teks)) {
        return jam < 12 ? jam + 12 : jam;
    }
    if (/siang/.test(teks)) {
        return jam >= 1 && jam <= 5 ? jam + 12 : jam;
    }
    if (/pagi|subuh/.test(teks)) {
        return jam === 12 ? 0 : jam;
    }
    return jam;
}

const PERIODE = /\b(subuh|pagi|siang|sore|petang|malam)\b/;

const ANGKA: Record<string, number> = {
    satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9,
    sepuluh: 10, sebelas: 11
};

const BULAN = [
    "jan(?:uari)?", "feb(?:ruari)?", "mar(?:et)?", "apr(?:il)?", "mei", "juni?", "juli?",
    "agu(?:stus)?|agt", "sep(?:tember)?", "okt(?:ober)?", "nov(?:ember)?", "des(?:ember)?"
];

/** Samakan variasi tulisan: angka dalam kata, singkatan, dan "setengah 8" (= 7.30). */
function rapikanTeks(input: string): string {
    const kata = Object.keys(ANGKA).join("|");
    return input.toLowerCase().trim()
        .replace(/\bjum'at\b/g, "jumat")
        .replace(/\bahad\b/g, "hari minggu")
        .replace(/\b(?:jm|pkl|pukul)\b/g, "jam")
        .replace(/\btgl\b/g, "tanggal")
        .replace(/\b(?:mnt|menitan)\b/g, "menit")
        .replace(/\b(?:bsk|besoknya)\b/g, "besok")
        .replace(/\b(?:mlm|mlem|malem)\b/g, "malam")
        .replace(new RegExp(`\\b(${kata})\\s+belas\\b`, "g"), (_, k) => String(ANGKA[k] + 10))
        .replace(new RegExp(`\\b(${kata})\\s+puluh(?:\\s+(${kata})\\b)?`, "g"), (_, p, s) => String(ANGKA[p] * 10 + (s ? ANGKA[s] : 0)))
        .replace(new RegExp(`\\b(${kata})\\b`, "g"), k => String(ANGKA[k]))
        .replace(/\b(\d+) setengah (?=jam|hari)/g, "$1.5 ")
        .replace(/\bsetengah (?=jam|hari)/g, "0.5 ")
        .replace(/\bseperempat (?=jam)/g, "0.25 ")
        .replace(/\bse(?=(?:detik|menit|jam|hari|minggu|bulan)\b)/g, "1 ")
        .replace(/(\d+)\s*jam\s*setengah\b/g, (_, n) => `${n}.5 jam`)
        .replace(/\bsetengah (\d{1,2})\b/g, (_, n) => `${(Number(n) + 11) % 12 || 12}:30`);
}

/** Bulan depan kalau tanggalnya gak ada (misal 31 di bulan Februari), bukan meluber ke bulan lain. */
function pasangTanggal(tahun: number, bulan: number, hari: number): Date | null {
    const d = new Date(tahun, bulan, hari);
    return d.getDate() === hari ? d : null;
}

export function parseWaktu(input: string, now: Date = new Date()): ParsedTime | null {
    if (!input) return null;

    const teks = rapikanTeks(input);
    const hasil = (d: Date): ParsedTime => ({ at: d.getTime(), label: formatWaktu(d) });

    // ---------- 1. Format ISO ----------
    const iso = teks.match(/^(\d{4})-(\d{2})-(\d{2})(?:[t ](\d{2}):(\d{2}))?/);
    if (iso) {
        // Waktu dengan zona eksplisit dihormati; tanpa zona berarti waktu lokal (default jam 8).
        if (iso[4] && /(?:z|[+-]\d{2}:?\d{2})$/.test(teks)) {
            const d = new Date(input.trim());
            return isNaN(d.getTime()) ? null : hasil(d);
        }
        const d = pasangTanggal(+iso[1], +iso[2] - 1, +iso[3]);
        if (!d) return null;
        d.setHours(iso[4] ? +iso[4] : 8, iso[5] ? +iso[5] : 0, 0, 0);
        return hasil(d);
    }

    // ---------- 2. Relatif: "5 menit lagi", "1 jam 30 menit lagi", "2 hari lagi jam 9" ----------
    const target = new Date(now.getTime());

    // hariDitentukan: ada petunjuk hari sama sekali.
    // hariEksplisit: hari disebut jelas (besok/lusa/nama hari/tanggal),
    // sehingga hasil di masa lalu TIDAK boleh digeser ke besok.
    let hariDitentukan = false;
    let hariEksplisit = false;
    let sisa = teks;

    if (/\b(lagi|kemudian|dari sekarang|ke depan)\b/.test(teks)) {
        const potongan = [...teks.matchAll(/(?<!(?<!\d )jam |\d)(\d+(?:[.,]\d+)?)\s*(detik|menit|jam|hari|minggu|bulan)\b/g)];
        const total = potongan.reduce((n, p) => n + parseFloat(p[1].replace(",", ".")) * SATUAN_MS[p[2]], 0);

        if (total > 0) {
            for (const p of potongan) sisa = sisa.replace(p[0], " ");
            // "2 hari lagi jam 9": harinya dihitung, jamnya dari yang disebut di bawah.
            const harian = potongan.every(p => /hari|minggu|bulan/.test(p[2]));
            if (!harian || !/\bjam\s*\d|\d[.:]\d{2}|\b(subuh|pagi|siang|sore|petang|malam)\b/.test(sisa)) {
                return hasil(new Date(now.getTime() + total));
            }
            target.setTime(now.getTime() + total);
            hariDitentukan = hariEksplisit = true;
        }
    }

    // ---------- 3. Tentukan hari ----------
    if (!hariDitentukan) {
        if (/\blusa\b/.test(teks)) {
            target.setDate(target.getDate() + 2);
            hariDitentukan = hariEksplisit = true;
        } else if (/\b(besok|esok)\b/.test(teks)) {
            target.setDate(target.getDate() + 1);
            hariDitentukan = hariEksplisit = true;
        } else if (/\bhari ini\b|\bnanti\b|\bntar\b/.test(teks)) {
            // "nanti sore" berarti masa depan, jadi biarkan bisa digeser
            hariDitentukan = true;
        } else {
            // Nama hari: "senin", "jumat depan". "minggu depan" tanpa kata lain = 7 hari lagi.
            for (let i = 0; i < HARI.length; i++) {
                if (!new RegExp(`\\b${HARI[i]}\\b`).test(teks)) continue;
                const pekanDepan = i === 0 && /\bminggu depan\b/.test(teks) && !/\bhari minggu\b/.test(teks);
                const selisih = pekanDepan ? 7 : (i - target.getDay() + 7) % 7 || 7;
                // "senin minggu depan": cari nama hari yang lain dulu.
                if (pekanDepan) {
                    const lain = HARI.findIndex((h, n) => n > 0 && new RegExp(`\\b${h}\\b`).test(teks));
                    const keSenin = (1 - target.getDay() + 7) % 7 || 7;
                    target.setDate(target.getDate() + (lain > 0 ? keSenin + lain - 1 : selisih));
                } else {
                    target.setDate(target.getDate() + selisih);
                }
                hariDitentukan = hariEksplisit = true;
                break;
            }
        }
    }

    // Tanggal: "25 desember", "15 januari 2027", "25/12", atau "tanggal 15"
    const bulanPola = teks.match(new RegExp(`\\b(\\d{1,2})\\s+(${BULAN.join("|")})\\b(?:\\s+(\\d{4}))?`));
    const garis = teks.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/);
    const tanggal = teks.match(/\btanggal\s+(\d{1,2})\b/);
    const hariIni = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (bulanPola || garis) {
        const bln = bulanPola
            ? BULAN.findIndex(b => new RegExp(`^(?:${b})$`).test(bulanPola[2]))
            : Number(garis![2]) - 1;
        const [, hari, , tahun] = (bulanPola ?? garis)!;
        if (bln < 0 || bln > 11) return null;

        let d = pasangTanggal(tahun ? Number(tahun) : now.getFullYear(), bln, Number(hari));
        if (d && !tahun && d < hariIni) d = pasangTanggal(now.getFullYear() + 1, bln, Number(hari));
        if (!d) return null;
        target.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
        hariDitentukan = hariEksplisit = true;
        sisa = sisa.replace((bulanPola ?? garis)![0], " ");
    } else if (tanggal) {
        let d: Date | null = null;
        const tambah = /\bbulan depan\b/.test(teks) ? 1 : 0;
        for (let b = tambah; b < 14 && (!d || d < hariIni); b++) {
            d = pasangTanggal(now.getFullYear(), now.getMonth() + b, Number(tanggal[1]));
        }
        if (!d) return null;
        target.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
        hariDitentukan = hariEksplisit = true;
        sisa = sisa.replace(tanggal[0], " ");
    }

    // ---------- 4. Tentukan jam ----------
    // "jam 9", "jam 09.30", "8 malam", atau "07:15" telanjang
    const jamMatch =
        sisa.match(/\bjam\s*(\d{1,2})(?:[.:](\d{2}))?/) ||
        sisa.match(/\b(\d{1,2})[.:](\d{2})\b/) ||
        sisa.match(/\b(\d{1,2})()\s*(?:subuh|pagi|siang|sore|petang|malam)\b/);

    let jamDitentukan = false;

    if (jamMatch) {
        const jam = parseInt(jamMatch[1], 10);
        let menit = jamMatch[2] ? parseInt(jamMatch[2], 10) : 0;
        const lebih = sisa.match(/\b(lewat|lebih|kurang)\s*(\d{1,2}|seperempat)\b/);

        // Jam/menit ngawur (jam 25) ditolak, jangan diam-diam diganti jam lain.
        if (jam > 23 || menit > 59) return null;
        if (lebih) menit += (lebih[2] === "seperempat" ? 15 : Number(lebih[2])) * (lebih[1] === "kurang" ? -1 : 1);

        let jamFinal = terapkanPeriode(jam, sisa);
        // "besok jam 3" itu hampir pasti jam 3 sore. "jam 03.00" atau "jam 3 subuh" tetap dini hari.
        if (hariEksplisit && jam >= 1 && jam <= 4 && !/^0/.test(jamMatch[1]) && !PERIODE.test(sisa)) jamFinal = jam + 12;
        target.setHours(jamFinal, menit, 0, 0);
        // "jam 12 malam" = pergantian hari, jadi jatuhnya di hari berikutnya.
        if (jam === 12 && /malam/.test(sisa) && hariDitentukan) target.setDate(target.getDate() + 1);
        jamDitentukan = true;
    } else if (hariDitentukan || PERIODE.test(sisa)) {
        // Jam tidak disebut angkanya: ambil dari kata periode ("jumat sore"), kalau tidak default jam 8.
        let jamDefault = 8;

        if (/subuh/.test(teks)) jamDefault = 5;
        else if (/pagi/.test(teks)) jamDefault = 8;
        else if (/siang/.test(teks)) jamDefault = 12;
        else if (/sore|petang/.test(teks)) jamDefault = 16;
        else if (/malam/.test(teks)) jamDefault = 19;

        target.setHours(jamDefault, 0, 0, 0);
        jamDitentukan = true;
    }

    if (!jamDitentukan) return null;

    if (!hariEksplisit && target.getTime() <= now.getTime()) {
        // "jam 3" diucapkan jam 2 siang = jam 3 sore nanti, bukan jam 3 subuh besok.
        const jam = target.getHours();
        const pasti = PERIODE.test(sisa) || /^0/.test(jamMatch?.[1] ?? "");
        if (jamMatch && !pasti && jam >= 1 && jam < 12 && target.getTime() + 12 * 3_600_000 > now.getTime()) {
            target.setHours(jam + 12);
        } else {
            target.setDate(target.getDate() + 1);
            if (jamMatch && !pasti && jam >= 1 && jam <= 4) target.setHours(jam + 12);
        }
    }

    // "tanggal 21 jam 9" padahal sekarang tanggal 21 siang = bulan depan.
    if (tanggal && !bulanPola && !garis && target.getTime() <= now.getTime()) {
        const d = pasangTanggal(now.getFullYear(), now.getMonth() + 1, Number(tanggal[1]))
            ?? pasangTanggal(now.getFullYear(), now.getMonth() + 2, Number(tanggal[1]))!;
        target.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    }

    return hasil(target);
}

/** "dalam 5 menit", "3 jam lagi", "sudah lewat 2 hari" */
export function jarakWaktu(at: number, now: number = Date.now()): string {
    const diff = at - now;
    const lewat = diff < 0;
    const abs = Math.abs(diff);

    const menit = Math.round(abs / 60000);
    const jam = Math.round(abs / 3600000);
    const hari = Math.round(abs / 86400000);

    let inti: string;
    if (menit < 1) inti = "kurang dari semenit";
    else if (menit < 60) inti = `${menit} menit`;
    else if (jam < 48) inti = `${jam} jam`;
    else inti = `${hari} hari`;

    return lewat ? `${inti} yang lalu` : `${inti} lagi`;
}
