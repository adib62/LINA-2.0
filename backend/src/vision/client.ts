import { VISION_SERVICE_URL } from "../config/env";

/**
 * Semua panggilan ke vision-service lewat sini. Header X-LINA wajib di sisi sana: website lain
 * gak bisa nambahin header sendiri, jadi gak bisa ikut nyalain kamera atau ngirim file.
 */
export async function panggilVision<T>(jalur: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${VISION_SERVICE_URL}${jalur}`, {
        method: "POST",
        ...init,
        headers: { "X-LINA": "1" },
        signal: AbortSignal.timeout(180_000)
    });
    if (!response.ok) throw new Error(`Vision Service Error: ${response.status}`);
    return await response.json() as T;
}
