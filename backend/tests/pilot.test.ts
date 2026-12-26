import test from "node:test";
import assert from "node:assert/strict";
import { bacaPerintah, klikBerisiko, rapikanTombol, teksRahasia, tombolBerisiko } from "../src/pilot/perintah";
import { cariMonitor, monitorDari, namaMonitor, namaTombolX } from "../src/pilot/x11";
import { cariElemen, Layar } from "../src/pilot/layar";

test("pilot: perintah dibaca per baris", () => {
    assert.deepEqual(bacaPerintah('open "Kalkulator"'), { kerja: "open", teks: "Kalkulator" });
    assert.deepEqual(bacaPerintah('click "Simpan" double'), { kerja: "click", nama: "Simpan", dobel: true, kanan: false });
    assert.deepEqual(bacaPerintah('click "File" right'), { kerja: "click", nama: "File", dobel: false, kanan: true });
    assert.deepEqual(bacaPerintah('type "Cari" "kucing lucu"'), { kerja: "type", ke: "Cari", teks: "kucing lucu" });
    assert.deepEqual(bacaPerintah('type "halo \\"kamu\\""'), { kerja: "type", ke: "", teks: 'halo "kamu"' });
    assert.deepEqual(bacaPerintah("press Ctrl + T"), { kerja: "press", tombol: "ctrl+t" });
    assert.deepEqual(bacaPerintah("scroll up"), { kerja: "scroll", arah: "atas" });
    assert.deepEqual(bacaPerintah("wait 9000"), { kerja: "wait", ms: 3000 });
    assert.deepEqual(bacaPerintah("- `press enter`"), { kerja: "press", tombol: "enter" });
    assert.equal(bacaPerintah("Aku bakal klik tombolnya"), null);
    assert.equal(bacaPerintah("click"), null);
});

test("pilot: yang bisa ngehapus/ngirim nunggu izin", () => {
    for (const n of ["Kirim", "Send", "Hapus", "Delete #2", "Beli sekarang", "Uninstall", "Close", "Tutup"]) assert.ok(klikBerisiko(n), n);
    for (const n of ["Simpan", "Buka", "Downloads", "7", "Cari", "Closed captions"]) assert.ok(!klikBerisiko(n), n);

    assert.ok(tombolBerisiko("alt+f4", "Dolphin", "dolphin"));
    assert.ok(tombolBerisiko("F4 + Alt", "Dolphin", "dolphin"), "ejaan lain tetap ketangkep");
    assert.ok(tombolBerisiko("control+w", "x", "y"));
    assert.ok(tombolBerisiko("enter", "~ : zsh — Konsole", "konsole"), "enter di terminal");
    assert.ok(tombolBerisiko("enter", "(3) WhatsApp - Google Chrome", "Google-chrome"), "enter di chat");
    assert.equal(tombolBerisiko("enter", "Kalkulator", "kcalc"), null);
    assert.equal(tombolBerisiko("ctrl+t", "Firefox", "firefox"), null);
    assert.equal(rapikanTombol("Shift + Control + del"), "ctrl+shift+delete");
});

test("pilot: kata sandi & nomor kartu gak diketik", () => {
    assert.ok(teksRahasia("4111 1111 1111 1111"));
    assert.ok(teksRahasia("password gw rahasia123"));
    assert.ok(!teksRahasia("12+30="));
    assert.ok(!teksRahasia("kucing lucu"));
});

test("pilot: nama tombol buat xdotool", () => {
    assert.equal(namaTombolX("enter"), "Return");
    assert.equal(namaTombolX("ctrl+l"), "ctrl+l");
    assert.equal(namaTombolX("alt+tab"), "alt+Tab");
    assert.equal(namaTombolX("pagedown"), "Next");
    assert.equal(namaTombolX("f5"), "F5");
    assert.equal(namaTombolX("ctrl+$(rm -rf)"), null);
});

test("pilot: elemen dicari dari namanya", () => {
    const e = (label: string, peran = "push button") => ({ label, peran, isi: "", x: 0, y: 0, w: 10, h: 10, sandi: false, fokus: false, sumber: "atspi" as const });
    const layar = { elemen: [e("Simpan"), e("Simpan #2"), e("Downloads", "list item")] } as unknown as Layar;
    assert.equal(cariElemen(layar, "simpan")?.label, "Simpan");
    assert.equal(cariElemen(layar, "Simpan #2")?.label, "Simpan #2");
    assert.equal(cariElemen(layar, "Downloads (list item)")?.label, "Downloads");
    assert.equal(cariElemen(layar, "Down")?.label, "Downloads");
    assert.equal(cariElemen(layar, "Musik"), null);
});

test("pilot: pindahin jendela antar layar", () => {
    assert.deepEqual(bacaPerintah('move "laptop"'), { kerja: "move", ke: "laptop" });
    assert.deepEqual(bacaPerintah("move to monitor"), { kerja: "move", ke: "monitor" });
    assert.deepEqual(bacaPerintah("look"), { kerja: "look" });

    const layar = [
        { nama: "eDP-1", laptop: true, x: 1920, y: 0, w: 1366, h: 768 },
        { nama: "HDMI-2", laptop: false, x: 0, y: 0, w: 1920, h: 1080 }
    ];
    assert.equal(cariMonitor("laptop", layar)?.nama, "eDP-1");
    assert.equal(cariMonitor("monitor", layar)?.nama, "HDMI-2");
    assert.equal(cariMonitor("HDMI-2", layar)?.nama, "HDMI-2");
    assert.equal(cariMonitor("kulkas", layar), null);
    assert.equal(monitorDari({ x: 0, y: 28, w: 1920, h: 1052 }, layar)?.nama, "HDMI-2");
    assert.equal(monitorDari({ x: 1990, y: 108, w: 500, h: 300 }, layar)?.nama, "eDP-1");
    assert.equal(namaMonitor(layar[1], layar), "monitor");
});
