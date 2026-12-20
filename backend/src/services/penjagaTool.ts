import { mintaInisiatif } from "../tools/system/initiative";
import { ToolCall } from "../tools/toolCall";

/**
 * Model kadang manggil tool yang gak nyambung: ditanya jam malah nyari cuaca, dicurhatin
 * malah pindah mode. Di sini panggilannya dicocokin sama ucapan pengguna. Kalau ragu,
 * dibolehin; yang ditolak cuma yang jelas gak diminta.
 */

const PINDAH_MODE =
    /\b(mode|pindah|buka|balik|masuk|switch)\b.{0,25}\b(chat|suara|voice|agent|agen)\b|\b(chat|suara|voice|agent|agen)\s+mode\b/i;

const SOAL_CUACA = /\b(cuaca\w*|hujan\w*|ujan\w*|gerimis|mendung|cerah|panas|dingin|suhu|badai|angin|payung|jas hujan|weather)\b/i;

const MINTA_CARI = /\b(cari\w*|nyari\w*|googling|google|browsing|search|wikipedia|internet)\b/i;

/** Cuma cocok kalau seluruh pesannya nanya waktu, jadi "jam berapa final bola?" tetap boleh dicari. */
const TANYA_WAKTU =
    /^\W*(?:(?:eh|bro|bang|lina|kaito|btw|sekarang|skrg|ini)\W+)*(?:jam|pukul|hari|tanggal|tgl)\s+(?:berapa|brp|apa)(?:\W+(?:sekarang|skrg|hari|ini|nih|ya|yah|sih|bro|bang|dong|lina|kaito))*\W*$/i;

const TANYA_ASISTEN =
    /\b(?:siapa\s+(?:nama\s+)?|nama\s+|umur\s+|apa\s+kabar\s+)(?:lu|lo|elu|kamu)\b|\b(?:lu|lo|elu|kamu)\s+(?:itu\s+)?(?:siapa|bisa\s+apa|lagi\s+(?:apa|ngapain))\b/i;

const BERTANYA =
    /\?|\b(apa\w*|siapa\w*|kapan|di\s?mana|mana|kenapa|knp|mengapa|gimana|gmn|bagaimana|berapa|brp|jelas\w*|cerita\w*|kasih\s+tau|tau|tentang|soal|sejarah|arti\w*|maksud\w*|terangin|info\w*|berita|harga|kurs|skor|sebut\w*|cek|bahas|update|rekomendasi)\b/i;

/** Aksi yang langsung kelihatan di laptop pengguna, jadi harus jelas diminta. */
const BUKA = /\b(buka\w*|bukain|open|jalanin|jalankan|nyalain|start|kunjungi|masuk)\b/i;
const DIMINTA: Record<string, RegExp> = {
    buka_app: BUKA,
    buka_url: BUKA,
    tutup_app: /\b(tutup\w*|close|matiin|matikan|keluar\w*|kill)\b/i,
    youtube: /\b(youtube|yutub|yt|puter\w*|putar\w*|play|setel\w*|stel\w*|lagu|musik|video|nonton\w*|tonton\w*|dengerin)\b/i,
    cari: MINTA_CARI,
    media: /\b(pause|jeda\w*|stop|berhenti\w*|henti\w*|matiin|matikan|lanjut\w*|terusin|resume|next|skip|ganti|berikutnya|sebelumnya|prev\w*|balik)\b/i
};

/** Balasan pendek kayak "iya boleh" menyetujui tawaran asisten sebelumnya. */
const SETUJU = /^\W*(?:iya+|ya+|yoi|boleh|ok\w*|gas\w*|lanjut|sip|mau|silakan|yuk|yaudah)(?:\W+\w+){0,2}\W*$/i;

/**
 * Alasan penolakan (dikirim ke model biar jawab ulang), atau null kalau boleh.
 * `pertanyaan` = pesan terakhir digabung pertanyaan yang disambungnya.
 */
export function alasanTolak(
    toolCall: ToolCall,
    pesan: string,
    pertanyaan: string,
    jawabanSebelumnya: string
): string | null {
    const ucapan = SETUJU.test(pesan) ? `${pesan} ${jawabanSebelumnya}` : pesan;
    const args = toolCall.args ?? {};

    switch (toolCall.name) {
        case "system.initiative":
            return mintaInisiatif(ucapan, args.aktif !== false) ? null
                : "Pengguna TIDAK meminta pengingat dinyalakan atau dimatikan, dan jangan bilang akan diam.";

        case "ui.mode":
            return PINDAH_MODE.test(ucapan) ? null
                : "Pengguna TIDAK meminta pindah mode tampilan.";

        case "browser.manage": {
            const pola = DIMINTA[String(args.aksi ?? "")];
            return !pola || pola.test(`${ucapan} ${pertanyaan}`) ? null
                : "Pengguna TIDAK meminta membuka, menutup, atau memutar apa pun.";
        }

        case "web.search": {
            const semua = `${ucapan} ${pertanyaan}`;
            if (TANYA_WAKTU.test(pesan)) return "Waktu sekarang sudah ada di INFORMASI SISTEM, jawab dari situ.";
            if (args.jenis === "cuaca" || /\bcuaca\b/i.test(String(args.query ?? ""))) {
                return SOAL_CUACA.test(semua) ? null : "Pengguna TIDAK menanyakan cuaca.";
            }
            if (MINTA_CARI.test(semua)) return null;
            if (TANYA_ASISTEN.test(pesan)) return "Pengguna bertanya tentang dirimu sendiri, jawab dari identitasmu.";
            return BERTANYA.test(semua) ? null : "Pengguna sedang mengobrol, bukan meminta informasi dari internet.";
        }
    }
    return null;
}
