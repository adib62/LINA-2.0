import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { rapikanUrl } from "../src/tools/browser/openUrl";
import { resolveExistingPath, UPLOAD_DIR } from "../src/config/paths";
import { alasanTolak } from "../src/services/penjagaTool";
import { bacaDesktop, cocokkan } from "../src/services/aplikasi";
import { bacaJson, tulisJson } from "../src/utils/simpanJson";
import { mintaKamera } from "../src/vision/webcam";
import { keluarKamera } from "../src/vision/kamera";

test("cuma alamat web yang boleh dibuka", () => {
    assert.equal(rapikanUrl("github.com"), "https://github.com/");
    for (const u of ["file:///etc/passwd", "javascript:alert(1)", "", "ftp://x.com"]) assert.equal(rapikanUrl(u), null);
});

test("file di luar lampiran dan hasil LINA gak bisa dibaca", () => {
    assert.throws(() => resolveExistingPath(".env.example"));
    assert.throws(() => resolveExistingPath("/etc/hostname"));
    assert.throws(() => resolveExistingPath(path.join(UPLOAD_DIR, "../settings.json")));
});

const boleh = (name: string, args: Record<string, unknown>, pesan: string, sebelumnya = "") =>
    alasanTolak({ name, args }, pesan, pesan, sebelumnya) === null;

test("tool cuma jalan kalau diminta", () => {
    assert.ok(!boleh("web.search", { jenis: "cuaca" }, "jam berapa sekarang?"));
    assert.ok(!boleh("web.search", { query: "x" }, "siapa nama lu?"));
    assert.ok(boleh("web.search", { query: "x" }, "lubang hitam itu apa sih"));
    assert.ok(!boleh("ui.mode", { mode: "chat" }, "gw capek banget"));
    assert.ok(boleh("ui.mode", { mode: "chat" }, "oke", "Mau pindah ke mode chat?"));
    assert.ok(!boleh("system.initiative", { aktif: false }, "siapa nama lu"));
    assert.ok(boleh("browser.manage", { aksi: "tutup_app" }, "tutup spotify"));
    assert.ok(!boleh("browser.manage", { aksi: "tutup_app" }, "spotify bagus gak sih"));
    assert.ok(boleh("browser.manage", { aksi: "youtube" }, "puterin lagu tulus"));
});

test("kamera cuma nyala kalau diminta", () => {
    assert.ok(mintaKamera("coba liat ini"));
    assert.ok(!mintaKamera("jangan liat ini"));
    assert.ok(!mintaKamera("gw lagi liat film"));
});

test("mode kamera keluar cuma kalau pengguna bilang udahan", () => {
    for (const p of ["out", "Out.", "lina out", "kaito, udahan", "oke keluar", "tutup kameranya", "kameranya matiin aja ya bro", "udah cukup"])
        assert.ok(keluarKamera(p), p);
    for (const p of ["ini apa?", "cukup bagus gak sih menurut lu barang ini", "ini keluaran tahun berapa?", "warnanya apa", "liat yang ini"])
        assert.ok(!keluarKamera(p), p);
});

test("aplikasi dicocokkan dari menu, bukan perintah bebas", () => {
    const app = bacaDesktop("firefox-esr", "[Desktop Entry]\nName=Firefox ESR\nGenericName=Web Browser\nExec=/usr/lib/firefox-esr/firefox-esr %u\n")!;
    assert.deepEqual(app.perintah, ["/usr/lib/firefox-esr/firefox-esr"]);
    assert.equal(cocokkan([app], "aplikasi firefox")?.id, "firefox-esr");
    assert.equal(cocokkan([app], "rm -rf"), null);
    assert.equal(bacaDesktop("x", "[Desktop Entry]\nName=X\nExec=x\nNoDisplay=true\n"), null);
});

test("file data yang rusak disisihkan, bukan ditimpa", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lina-"));
    const f = path.join(dir, "a.json");
    fs.writeFileSync(f, "[{\"isi\":\"penting\"},{");
    assert.deepEqual(bacaJson(f, []), []);
    tulisJson(f, [1]);
    const cadangan = fs.readdirSync(dir).find(n => n.includes(".rusak-"))!;
    assert.match(fs.readFileSync(path.join(dir, cadangan), "utf-8"), /penting/);
    assert.deepEqual(bacaJson(f, []), [1]);
    fs.rmSync(dir, { recursive: true });
});
