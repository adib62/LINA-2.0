import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { bacaProfil, jawabProfil, lagiNanyaProfil, mintaChrome, pilihProfil, batalNanyaProfil } from "../src/services/profilChrome";

const LOCAL_STATE = JSON.stringify({
    profile: {
        profiles_order: ["Default", "Profile 2", "Profile 3", "Profile 4"],
        info_cache: {
            "Default": { name: "kampus.ac.id", gaia_name: "BUDI SANTOSO 21.11.0001" },
            "Profile 2": { name: "Kerja", gaia_name: "Budi Kerja" },
            "Profile 3": { name: "kampus.ac.id", gaia_name: "SITI AMINAH 21.11.0002" },
            "Profile 4": { name: "Main", gaia_name: "" }
        }
    }
});

test("profil chrome: nama kembar/domain diganti nama akun, urutan ikut Chrome", () => {
    const daftar = bacaProfil(LOCAL_STATE);
    assert.deepEqual(daftar.map(p => [p.folder, p.label]), [
        ["Default", "Budi Santoso"],
        ["Profile 2", "Kerja"],
        ["Profile 3", "Siti Aminah"],
        ["Profile 4", "Main"]
    ]);
    assert.deepEqual(bacaProfil("bukan json"), []);
});

test("profil chrome: jawaban pengguna dicocokkan", () => {
    const daftar = bacaProfil(LOCAL_STATE);
    const pilih = (s: string) => pilihProfil(s, daftar).map(p => p.folder);
    assert.deepEqual(pilih("kerja"), ["Profile 2"]);
    assert.deepEqual(pilih("yang akun Main aja"), ["Profile 4"]);
    assert.deepEqual(pilih("siti"), ["Profile 3"]);
    assert.deepEqual(pilih("pakai akun budi santoso"), ["Default"]);
    assert.deepEqual(pilih("kedua"), ["Profile 2"]);
    assert.deepEqual(pilih("3"), ["Profile 3"]);
    assert.deepEqual(pilih("kampus"), ["Default", "Profile 3"]);   // ambigu: ditanya ulang
    assert.deepEqual(pilih("budi"), ["Default", "Profile 2"]);
    assert.deepEqual(pilih("netflix"), []);
});

test("profil chrome: buka chrome -> ditanya -> dijawab -> dibuka", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-tes-"));
    fs.writeFileSync(path.join(folder, "Local State"), LOCAL_STATE);
    process.env.CHROME_CONFIG = folder;
    process.env.CHROME_BIN = "true";   // jangan beneran buka Chrome
    try {
        assert.equal(await mintaChrome("tolong bukain youtube"), null);

        const tanya = await mintaChrome("lina buka chrome");
        assert.match(tanya!.teks, /akun yang mana/);
        assert.ok(lagiNanyaProfil());

        assert.match((await jawabProfil("kampus"))!.teks, /Yang mana/);
        assert.match((await jawabProfil("yang siti"))!.teks, /Chrome akun Siti Aminah/);
        assert.equal(lagiNanyaProfil(), false);

        // Akun langsung disebut: gak nanya; sisa permintaan diterusin ke Pilot.
        const langsung = await mintaChrome("buka chrome pakai akun kerja terus buka youtube", true);
        assert.deepEqual(langsung, { teks: langsung!.teks, lanjutPilot: "buka youtube" });
        assert.match(langsung!.teks, /akun Kerja/);

        await mintaChrome("buka chrome");
        assert.match((await jawabProfil("gak jadi"))!.teks, /gak jadi/);
        assert.equal(lagiNanyaProfil(), false);

        // Ngomongin hal lain: pertanyaannya dilepas.
        await mintaChrome("buka chrome");
        assert.equal(await jawabProfil("eh besok cuacanya gimana ya di jogja"), null);
        assert.equal(lagiNanyaProfil(), false);
    } finally {
        batalNanyaProfil();
        delete process.env.CHROME_CONFIG;
        delete process.env.CHROME_BIN;
        fs.rmSync(folder, { recursive: true, force: true });
    }
});
