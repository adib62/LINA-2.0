import test from "node:test";
import assert from "node:assert/strict";
import { parseWaktu } from "../src/utils/datetime";

// Senin, 21 Desember 2026, 14.00
const SEKARANG = new Date(2026, 11, 21, 14, 0);
const KASUS: [string, string | null][] = [
    ["besok 8 malam", "22-12 20:00"], ["besok jam setengah 8 malam", "22-12 19:30"],
    ["25 desember", "25-12 08:00"], ["tanggal 15 januari jam 9", "15-1 09:00"], ["25/12 jam 7 malam", "25-12 19:00"],
    ["minggu jam 9", "27-12 09:00"], ["senin jam 8", "28-12 08:00"], ["minggu depan", "28-12 08:00"],
    ["setengah jam lagi", "21-12 14:30"], ["dua jam lagi", "21-12 16:00"], ["sejam lagi", "21-12 15:00"],
    ["1 jam 30 menit lagi", "21-12 15:30"], ["satu setengah jam lagi", "21-12 15:30"], ["2 hari lagi jam 9", "23-12 09:00"],
    ["jam 3", "21-12 15:00"], ["besok jam 3", "22-12 15:00"], ["besok jam 03.00", "22-12 03:00"], ["07:15", "22-12 07:15"],
    ["jam 12 malam", "22-12 00:00"], ["nanti malam", "21-12 19:00"], ["tanggal 21 jam 9", "21-1 09:00"],
    ["jam 25", null], ["31 februari", null], ["kapan-kapan", null], ["", null]
];

for (const [teks, harapan] of KASUS) {
    test(`waktu: "${teks}"`, () => {
        const w = parseWaktu(teks, SEKARANG);
        const d = w && new Date(w.at);
        const dua = (n: number) => String(n).padStart(2, "0");
        assert.equal(d && `${d.getDate()}-${d.getMonth() + 1} ${dua(d.getHours())}:${dua(d.getMinutes())}`, harapan);
    });
}

test("tanggal 30 dari akhir Januari gak meluber ke 2 Maret", () => {
    const w = parseWaktu("tanggal 30 jam 9", new Date(2027, 0, 31, 14, 0))!;
    assert.equal(new Date(w.at).getDate(), 30);
});
