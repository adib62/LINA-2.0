import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { barisBagian, bacaDiri, fileDiri, konteksDiri } from "../src/services/kepribadian";
import { bacaMood } from "../src/services/mood";

test("buku harian LINA dan KAITO terpisah dan beda", () => {
    const vault = fs.mkdtempSync(path.join(os.tmpdir(), "vault-"));
    const lama = process.env.PROMPTS_DIR;
    process.env.PROMPTS_DIR = vault;
    try {
        assert.equal(path.basename(fileDiri("kaito")), "KAITO - Diri.md");
        const kaito = bacaDiri("kaito"), lina = bacaDiri("lina");
        assert.match(barisBagian(kaito, "Sifat & cara ngomong")[0], /cowok/);
        assert.match(barisBagian(lina, "Sifat & cara ngomong")[0], /cewek/);
        assert.notDeepEqual(barisBagian(kaito, "Selera & pendapat gw"), barisBagian(lina, "Selera & pendapat gw"));
        assert.deepEqual(barisBagian(kaito, "Kebiasaan & lelucon kita"), []);
        assert.ok(!konteksDiri("kaito").includes("Catatan perubahan"));
    } finally {
        process.env.PROMPTS_DIR = lama;
        fs.rmSync(vault, { recursive: true });
    }
});

test("mood cuma dari daftar yang dikenal", () => {
    assert.equal(bacaMood("Capek"), "capek");
    assert.equal(bacaMood("galau parah"), null);
});
