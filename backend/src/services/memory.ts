import * as path from "path";
import { embed, cos_sim, EMBEDDING_MODEL } from "./embeddings";
import { syncMemoryToObsidian } from "./obsidianSync";
import { bacaJson, tulisJson } from "../utils/simpanJson";

/** Entri kosong (bekas bug lama) diabaikan. */
function bacaMemori(): MemoryEntry[] {
    return bacaJson<MemoryEntry[]>(memoryFilePath, []).filter(m => m && entryText(m)?.trim());
}

let memoryVectors: {
    text: string;
    embedding: any;
}[] = [];

/**
 * Ingatan bisa berupa string polos (lama, sebelum ada sistem topik — tetap
 * "lepas" di Obsidian, gak dipaksa masuk induk manapun) atau objek dengan
 * topik (baru — dikelompokkan di bawah 1 note induk per topik di Obsidian).
 */
export type MemoryEntry = string | { text: string; topic: string };

export function entryText(entry: MemoryEntry): string {
    return typeof entry === "string" ? entry : entry.text;
}

function entryTopic(entry: MemoryEntry): string | null {
    return typeof entry === "string" ? null : (entry.topic?.trim() || null);
}

/**
 * Daftar topik yang udah pernah dipakai (unik, urutan pertama kali muncul).
 * Disuntik ke system prompt tiap chat, biar LLM bisa cek dan PAKAI ULANG topik
 * yang cocok — bukan ngarang topik baru tiap kali nyimpen ingatan yang temanya
 * sebenernya sama kayak yang udah ada.
 */
export function listTopics(): string[] {
    try {
        const data: MemoryEntry[] = bacaMemori();
        const topik: string[] = [];
        for (const entry of data) {
            const t = entryTopic(entry);
            if (t && !topik.some(x => x.toLowerCase() === t.toLowerCase())) {
                topik.push(t);
            }
        }
        return topik;
    } catch {
        return [];
    }
}

/** Blok siap-suntik ke system prompt (kosong kalau belum ada topik sama sekali). */
export function topikContextBlock(): string {
    const topik = listTopics();
    if (topik.length === 0) return "";

    return (
        "\n\nTOPIK INGATAN YANG SUDAH ADA (kalau ingatan baru yang mau kamu simpan " +
        "temanya sama/mirip salah satu ini, PAKAI PERSIS judul di bawah ini buat field " +
        "\"topik\" — JANGAN bikin judul baru kalau udah ada yang cocok):\n" +
        topik.map(t => `- ${t}`).join("\n")
    );
}

const memoryFilePath =
path.join(process.cwd(),
"src",
"data",
"memory.json"
);

export async function initMemory() {
    console.log(`⏳ Memuat model Semantic Embedding L.I.N.A (${EMBEDDING_MODEL})...`);

    const catatanMemori = bacaMemori();

    for (const entry of catatanMemori) {
        const teks = entryText(entry);
        const embedding = await embed(teks);
        memoryVectors.push({ text: teks, embedding });
    }
    console.log(`✅ Memori lokal L.I.N.A berhasil di-index! (${catatanMemori.length} ingatan dimuat)`);

    syncMemoryToObsidian(catatanMemori);
}

export async function searchMemory(pesan: string):Promise<string> {

    let konteksRelevan = "";

    if (memoryVectors.length === 0) {
        return "";
    }

    const queryEmbedding = await embed(pesan);

    const hasilPencarian = memoryVectors.map(mem => {
        const score = cos_sim(queryEmbedding, mem.embedding);

        return {
            text: mem.text,
            score
        };
    });

    hasilPencarian.sort((a, b) => b.score - a.score);

    if (hasilPencarian[0]?.score > 0.30) {
        const topMemories = hasilPencarian.filter(mem => mem.score > 0.30).slice(0, 3);

        konteksRelevan = topMemories.map(mem => `- ${mem.text}`).join("\n")

        if (konteksRelevan !=="") {
            console.log("Top Memory:");
            console.log(konteksRelevan);
        }
    }

    return konteksRelevan;
}

export function listMemories(): { text: string; topic: string }[] {
    try {
        const data: MemoryEntry[] = bacaMemori();
        return data.map(m => ({ text: entryText(m), topic: entryTopic(m) ?? "" }));
    } catch {
        return [];
    }
}

export function removeMemory(text: string): boolean {
    const data: MemoryEntry[] = bacaMemori();
    const sisa = data.filter(m => entryText(m) !== text);
    if (sisa.length === data.length) return false;

    tulisJson(memoryFilePath, sisa);
    memoryVectors = memoryVectors.filter(v => v.text !== text);
    syncMemoryToObsidian(sisa);
    return true;
}

