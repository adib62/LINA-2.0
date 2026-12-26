import { Tool, ToolResult } from "../tool";
import {
    buatTugas, cariTugas, hapusTugas, listTugas, namaTugas, selesaikanTugas, Tugas, ubahDeadline
} from "../../services/tugas";
import { formatWaktu, jarakWaktu, parseWaktu } from "../../utils/datetime";

const AKSI = ["buat", "list", "selesai", "ubah", "hapus"] as const;

/** "jumat" tanpa jam = Jumat 23.59, kebiasaan deadline kuliah (bukan jam 8 pagi kayak pengingat). */
export function parseDeadline(teks: string, now = new Date()): number | null {
    const adaJam = /\b(jam|jm|pukul|pkl|menit|mnt|detik|subuh|pagi|siang|sore|petang|malam|malem|mlm|mlem|setengah)\b|\b\d{1,2}[.:]\d{2}\b/i.test(teks);
    if (adaJam) return parseWaktu(teks, now)?.at ?? null;
    // Harinya harus kebaca dulu, kalau gak "kapan-kapan jam 23.59" dikira hari ini.
    if (!/\bhari ini\b/i.test(teks) && !parseWaktu(teks, now)) return null;
    return parseWaktu(`${teks} jam 23.59`, now)?.at ?? null;
}

const rincian = (t: Tugas) => ({
    id: t.id,
    tugas: t.nama,
    matkul: t.matkul,
    deadline: formatWaktu(new Date(t.deadline)),
    jarak: jarakWaktu(t.deadline),
    selesai: t.done
});

const gagal = (message: string): ToolResult => ({ success: false, message });

export const TugasManage: Tool = {

    name: "tugas.manage",

    description:
        "Kelola tugas kuliah/sekolah yang punya deadline. Pakai INI, bukan reminder.manage atau calendar.manage, " +
        "kalau yang dibahas tugas, laporan, makalah, atau PR, termasuk 'ingetin tugas basis data, deadline Jumat'. " +
        "Pengingat H-3, H-1, dan 3 jam sebelum deadline dibuat otomatis, jadi jangan panggil reminder.manage lagi. " +
        "aksi buat: catat tugas baru. list: 'tugas gw apa aja', 'yang paling mepet apa'. " +
        "selesai: pengguna bilang tugasnya sudah selesai/dikumpul. ubah: deadline-nya berubah. hapus: batal atau salah catat. " +
        "Kirim deadline APA ADANYA seperti ucapan pengguna ('jumat', 'besok jam 9 malam'), jangan dihitung jadi tanggal. " +
        "Kalau pengguna belum menyebut deadline, tanyakan dulu, jangan dikarang.",

    parameters: {
        aksi: `string — salah satu dari: ${AKSI.join(" | ")}`,
        nama: "string — nama tugasnya, misal 'laporan praktikum' (wajib kecuali aksi list)",
        matkul: "string — mata kuliah, kalau disebut (opsional)",
        deadline: "string — kapan, bahasa sehari-hari (wajib untuk aksi buat dan ubah)",
        termasuk_selesai: "boolean — opsional, default false (aksi list)"
    },

    async execute(args) {
        const aksi = String(args.aksi ?? "").trim();
        const nama = String(args.nama ?? "").trim();
        const matkul = String(args.matkul ?? "").trim();
        const teksDeadline = String(args.deadline ?? "").trim();

        if (!(AKSI as readonly string[]).includes(aksi)) {
            return gagal(`Aksi "${aksi}" tidak dikenali. Pilihan: ${AKSI.join(", ")}.`);
        }

        if (aksi === "list") {
            const list = listTugas(args.termasuk_selesai === true);
            return {
                success: true,
                message: list.length ? `Ada ${list.length} tugas, urut dari deadline terdekat.` : "Tidak ada tugas yang tercatat.",
                data: list.map(rincian)
            };
        }

        if (!nama && !matkul) return gagal("Nama tugasnya belum disebut. Tanyakan tugas apa.");

        let deadline = 0;
        if (aksi === "buat" || aksi === "ubah") {
            if (!teksDeadline) return gagal("Deadline-nya belum disebut. Tanyakan kapan dikumpulnya.");
            const hasil = parseDeadline(teksDeadline);
            if (hasil === null) return gagal(`Deadline "${teksDeadline}" tidak bisa dipahami. Tanyakan ulang harinya.`);
            if (hasil <= Date.now()) return gagal(`Deadline itu (${formatWaktu(new Date(hasil))}) sudah lewat. Tanyakan yang benar kapan.`);
            deadline = hasil;
        }

        if (aksi === "buat") {
            const judul = nama || `Tugas ${matkul}`;
            const kembar = listTugas().find(t =>
                t.nama.toLowerCase() === judul.toLowerCase() && t.matkul.toLowerCase() === matkul.toLowerCase());
            if (kembar) {
                return gagal(`Tugas ${namaTugas(kembar)} sudah tercatat, deadline ${formatWaktu(new Date(kembar.deadline))}. ` +
                    "Tidak dicatat dua kali. Tanyakan apakah deadline-nya mau diubah.");
            }
            const t = buatTugas(judul, matkul, deadline);
            return {
                success: true,
                message: `Tugas ${namaTugas(t)} dicatat, deadline ${formatWaktu(new Date(deadline))} (${jarakWaktu(deadline)}).`,
                data: rincian(t)
            };
        }

        const cocok = cariTugas(`${nama} ${matkul}`);
        if (cocok.length === 0) return gagal(`Tugas "${nama || matkul}" tidak ditemukan di daftar tugas aktif.`);
        if (cocok.length > 1) {
            return { success: false, message: "Ada beberapa tugas yang cocok, belum ada yang diubah. Tanyakan yang mana.", data: cocok.map(rincian) };
        }

        const t = cocok[0];
        if (aksi === "selesai") {
            selesaikanTugas(t.id);
            return { success: true, message: `Tugas ${namaTugas(t)} ditandai selesai, tidak akan diingatkan lagi.` };
        }
        if (aksi === "hapus") {
            hapusTugas(t.id);
            return { success: true, message: `Tugas ${namaTugas(t)} dihapus.` };
        }
        ubahDeadline(t.id, deadline);
        return {
            success: true,
            message: `Deadline ${namaTugas(t)} diubah jadi ${formatWaktu(new Date(deadline))} (${jarakWaktu(deadline)}).`,
            data: rincian(t)
        };
    }
};
