import axios, { AxiosError } from "axios";
import Groq from "groq-sdk";

import { GROQ_API_KEY, NVIDIA_API_KEY, NVIDIA_BASE_URL } from "../config/env";
import { GROQ_TEMPERATURE, GROQ_TIMEOUT_MS, DEFAULT_MODEL } from "../config/constants";
import { EFFORT_PRESET, findModel, providerOf, Provider } from "../config/models";
import { ChatMessage } from "./history";
import { Effort } from "./settings";

/* =====================================================================
   LAPISAN LLM PROVIDER-AWARE
   LINA bisa pakai NVIDIA (otak utama, ala JARVIS) atau Groq. Keduanya
   OpenAI-compatible, jadi dispatch-nya cukup pilih endpoint + auth.
   ===================================================================== */

export interface AskOptions {
    model?: string;
    effort?: Effort;
    /** Kalau false, jawaban bebas (dipakai sub-agent yang gak butuh JSON). */
    jsonMode?: boolean;
    /** Buat tulisan panjang: naikin batas bawaan effort dan batas waktunya. */
    maxTokens?: number;
    timeoutMs?: number;
    /** Menimpa suhu bawaan effort (obrolan santai butuh lebih variatif). */
    temperature?: number;
}

/** Groq SDK di-init lazy — cuma kalau key-nya ada, biar backend tetap jalan tanpa Groq. */
let groqClient: Groq | null = null;
function getGroq(): Groq {
    if (!GROQ_API_KEY) {
        throw new Error("GROQ_API_KEY belum diatur, tapi model yang dipilih provider Groq.");
    }
    if (!groqClient) groqClient = new Groq({ apiKey: GROQ_API_KEY });
    return groqClient;
}

/** Model "openai/gpt-oss-*" dukung parameter reasoning_effort di Groq. */
function isGptOss(model: string): boolean {
    return model.startsWith("openai/gpt-oss");
}

const RATE_LIMIT_MAX_WAIT_MS = 15_000;

/**
 * Server NVIDIA kadang macet (antre): biasanya jawab 2-3 detik, sesekali gantung sampai timeout.
 * Daripada nunggu 45 detik lalu error, batasi percobaan pertama segini, lalu langsung minta ke
 * model cadangan. Cuma buat panggilan yang gak nentuin timeout sendiri dan gak bawa gambar.
 */
const COBA_PERTAMA_MS = Number(process.env.LLM_COBA_PERTAMA_MS) || 20_000;
const MODEL_CADANGAN = process.env.LLM_MODEL_CADANGAN || "nvidia/nemotron-3.5-lightning-30b-a3b";

class Kelamaan extends Error {}
/** 5xx / koneksi putus dari NVIDIA: gangguan di server mereka, biasanya lewat dalam hitungan detik. */
class GangguanServer extends Error {}
const RATE_LIMIT_MAX_RETRIES = 1;

function tidur(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const timer = setTimeout(resolve, ms);
        signal.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(signal.reason);
        }, { once: true });
    });
}

interface CompletionParams {
    model: string;
    messages: ChatMessage[];
    temperature: number;
    maxTokens: number;
    jsonMode: boolean;
    reasoningEffort?: Effort;
    timeoutMs?: number;
}

/* ------------------------------ NVIDIA ------------------------------ */

async function nvidiaComplete(params: CompletionParams, signal: AbortSignal): Promise<string> {
    if (!NVIDIA_API_KEY) {
        throw new Error("NVIDIA_API_KEY belum diatur, tapi model yang dipilih provider NVIDIA.");
    }

    const body: Record<string, unknown> = {
        model: params.model,
        messages: params.messages,
        temperature: params.temperature,
        max_tokens: params.maxTokens,
        // Model Nemotron/Qwen di NVIDIA itu reasoning model: kalau "thinking" nyala,
        // token kebakar buat mikir dan `content` final bisa kosong. LINA butuh jawaban
        // JSON langsung & responsif (ala JARVIS), jadi thinking dimatiin. Model non-reasoning
        // mengabaikan param ini dengan aman.
        chat_template_kwargs: { thinking: false }
    };

    // Sebagian model NVIDIA NIM MENERIMA response_format json_object, sebagian NOLAK
    // dengan 400. System prompt LINA sudah memaksa output JSON + parser kita toleran
    // (bisa ngelupas code-fence/teks tambahan), jadi param ini cuma dikirim buat model yang
    // ditandai jsonMode di config/models.ts. Paksa nyala buat model lain: NVIDIA_JSON_MODE=1.
    if (params.jsonMode && (findModel(params.model)?.jsonMode || process.env.NVIDIA_JSON_MODE === "1")) {
        body.response_format = { type: "json_object" };
    }

    try {
        const { data } = await axios.post(
            `${NVIDIA_BASE_URL}/chat/completions`,
            body,
            {
                headers: {
                    Authorization: `Bearer ${NVIDIA_API_KEY}`,
                    "Content-Type": "application/json",
                    Accept: "application/json"
                },
                signal,
                timeout: params.timeoutMs ?? GROQ_TIMEOUT_MS
            }
        );

        return data?.choices?.[0]?.message?.content ?? (params.jsonMode ? "{}" : "");
    } catch (error) {
        throw normalizeAxiosError(error, params.model, params.timeoutMs);
    }
}

