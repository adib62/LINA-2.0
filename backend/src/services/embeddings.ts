import { pipeline, cos_sim } from "@huggingface/transformers";

/**
 * Satu instance model embedding dipakai bareng oleh memory.ts (ingatan) dan
 * vaultIndex.ts (pencarian catatan Obsidian) — biar modelnya cuma di-load
 * sekali, bukan dobel (tiap load makan waktu beberapa detik).
 */
/** Multilingual, karena obrolannya bahasa Indonesia (model lama dominan Inggris). */
export const EMBEDDING_MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";

let extractor: any = null;

export async function loadEmbeddingModel() {
    if (!extractor) {
        extractor = await pipeline('feature-extraction', EMBEDDING_MODEL, { dtype: 'q8' });
    }
    return extractor;
}

export async function embed(text: string) {
    const model = await loadEmbeddingModel();
    const output = await model(text, { pooling: 'mean', normalize: true });
    return output.data;
}

export { cos_sim };
