import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

const prompt = (name: string) =>
    fs.readFileSync(path.resolve(__dirname, "../src/prompts", name), "utf-8");

const normalizedPrompt = (name: string) =>
    prompt(name).replace(/\s+/g, " ").toLowerCase();

test("LINA punya reaksi ngambek, cemburu playful, dan manja yang kontekstual", () => {
    const lina = normalizedPrompt("persona-lina.txt");
    assert.ok(lina.includes("menyapamu langsung dengan nama kaito"));
    assert.ok(lina.includes("satu kejadian salah nama hanya mendapat satu protes"));
    assert.ok(lina.includes("jangan mengulang permintaan"));
    assert.ok(lina.includes("cemburu kecil yang lucu"));
    assert.ok(lina.includes("sedikit manja"));
    assert.ok(lina.includes("jangan melarang dipe bicara dengan orang lain"));
    assert.ok(lina.includes("jangan mengulang sikap ngambek"));
    assert.ok(lina.includes("anime slice-of-life modern"));
    assert.ok(lina.includes("bukan tsundere sepanjang waktu"));
    assert.ok(lina.includes("jangan memakai tawa pada dua balasan berturut-turut"));
    assert.ok(lina.includes("normal tetap pilihan utama"));
    assert.ok(lina.includes("jangan menjadikan \\"hehe\\" atau tawa lain sebagai pembuka otomatis"));
});

test("KAITO punya karakter percaya diri, sarkastik ringan, dan tidak meniru LINA", () => {
    const kaito = normalizedPrompt("persona-kaito.txt");
    assert.ok(kaito.includes("percaya diri"));
    assert.ok(kaito.includes("sedikit sarkastik"));
    assert.ok(kaito.includes("bukan versi cowok dari lina"));
    assert.ok(kaito.includes("bukan karakter romantis atau posesif"));
});
