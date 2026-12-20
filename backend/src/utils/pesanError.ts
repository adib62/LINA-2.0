/** Error LLM udah ditulis buat pengguna; selain itu detailnya cukup di log. */
export function pesanError(error: unknown): string {
    const pesan = error instanceof Error ? error.message : "";
    return /^(Model "|NVIDIA |NVIDIA_API_KEY|GROQ_API_KEY)/.test(pesan) ? pesan : "Terjadi kesalahan pada server.";
}

export function dibatalkan(error: unknown, signal?: AbortSignal): boolean {
    return signal?.aborted === true || (error as { name?: string })?.name === "AbortError";
}