/** Error status 429 dari NVIDIA → ditandai biar retry logic di askLLM kenal. */
class RateLimited extends Error {
    retryAfterMs: number;
    constructor(retryAfterMs: number) {
        super("rate limited");
        this.retryAfterMs = retryAfterMs;
    }
}

function normalizeAxiosError(error: unknown, model: string, timeoutMs = GROQ_TIMEOUT_MS): Error {
    if (axios.isAxiosError(error)) {
        const ax = error as AxiosError;

        if (ax.code === "ERR_CANCELED") return ax;

        if (ax.code === "ECONNABORTED" || ax.message?.includes("timeout")) {
            return new Kelamaan(
                `Model "${model}" kelamaan mikir (>${timeoutMs / 1000}s). Coba lagi atau pilih model yang lebih cepat.`
            );
        }

        const status = ax.response?.status;

        if (status === 429) {
            const retryAfter = Number(ax.response?.headers?.["retry-after"]);
            const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
                ? Math.min(retryAfter * 1000, RATE_LIMIT_MAX_WAIT_MS)
                : 2_000;
            return new RateLimited(waitMs);
        }

        if (status === 401 || status === 403) {
            return new Error(`NVIDIA nolak autentikasi (${status}). Cek NVIDIA_API_KEY di backend/.env.`);
        }

        const detail = (ax.response?.data as { detail?: string; error?: { message?: string } })?.detail
            || (ax.response?.data as { error?: { message?: string } })?.error?.message
            || ax.message;

        const pesan = `NVIDIA error${status ? ` ${status}` : ""}: ${detail}`;
        return !status || status >= 500 ? new GangguanServer(pesan) : new Error(pesan);
    }

    return error instanceof Error ? error : new Error(String(error));
}

/* ------------------------------ Groq ------------------------------ */

async function groqComplete(params: CompletionParams, signal: AbortSignal): Promise<string> {
    const timeoutSignal = AbortSignal.timeout(params.timeoutMs ?? GROQ_TIMEOUT_MS);
    const combinedSignal = AbortSignal.any([signal, timeoutSignal]);

    try {
        const completion = await getGroq().chat.completions.create(
            {
                messages: params.messages,
                model: params.model,
                temperature: params.temperature,
                max_tokens: params.maxTokens,
                ...(isGptOss(params.model) && params.reasoningEffort
                    ? { reasoning_effort: params.reasoningEffort }
                    : {}),
                ...(params.jsonMode
                    ? { response_format: { type: "json_object" as const } }
                    : {})
            },
            { signal: combinedSignal, maxRetries: 1 }
        );

        return completion.choices[0]?.message?.content || (params.jsonMode ? "{}" : "");
    } catch (error) {
        if (signal.aborted) throw error;

        if (timeoutSignal.aborted) {
            throw new Kelamaan(
                `Model "${params.model}" kelamaan mikir (>${(params.timeoutMs ?? GROQ_TIMEOUT_MS) / 1000}s). Coba lagi atau pilih model yang lebih cepat.`
            );
        }

        if (error instanceof Groq.RateLimitError) {
            const raw = (error as { headers?: Headers }).headers?.get?.("retry-after");
            const detik = raw ? parseFloat(raw) : NaN;
            const waitMs = Number.isFinite(detik) && detik > 0
                ? Math.min(detik * 1000, RATE_LIMIT_MAX_WAIT_MS)
                : 2_000;
            throw new RateLimited(waitMs);
        }

        throw error;
    }
}

