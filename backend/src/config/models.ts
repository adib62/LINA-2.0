export type Provider = "nvidia" | "groq" | "ollama";

export interface ModelInfo {
    /** ID yang dikirim ke provider. */
    id: string;
    /** Nama yang tampil di UI. */
    label: string;
    provider: Provider;
    /** Catatan singkat buat tooltip di UI. */
    note?: string;
    /** Udah dites nerima response_format json_object (sebagian model NVIDIA nolak, 400). */
    jsonMode?: boolean;
}

/**
 * Model yang tersedia untuk dipilih dari model selector di UI.
 * Tambah entri di sini kalau mau nambah model — UI otomatis ikut.
 *
 * NVIDIA (otak utama LINA) ada di atas. Semua lewat endpoint OpenAI-compatible
 * NVIDIA NIM (https://integrate.api.nvidia.com/v1).
 */
export const AVAILABLE_MODELS: ModelInfo[] = [
    {
        id: "nvidia/nemotron-3.5-super-vl-120b-a12b",
        label: "Nemotron 3.5 Super VL 120B (NVIDIA)",
        provider: "nvidia",
        note: "Default — otak utama LINA, paling akurat",
        jsonMode: true
    },
    {
        id: "nvidia/nemotron-3.5-lightning-30b-a3b",
        label: "Nemotron 3.5 Lightning 30B (NVIDIA)",
        provider: "nvidia",
        note: "Lebih ringan, tapi sering salah pilih fitur",
        jsonMode: true
    },
    {
        id: "qwen/qwen4-35b-a3b",
        label: "Qwen4 35B (NVIDIA)",
        provider: "nvidia",
        note: "Alternatif cerdas, bagus buat reasoning & multibahasa"
    },
    {
        id: "openai/gpt-oss-120b",
        label: "GPT-OSS 120B (Groq)",
        provider: "groq",
        note: "Alternatif lewat Groq (butuh GROQ_API_KEY)"
    },
    {
        id: "groq/compound",
        label: "Groq Compound",
        provider: "groq",
        note: "Multi-step, bisa browsing/tools bawaan Groq (butuh GROQ_API_KEY)"
    }
];

/**
 * Dipakai buat belajar mandiri. Dipatok di sini, karena model 30B sering ngelewatin kata gaul dan
 * fakta kalau pengguna ganti model chat-nya.
 */
export const LEARNING_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b";

export function findModel(id: string): ModelInfo | undefined {
    return AVAILABLE_MODELS.find(m => m.id === id);
}

/**
 * Tebak provider dari id model kalau gak terdaftar di AVAILABLE_MODELS.
 * Dipakai supaya model custom (diketik manual) tetap ke-routing ke endpoint yang benar.
 */
export function providerOf(id: string): Provider {
    const known = findModel(id);
    if (known) return known.provider;

    // Pola khas Groq; selain itu anggap NVIDIA (otak default LINA).
    if (id.startsWith("openai/gpt-oss") || id.startsWith("groq/")) return "groq";
    return "nvidia";
}

/**
 * Effort menentukan seberapa "keras" LINA mikir.
 * Dipakai frontend juga: cuma effort "high" yang nampilin timer Thinking.
 */
export const EFFORT_PRESET = {
    low: { temperature: 0.2, maxTokens: 1024 },
    medium: { temperature: 0.3, maxTokens: 2048 },
    high: { temperature: 0.5, maxTokens: 4096 }
} as const;
