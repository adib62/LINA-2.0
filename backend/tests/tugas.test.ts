import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

// JsonStore nyimpen relatif ke cwd: pindah dulu biar tes gak nyentuh data asli.
const kerja = fs.mkdtempSync(path.join(os.tmpdir(), "lina-tugas-"));
fs.mkdirSync(path.join(kerja, "src", "data"), { recursive: true });
process.chdir(kerja);
test.after(() => { process.chdir(os.tmpdir()); fs.rmSync(kerja, { recursive: true, force: true }); });

const layanan: typeof import("../src/services/tugas") = require("../src/services/tugas");
const { TugasManage, parseDeadline }: typeof import("../src/tools/tugas/manage") = require("../src/tools/tugas/manage");
const { alasanTolak }: typeof import("../src/services/penjagaTool") = require("../src/services/penjagaTool");

const ms = (tgl: number, jam = 0, menit = 0) => new Date(2026, 11, tgl, jam, menit).getTime();
const bersih = () => layanan.listTugas(true).forEach(t => layanan.hapusTugas(t.id));

test("deadline tanpa jam jatuh 23.59, jam yang disebut tetap dipakai", () => {
    const senin = new Date(2026, 11, 21, 14, 0);
    for (const [teks, harapan] of [
        ["jumat", ms(25, 23, 59)], ["hari ini", ms(21, 23, 59)], ["3 hari lagi", ms(24, 23, 59)],
        ["25 desember", ms(25, 23, 59)], ["minggu depan", ms(28, 23, 59)],
        ["jumat jam 23.59", ms(25, 23, 59)], ["besok jam 9 malam", ms(22, 21)], ["jumat sore", ms(25, 16)],
        ["5 jam lagi", ms(21, 19)]
    ] as [string, number][]) assert.equal(parseDeadline(teks, senin), harapan, teks);
    assert.equal(parseDeadline("kapan-kapan", senin), null);
    assert.equal(parseDeadline("", senin), null);
});

test("diingatkan H-3, H-1, dan 3 jam sebelumnya, masing-masing sekali", () => {
    bersih();
    const t = layanan.buatTugas("laporan", "Basis Data", ms(25, 23, 59), ms(20, 12));
    const perlu = (now: number) => layanan.tugasPerluDiingatkan(now).length;
    for (const [sebelum, saat] of [[ms(22, 8, 59), ms(22, 9)], [ms(24, 8, 59), ms(24, 9)], [ms(25, 20, 58), ms(25, 20, 59)]]) {
        assert.equal(perlu(sebelum), 0);
        assert.equal(perlu(saat), 1);
        layanan.tandaiDiingatkan(t.id, saat);
        assert.equal(perlu(saat), 0);
    }
    assert.equal(perlu(ms(27)), 0);
});

test("tahap yang kelewat digabung, tugas mepet gak langsung ditagih, yang selesai diam", () => {
    bersih();
    const t = layanan.buatTugas("laporan", "", ms(25, 23, 59), ms(20));
    assert.equal(layanan.tugasPerluDiingatkan(ms(24, 12)).length, 1);
    layanan.tandaiDiingatkan(t.id, ms(24, 12));
    assert.equal(layanan.tugasPerluDiingatkan(ms(24, 13)).length, 0);

    layanan.ubahDeadline(t.id, ms(30, 23, 59), ms(24, 13));
    assert.equal(layanan.tugasPerluDiingatkan(ms(27, 9)).length, 1);
    layanan.selesaikanTugas(t.id);
    assert.equal(layanan.tugasPerluDiingatkan(ms(27, 9)).length, 0);

    layanan.buatTugas("kuis", "", ms(25, 23, 59), ms(25, 12));
    assert.equal(layanan.tugasPerluDiingatkan(ms(25, 12)).length, 0);
});

test("tool: catat, tolak kembar, tanya kalau ambigu, selesai", async () => {
    bersih();
    const jalan = (args: Record<string, unknown>) => TugasManage.execute(args);
    assert.equal((await jalan({ aksi: "buat", nama: "laporan" })).success, false);
    assert.equal((await jalan({ aksi: "buat", nama: "laporan", matkul: "Basis Data", deadline: "besok" })).success, true);
    assert.equal((await jalan({ aksi: "buat", nama: "Laporan", matkul: "basis data", deadline: "lusa" })).success, false);
    assert.equal((await jalan({ aksi: "buat", nama: "laporan", matkul: "Fisika", deadline: "lusa" })).success, true);

    assert.equal((await jalan({ aksi: "selesai", nama: "laporan" })).success, false);
    assert.equal(layanan.listTugas().length, 2);
    assert.equal((await jalan({ aksi: "selesai", nama: "tugas basis data" })).success, true);
    assert.deepEqual(layanan.listTugas().map(t => t.matkul), ["Fisika"]);
});

test("kabar tugas kelar cuma kebaca kalau nyinggung tugas aktif", () => {
    bersih();
    const { nyinggungTugas, buatTugas } = layanan;
    const { kabarTugasKelar } = require("../src/services/penjagaTool");
    assert.ok(!nyinggungTugas("tugas udah kelar"));
    buatTugas("laporan", "Basis Data", ms(25), ms(20));
    assert.ok(nyinggungTugas("laporan basis data udah gw kumpulin") && kabarTugasKelar("laporan basis data udah gw kumpulin"));
    assert.ok(!nyinggungTugas("gw udah makan"));
    assert.ok(!kabarTugasKelar("tugasnya belum kelar"));
});

test("penjaga: deadline, selesai, dan hapus harus dari ucapan pengguna", () => {
    const boleh = (aksi: string, pesan: string, sebelumnya = "") =>
        alasanTolak({ name: "tugas.manage", args: { aksi } }, pesan, pesan, sebelumnya) === null;
    assert.ok(boleh("buat", "ingetin tugas basis data, deadline Jumat"));
    assert.ok(boleh("buat", "iya", "Mau aku catat?"));
    assert.ok(!boleh("buat", "capek banget banyak tugas"));
    assert.ok(boleh("selesai", "tugas basdat udah dikumpul"));
    assert.ok(!boleh("selesai", "tugas basdat belum selesai"));
    assert.ok(!boleh("hapus", "tugas basdat susah banget"));
    assert.ok(boleh("list", "tugas gw apa aja"));
});
