import test from "node:test";
import assert from "node:assert/strict";
import { getVoiceProfile, resolveVoiceStyle } from "../src/services/voiceProfiles";
import { EMOSI, bacaEmosi } from "../src/services/emosi";
test("profil fallback LINA dan KAITO berbeda", () => {
    const lina = getVoiceProfile("lina"), kaito = getVoiceProfile("kaito");
    assert.notDeepEqual(lina.fallback.senang, kaito.fallback.senang);
    assert.notDeepEqual(lina.fallback.semangat, kaito.fallback.semangat);
    assert.notDeepEqual(lina.fallback.lembut, kaito.fallback.lembut);
    assert.ok(!lina.styles.lembut.some(name => name === "ささやき" || name === "ヒソヒソ"));
    assert.ok(!kaito.styles.lembut.some(name => name === "ささやき" || name === "ヒソヒソ"));
});
test("LINA memilih native style yang sesuai untuk senang", () => {
    const styles = [{id:2,nama:"ノーマル"},{id:0,nama:"あまあま"},{id:6,nama:"ツンツン"},{id:36,nama:"ささやき"},{id:37,nama:"ヒソヒソ"}];
    const result = resolveVoiceStyle(styles, "senang", 2, "lina");
    assert.equal(result.id, 0); assert.equal(result.styleName, "あまあま");
    assert.deepEqual(result.tuning, getVoiceProfile("lina").fallback.senang);
});
test("KAITO memakai kurvanya sendiri pada speaker yang hanya punya style normal", () => {
    const result = resolveVoiceStyle([{id:100,nama:"ノーマル"}], "senang", 100, "kaito");
    assert.equal(result.id, 100); assert.equal(result.styleName, null);
    assert.deepEqual(result.tuning, getVoiceProfile("kaito").fallback.senang);
});
test("fallback emosi tetap ada saat katalog VOICEVOX gagal", () => {
    const result = resolveVoiceStyle([], "sedih", 47, "lina");
    assert.equal(result.id, 47); assert.deepEqual(result.tuning, getVoiceProfile("lina").fallback.sedih);
});
test("keenam emosi ekspresif selalu menerima tuning untuk kedua persona", () => {
    const emotions = ["senang", "semangat", "sedih", "marah", "takut", "lembut"] as const;
    const linaStyles = [
        { id: 2, nama: "ノーマル" },
        { id: 0, nama: "あまあま" },
        { id: 6, nama: "ツンツン" }
    ];
    const kaitoStyles = [{ id: 100, nama: "ノーマル" }];

    for (const emotion of emotions) {
        const lina = resolveVoiceStyle(linaStyles, emotion, 2, "lina");
        const kaito = resolveVoiceStyle(kaitoStyles, emotion, 100, "kaito");

        assert.ok(lina.tuning, `LINA: ${emotion} harus mendapat tuning`);
        assert.ok(kaito.tuning, `KAITO: ${emotion} harus mendapat tuning`);
        assert.deepEqual(lina.tuning, getVoiceProfile("lina").fallback[emotion]);
        assert.deepEqual(kaito.tuning, getVoiceProfile("kaito").fallback[emotion]);
    }
});

test("LINA punya style native untuk ngambek, cemburu, dan manja", () => {
    const styles = [{id:2,nama:"ノーマル"},{id:0,nama:"あまあま"},{id:6,nama:"ツンツン"}];
    const ngambek = resolveVoiceStyle(styles, "ngambek", 2, "lina");
    const cemburu = resolveVoiceStyle(styles, "cemburu", 2, "lina");
    const manja = resolveVoiceStyle(styles, "manja", 2, "lina");
    assert.equal(ngambek.id, 6);
    assert.equal(cemburu.id, 6);
    assert.equal(manja.id, 0);
    assert.ok(ngambek.tuning && cemburu.tuning && manja.tuning);
});

test("label emosi baru dikenali parser dan fallback tidak dikenal tetap normal", () => {
    for (const emotion of ["ngambek", "cemburu", "manja"]) {
        assert.ok(EMOSI.includes(emotion as typeof EMOSI[number]));
        assert.equal(bacaEmosi(emotion), emotion);
    }
    assert.equal(bacaEmosi("emosi-ngarang"), "normal");
});

test("emosi normal mempertahankan speaker pilihan pengguna", () => {
    const result = resolveVoiceStyle([{id:2,nama:"ノーマル"}], "normal", 36, "lina");
    assert.equal(result.id, 36); assert.equal(result.tuning, null);
});
