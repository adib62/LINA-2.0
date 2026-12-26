import test from "node:test";
import assert from "node:assert/strict";
import { buildReactionInstruction } from "../src/services/reactionGuard";
import type { ChatMessage } from "../src/services/history";

const history = (pesan: string): ChatMessage[] => [
    {
        role: "assistant",
        content: JSON.stringify({
            indo: "Ih, aku LINA, bukan KAITO. Panggil aku LINA aja.",
            emosi: "ngambek"
        })
    },
    { role: "user", content: pesan }
];

test("reaksi ngambek lama dihentikan untuk pesan yang bukan salah panggil", () => {
    const result = buildReactionInstruction(history("Tadi aku mau cerita soal tugas."), "lina");
    assert.ok(result);
    assert.match(result, /PROTES SEBELUMNYA SUDAH SELESAI/);
    assert.match(result, /jangan mengulang koreksi/i);
});

test("sapaan langsung dengan nama lain boleh memicu reaksi baru yang singkat", () => {
    const result = buildReactionInstruction(history("Kaito, kamu lagi apa?"), "lina");
    assert.ok(result);
    assert.match(result, /PEMICU SALAH NAMA BARU/);
    assert.match(result, /SATU kalimat pendek/);
});

test("sapaan nama lain setelah salam dikenali", () => {
    const result = buildReactionInstruction(history("Hai Mina!"), "lina");
    assert.ok(result);
    assert.match(result, /PEMICU SALAH NAMA BARU/);
});

test("sapaan pembuka bukan dianggap nama asisten", () => {
    const pagi = buildReactionInstruction(history("Pagi, aku mau cerita."), "lina");
    const hai = buildReactionInstruction(history("Hai, LINA. Aku mau cerita."), "lina");
    assert.ok(pagi);
    assert.match(pagi, /PROTES SEBELUMNYA SUDAH SELESAI/);
    assert.ok(hai);
    assert.match(hai, /PROTES SEBELUMNYA SUDAH SELESAI/);
});

test("perbandingan dengan KAITO bukan salah panggil", () => {
    const result = buildReactionInstruction(history("Kaito lebih santai kalau ngobrol."), "lina");
    assert.ok(result);
    assert.match(result, /PROTES SEBELUMNYA SUDAH SELESAI/);
});

test("sudah memanggil LINA dengan benar tidak dianggap salah nama", () => {
    const result = buildReactionInstruction(history("LINA, aku mau cerita."), "lina");
    assert.ok(result);
    assert.match(result, /PROTES SEBELUMNYA SUDAH SELESAI/);
});

test("guard LINA tidak memengaruhi KAITO", () => {
    assert.equal(buildReactionInstruction(history("Tadi aku mau cerita."), "kaito"), null);
});

test("guard hanya aktif jika balasan sebelumnya memang mengoreksi nama", () => {
    const messages: ChatMessage[] = [
        { role: "assistant", content: JSON.stringify({ indo: "Iya, tadi aku sedang santai.", emosi: "normal" }) },
        { role: "user", content: "Ada kabar baru?" }
    ];
    assert.equal(buildReactionInstruction(messages, "lina"), null);
});