/** Keadaan sesaat ("gak bisa tidur jam 4") bukan fakta tentang orangnya, jadi gak disimpan. */
const SESAAT = /\b((tidak|gak|nggak|belum) bisa tidur|ngantuk|mengantuk|lapar|haus|capek|lelah|gabut|bosan|bete|lagi sakit|sedang sakit|pusing)\b/i;
const KEBIASAAN = /\b(sering|selalu|biasanya|biasa|tiap|setiap|kebiasaan|rutin|suka)\b/i;

export function ingatanSesaat(teks: string): boolean {
    return SESAAT.test(teks) && !KEBIASAAN.test(teks);
}

/** Permintaan soal cara LINA bersikap: selalu dikirim, bukan cuma kalau topiknya kebetulan mirip. */
const SOAL_SIKAP = /\b(LINA|KAITO|asisten|respons|jawaban|balasan|panggil|memanggil|menyebut|sapa|obrolan|gaya|bahasa|format|tanda)\b/i;
const KEINGINAN = /\b(ingin|mau|minta|suka|tidak suka|gak suka|jangan|lebih suka|benci)\b/i;

export function aturanSikap(): string {
    const aturan = bacaMemori().map(entryText).filter(t => SOAL_SIKAP.test(t) && KEINGINAN.test(t));
    return aturan.length === 0 ? "" :
        "\n\nPERMINTAAN PENGGUNA SOAL CARAMU NGOBROL (selalu ikuti, menang atas contoh lain):\n" +
        aturan.slice(-15).map(t => `- ${t}`).join("\n");
}

export async function updateMemory(
    action: string,
    oldMemory: string,
    newMemory: string,
    topic: string = ""
){
    // LOGIKA PENYIMPANAN OTOMATIS
    try {
        newMemory = newMemory.trim();
        const rapi = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

        if (action === "replace") {
            // AI sering gak nyalin ingatan lamanya persis, jadi dicocokin longgar.
            const lama = bacaMemori().map(entryText).find(t => rapi(t) === rapi(oldMemory));
            if (lama) oldMemory = lama;
            else action = "add";   // yang mau diganti gak ada: simpan sebagai ingatan baru, jangan hilang
        }

        switch (action) {
            case "add":{

                //validasi sebelum di cek duplicate
                if (!newMemory || newMemory.trim() === "") {
                    console.log("⚠️ Ingatan baru kosong, tidak disimpan.");
                    break;
                }
                if (ingatanSesaat(newMemory)) {
                    console.log(`⚠️ Keadaan sesaat, bukan ingatan: "${newMemory}"`);
                    break;
                }
                //push memory

                //jika sudah ada di memory lina tidak akan menyimpan ulang data yang sama
                const currentData: MemoryEntry[] = bacaMemori();

                const sudahAda = currentData.some(m => entryText(m).toLowerCase() === newMemory.toLowerCase());

                if (sudahAda) {
                    console.log("⚠️ Ingatan baru sudah ada di memory.json, tidak disimpan ulang.");
                    break;
                }

                const entryBaru: MemoryEntry = topic && topic.trim() !== ""
                    ? { text: newMemory, topic: topic.trim() }
                    : newMemory;

                currentData.push(entryBaru);
                tulisJson(memoryFilePath, currentData);

                const embedding = await embed(newMemory);

                memoryVectors.push({ text: newMemory, embedding });

                console.log(
                    `💾 Ingatan baru berhasil disimpan ke memory.json: "${newMemory}"` +
                    (topic ? ` (topik: ${topic})` : "")
                );
                syncMemoryToObsidian(currentData);

                break;
            }

            case "replace": {
                if (!newMemory) {
                    console.log("⚠️ Pengganti ingatan kosong, ingatan lama dipertahankan.");
                    break;
                }
                const currentData: MemoryEntry[] = bacaMemori();

                const index = currentData.findIndex(m => entryText(m) === oldMemory);

                if (index !== -1) {
                    const lama = currentData[index];
                    // Kalau topik baru gak dikasih, pertahankan topik lama (kalau ada)
                    // biar ingatan yang direvisi gak "keluar" dari induknya sendiri.
                    const topikDipakai = topic && topic.trim() !== ""
                        ? topic.trim()
                        : (typeof lama === "object" ? lama.topic : "");

                    currentData[index] = topikDipakai ? { text: newMemory, topic: topikDipakai } : newMemory;
                    tulisJson(memoryFilePath, currentData);
                }

                const embedding = await embed(newMemory);
                memoryVectors = memoryVectors.filter(v => v.text !== oldMemory);
                memoryVectors.push({ text: newMemory, embedding });

                console.log("💾 Memory Update");
                syncMemoryToObsidian(currentData);
                break;
            }

            case "none": {
                break;
            }

            default:
                console.log(`action tidak dikenal: ${action}`);
                break;
        }

    } catch (error) {
        console.error("Gagal update memory", error);
    }
}
