/**
 * Shim kompatibilitas. Dulu semua panggilan LLM lewat Groq SDK di sini.
 * Sekarang otak LINA provider-aware (NVIDIA utama, Groq alternatif) dan logikanya
 * pindah ke `services/llm.ts`. File ini dipertahankan supaya import lama
 * (`import { askGroq } from "./groq"`) tetap jalan tanpa perlu diubah.
 */
import { askLLM, AskOptions } from "./llm";

/** @deprecated pakai `askLLM` dari "./llm". Nama lama dipertahankan buat kompat. */
export const askGroq = askLLM;

export { AskOptions };
