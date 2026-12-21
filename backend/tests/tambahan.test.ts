import test from "node:test";
import assert from "node:assert/strict";
import { pecahKalimat } from "../src/services/voicevox";
import { jadiWav, rapikanNama } from "../src/services/sttCloud";
import { ingatanSesaat } from "../src/services/memory";

test("suara dipotong per kalimat, yang pendek digabung", () => {
    assert.deepEqual(pecahKalimat("眠れないのはしんどいな。何か考えてるのか？少しずつやればいい。"),
        ["眠れないのはしんどいな。", "何か考えてるのか？", "少しずつやればいい。"]);
    assert.deepEqual(pecahKalimat("うん。そうだね、まだ時間はあるよ。"), ["うん。そうだね、まだ時間はあるよ。"]);
    assert.deepEqual(pecahKalimat("よし"), ["よし"]);
    assert.deepEqual(pecahKalimat(""), []);
});

test("nama yang salah dengar dibenerin, kata biasa aman", () => {
    assert.equal(rapikanNama("Hello Kak Ito"), "Hello KAITO");
    for (const t of ["kayak itu loh", "kakak itu baik", "Kak itu bisa?"]) assert.equal(rapikanNama(t), t);
});

test("rekaman dibungkus jadi WAV yang bener", () => {
    const wav = jadiWav(Buffer.alloc(32000));
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(24), 16000);
    assert.equal(wav.length, 44 + 32000);
});

test("keadaan sesaat gak jadi ingatan, kebiasaan tetap", () => {
    assert.ok(ingatanSesaat("Pengguna tidak bisa tidur pada pukul 04.43 pagi."));
    assert.ok(ingatanSesaat("Pengguna sedang capek."));
    assert.ok(!ingatanSesaat("Pengguna sering tidak bisa tidur kalau minum kopi."));
    assert.ok(!ingatanSesaat("Pengguna kuliah jurusan statistik."));
});

test("bro gak boleh nempel di tiap jawaban KAITO", async () => {
    const { kurangiBro } = await import("../src/services/persona");
    assert.equal(kurangiBro("Suka, tentu. Sepak bola itu seru, bro.", ["Oh iya? Kuis apa itu, bro?"]), "Suka, tentu. Sepak bola itu seru.");
    assert.equal(kurangiBro("Bro, lu udah makan?", ["Gw suka Persija, bro."]), "Lu udah makan?");
    assert.equal(kurangiBro("Seru, bro.", ["Oke, yuk.", "Mandi dulu."]), "Seru, bro.");
});
