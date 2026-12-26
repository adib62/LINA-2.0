import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

const prompt = (name: string) =>
    fs.readFileSync(path.resolve(__dirname, "../src/prompts", name), "utf-8");

test("LINA punya reaksi ngambek, cemburu playful, dan manja yang kontekstual", () => {
    const lina = prompt("persona-lina.txt");
    assert.match(lina, /salah menyebut namamu/);
    assert.match(lina, /cemburu kecil yang lucu/);
    assert.match(lina, /sedikit manja/);
    assert.match(lina, /jangan melarang Dipe bicara dengan orang lain/);
    assert.match(lina, /jangan mengulang sikap ngambek/);
});

test("KAITO punya karakter percaya diri, sarkastik ringan, dan tidak meniru LINA", () => {
    const kaito = prompt("persona-kaito.txt");
    assert.match(kaito, /percaya diri/);
    assert.match(kaito, /sedikit sarkastik/);
    assert.match(kaito, /bukan versi cowok\\s+dari LINA/);
    assert.match(kaito, /bukan karakter romantis atau posesif/);
});
