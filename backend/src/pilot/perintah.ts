/**
 * Bahasa perintah Pilot: model nulis satu perintah per baris, dan tiap baris dijalanin satu-satu.
 * Ide dari mode Pilot OpenUltron (Apache-2.0); ini versi sendiri buat Linux.
 */

export type Perintah =
    | { kerja: "open"; teks: string }
    | { kerja: "click"; nama: string; dobel: boolean; kanan: boolean }
    | { kerja: "type"; teks: string; ke: string }
    | { kerja: "press"; tombol: string }
    | { kerja: "scroll"; arah: "atas" | "bawah" }
    | { kerja: "move"; ke: string }
    | { kerja: "look" }
    | { kerja: "wait"; ms: number }
    | { kerja: "say"; teks: string }
    | { kerja: "done"; teks: string };

const BARIS = /^(open|click|type|press|scroll|move|look|wait|say|done)\b\s*(.*)$/i;
const KUTIPAN = /"((?:[^"\\]|\\.)*)"/g;

export function bacaPerintah(baris: string): Perintah | null {
    const m = baris.trim().replace(/^[-*\d.)\s`]+/, "").replace(/`+$/, "").match(BARIS);
    if (!m) return null;
    const kerja = m[1].toLowerCase();
    const sisa = m[2].trim();
    const kutipan = [...sisa.matchAll(KUTIPAN)].map(k => k[1].replace(/\\"/g, "\""));
    const teks = kutipan[0] ?? "";

    switch (kerja) {
        case "open":
            return teks || sisa ? { kerja, teks: teks || sisa } : null;
        case "click": {
            if (!teks) return null;
            const ekor = sisa.slice(sisa.lastIndexOf("\"") + 1).toLowerCase();
            return { kerja, nama: teks, dobel: /\bdouble\b/.test(ekor), kanan: /\bright\b/.test(ekor) };
        }
        case "type":
            // type "teks"  atau  type "Nama kolom" "teks"
            if (kutipan.length >= 2) return { kerja, ke: kutipan[0], teks: kutipan[1] };
            return teks ? { kerja, ke: "", teks } : null;
        case "press": {
            const tombol = (teks || sisa).toLowerCase().replace(/\s+/g, "");
            return tombol ? { kerja, tombol } : null;
        }
        case "scroll":
            return { kerja, arah: /\bup\b|atas/i.test(sisa) ? "atas" : "bawah" };
        case "move": {
            // move "laptop" | move to monitor
            const ke = (teks || sisa.replace(/^(to|ke)\s+/i, "")).trim();
            return ke ? { kerja, ke } : null;
        }
        case "look":
            return { kerja };
        case "wait": {
            const ms = Number(sisa.match(/\d+/)?.[0] ?? 500);
            return { kerja, ms: Math.min(Math.max(ms, 100), 3000) };
        }
        case "say":
        case "done":
            return teks || sisa ? { kerja, teks: teks || sisa } : null;
    }
    return null;
}

/* ============================ YANG HARUS NUNGGU "YA" ============================ */

/** Tombol yang bisa ngehapus, ngirim, beli, masang, atau ngasih izin. */
const KLIK_BERISIKO = new RegExp(
    "\\b(delete|remove|erase|format|uninstall|install|send|post|publish|submit|buy|pay|purchase|order|checkout|" +
    "transfer|empty trash|reset|sign ?out|log ?out|shut ?down|restart|reboot|turn off|allow|grant|accept|agree|" +
    "hapus|buang|kosongkan|kirim|posting|unggah|upload|terbitkan|publikasikan|beli|bayar|pesan sekarang|" +
    "transfer|pasang|instal|copot|keluar akun|matikan|mulai ulang|izinkan|setuju|terima)\\b" +
    "|^(close|tutup)( tab| window| jendela)?$",
    "i"
);

const TOMBOL_BERISIKO = new Set([
    "alt+f4", "ctrl+w", "ctrl+shift+w", "ctrl+q", "shift+delete", "delete", "ctrl+shift+delete",
    "ctrl+alt+delete", "ctrl+alt+backspace", "super+l", "ctrl+alt+l"
]);

/** Enter di jendela ini bisa ngirim pesan / posting. */
const JENDELA_KIRIM = /whatsapp|telegram|discord|gmail|mail|thunderbird|outlook|twitter|\bx\.com|\/ x\b|facebook|instagram|messenger|slack|signal|teams|linkedin|reddit|komentar|comment|chat/i;
/** Enter di terminal ngejalanin perintah apa aja. */
const JENDELA_TERMINAL = /konsole|terminal|xterm|alacritty|kitty|tilix|terminator|yakuake|urxvt|wezterm|guake/i;

const URUTAN_MOD = ["ctrl", "shift", "alt", "super"];

/** "Control + W", "w+ctrl" -> "ctrl+w", biar ejaan lain gak lolos dari daftar berisiko. */
export function rapikanTombol(kombinasi: string): string {
    const alias: Record<string, string> = { control: "ctrl", del: "delete", win: "super", meta: "super", return: "enter" };
    const bagian = kombinasi.toLowerCase().replace(/\s+/g, "").split("+").filter(Boolean).map(b => alias[b] ?? b);
    const mod = bagian.filter(b => URUTAN_MOD.includes(b)).sort((a, b) => URUTAN_MOD.indexOf(a) - URUTAN_MOD.indexOf(b));
    return [...mod, ...bagian.filter(b => !URUTAN_MOD.includes(b))].join("+");
}

export function klikBerisiko(nama: string): boolean {
    return KLIK_BERISIKO.test(nama.replace(/ #\d+$/, "").trim());
}

/** Kenapa tombol ini perlu izin dulu, atau null kalau aman. */
export function tombolBerisiko(kombinasi: string, judulJendela: string, kelasJendela: string): string | null {
    const k = rapikanTombol(kombinasi);
    if (TOMBOL_BERISIKO.has(k)) return `${k} bisa nutup atau ngehapus sesuatu`;
    if (/^(ctrl\+)?(shift\+)?enter$/.test(k)) {
        const jendela = `${judulJendela} ${kelasJendela}`;
        if (JENDELA_TERMINAL.test(jendela)) return "Enter di terminal bakal ngejalanin perintahnya";
        if (JENDELA_KIRIM.test(jendela)) return "Enter di sini bisa langsung ngirim";
    }
    return null;
}

/** Teks yang kayak nomor kartu, PIN, atau kode OTP gak diketik Pilot. */
export function teksRahasia(teks: string): boolean {
    const angka = teks.replace(/[\s-]/g, "");
    return /^\d{12,19}$/.test(angka) || /\b(password|kata ?sandi|pin|otp|cvv)\b/i.test(teks);
}