/* ------------------------------ Dispatch ------------------------------ */

function complete(provider: Provider, params: CompletionParams, signal: AbortSignal): Promise<string> {
    switch (provider) {
        case "nvidia": return nvidiaComplete(params, signal);
        case "groq": return groqComplete(params, signal);
        default:
            // "ollama" belum diimplementasi sebagai otak chat — fallback ke yang ada.
            return NVIDIA_API_KEY ? nvidiaComplete(params, signal) : groqComplete(params, signal);
    }
}

/**
 * Panggilan utama buat chat LINA. Memilih provider otomatis dari id model.
 */
export async function askLLM(
    messages: ChatMessage[],
    signal: AbortSignal,
    options: AskOptions = {}
): Promise<string> {
    const model = options.model || DEFAULT_MODEL;
    const effort = options.effort ?? "medium";
    const jsonMode = options.jsonMode !== false;
    const provider = providerOf(model);
    const preset = EFFORT_PRESET[effort];

    const params: CompletionParams = {
        model,
        messages,
        temperature: options.temperature ?? preset?.temperature ?? GROQ_TEMPERATURE,
        maxTokens: options.maxTokens ?? preset?.maxTokens ?? 1024,
        jsonMode,
        reasoningEffort: effort,
        timeoutMs: options.timeoutMs
    };

    const adaGambar = messages.some(m => typeof m.content !== "string");
    // Jawaban panjang (effort high/tulisan) memang bisa lama, jadi itu tetap nunggu penuh.
    const bolehCadangan = options.timeoutMs === undefined && !adaGambar && provider === "nvidia" && params.maxTokens <= 2048;
    if (bolehCadangan) params.timeoutMs = COBA_PERTAMA_MS;

    let gangguan = 0;
    for (let attempt = 0; ; attempt++) {
        try {
            return await complete(provider, params, signal);
        } catch (error) {
            // Server NVIDIA lagi gangguan (mis. 503 "content safety screening is temporarily
            // unavailable"): tunggu sebentar, coba lagi, lalu pindah ke model cadangan.
            if (error instanceof GangguanServer && !signal.aborted && gangguan < 2) {
                gangguan++;
                console.warn(`⚠️ ${error.message} — coba lagi (${gangguan}/2)`);
                await tidur(1_500 * gangguan, signal);
                if (gangguan === 2 && model !== MODEL_CADANGAN && provider === "nvidia") {
                    return await complete("nvidia", { ...params, model: MODEL_CADANGAN }, signal);
                }
                continue;
            }

            if (error instanceof Kelamaan && bolehCadangan && !signal.aborted) {
                const cadangan = model === MODEL_CADANGAN ? model : MODEL_CADANGAN;
                console.warn(`⏱️ ${model} gak jawab dalam ${COBA_PERTAMA_MS / 1000}s, coba lagi pakai ${cadangan}`);
                return await complete(providerOf(cadangan), { ...params, model: cadangan, timeoutMs: COBA_PERTAMA_MS }, signal);
            }

            const kenaLimit = error instanceof RateLimited;

            if (!kenaLimit || attempt >= RATE_LIMIT_MAX_RETRIES || signal.aborted) {
                if (kenaLimit) {
                    throw new Error(
                        `Model "${model}" lagi kena rate limit. Coba lagi sebentar atau pilih model lain.`
                    );
                }
                throw error;
            }

            await tidur((error as RateLimited).retryAfterMs, signal);
        }
    }
}

/**
 * Panggilan satu-shot tanpa abort signal (mis. translator). Jawaban bebas (non-JSON) by default.
 */
export async function chatComplete(opts: {
    model?: string;
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
}): Promise<string> {
    const model = opts.model || DEFAULT_MODEL;
    const provider = providerOf(model);

    const params: CompletionParams = {
        model,
        messages: opts.messages,
        temperature: opts.temperature ?? 0,
        maxTokens: opts.maxTokens ?? 1024,
        jsonMode: opts.jsonMode === true
    };

    // Timeout keras lewat AbortSignal.timeout, tapi gak ada caller-abort di sini.
    const signal = AbortSignal.timeout(GROQ_TIMEOUT_MS);
    return complete(provider, params, signal);
}
