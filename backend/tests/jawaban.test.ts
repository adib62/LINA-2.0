import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { coerceResponse } from "../src/utils/json";
import { markdownKeDocx } from "../src/utils/markdownDocx";
import { pesanMurni, tempelLampiran } from "../src/services/riwayat";

test("jawaban macet dan kepotong tetap jadi teks bersih", () => {
    const raw = `{"indo": "Halo, Bos.\\n\\n${"Aku siap, Bos. \\n\\n".repeat(80)}Aku si`;
    assert.equal(coerceResponse(raw).indo, "Halo, Bos.\n\nAku siap, Bos.");
});

test("jawaban normal gak diubah", () => {
    const indo = "Satu. Dua.\n1. Tumis bumbu.\n2. Masukkan nasi.";
    assert.equal(coerceResponse(JSON.stringify({ indo })).indo, indo);
});

test("keterangan lampiran gak ikut dianggap ucapan pengguna", () => {
    const isi = tempelLampiran("rangkum ini", { name: "ingetin cuaca.pdf", path: "/x" });
    assert.equal(pesanMurni(isi), "rangkum ini");
});

test("markdown jadi Word: judul, tabel, tebal", async () => {
    const zip = await JSZip.loadAsync(await markdownKeDocx("# Judul\n\nIsi **tebal**.\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n- butir"));
    const xml = await zip.file("word/document.xml")!.async("string");
    for (const t of ["Judul", "tebal", "<w:tbl>", "butir"]) assert.ok(xml.includes(t), t);
    assert.ok(!xml.includes("**") && !xml.includes("|"));
});
