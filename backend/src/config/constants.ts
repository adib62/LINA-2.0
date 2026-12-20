export const DEFAULT_SPEAKER = 46;

/** 黒沢冴白 (ノーマル) */
export const DEFAULT_SPEAKER_KAITO = 100;

export const VOICE_SPEED = 1.4;

export const DEFAULT_JAPANESE = "こんにちは";

// Otak default LINA: Nemotron 3.5 Super VL 120B lewat NVIDIA. Di tes 21 Des 2026 paling akurat
// milih tool (26/26, Lightning 30B 19/26) dan paling cepat. Mode "thinking" dimatikan di llm.ts.
export const DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b";

/** Alias lama — banyak file masih import `GROQ_MODEL` sebagai "model default". */
export const GROQ_MODEL = DEFAULT_MODEL;

export const GROQ_TEMPERATURE = 0.3;

/** Batas waktu satu panggilan LLM sebelum dianggap kelamaan dan digagalkan. */
export const GROQ_TIMEOUT_MS = 45_000;

export const MAX_HISTORY = 40;

export const DEFAULT_INDONESIAN = "Maaf, sistem memproses.";

/**
 * Tools yang gak disuntik ke system prompt Voice Mode — hasilnya berupa file
 * (Word/PPT/PDF), gak ada gunanya di voice karena gak ada UI buat nampilin link
 * download. Dikeluarin biar prompt voice mode lebih ringkas & cepat.
 * Tetap tersedia penuh di Chat Mode.
 */
export const VOICE_EXCLUDED_TOOLS = ["document.manage"];