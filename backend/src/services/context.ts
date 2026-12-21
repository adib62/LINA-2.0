import { konteksMood } from "./mood";
import { konteksOrang } from "./orang";
import { aturanSikap, searchMemory, topikContextBlock } from "./memory";
import { searchVault } from "./vaultIndex";
import { learningContextBlock } from "./learning";

/** Semua konteks yang disuntik ke system prompt, dipakai voice mode dan chat mode. */
export async function buildKonteks(pesan: string): Promise<string> {
    const catatanVault = await searchVault(pesan);

    return (
        aturanSikap() +
        konteksMood() +
        konteksOrang(pesan) +
        (await searchMemory(pesan)) +
        topikContextBlock() +
        (await learningContextBlock(pesan)) +
        (catatanVault
            ? "\n\nCATATAN VAULT OBSIDIAN YANG RELEVAN (tulisan pengguna sendiri, bukan fakta " +
              "yang udah dikonfirmasi lewat obrolan — pakai sebagai referensi, jangan diperlakukan " +
              `sama pastinya kayak ingatan):\n${catatanVault}`
            : "")
    );
}
