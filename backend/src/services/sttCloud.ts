import { GROQ_API_KEY } from "../config/env";

/** Sama kayak rapikan_nama di vision-service: "Kak Ito" dan sejenisnya maksudnya KAITO. */
const SALAH_DENGAR = /\b(?:kak?h?|kay?|kai)[\s-]*(?:ito|to|tou?)\b(?=[\s.,!?]|$)/gi;

export function rapikanNama(teks: string): string {
    return teks.replace(SALAH_DENGAR, "KAITO");
}

export const sttCloudSiap = (): boolean => GROQ_API_KEY !== "";

/** PCM 16-bit mono 16 kHz dibungkus jadi file WAV. */
export function jadiWav(pcm: Buffer): Buffer {
    const kepala = Buffer.alloc(44);
    kepala.write("RIFF", 0); kepala.writeUInt32LE(36 + pcm.length, 4); kepala.write("WAVE", 8);
    kepala.write("fmt ", 12); kepala.writeUInt32LE(16, 16); kepala.writeUInt16LE(1, 20); kepala.writeUInt16LE(1, 22);
    kepala.writeUInt32LE(16000, 24); kepala.writeUInt32LE(32000, 28); kepala.writeUInt16LE(2, 32); kepala.writeUInt16LE(16, 34);
    kepala.write("data", 36); kepala.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([kepala, pcm]);
}

/** Whisper besar di server Groq: jauh lebih akurat dari model kecil di laptop, dan tetap cepat. */
export async function transkripCloud(pcm: Buffer): Promise<string> {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(jadiWav(pcm))], { type: "audio/wav" }), "suara.wav");
    form.append("model", "whisper-large-v3-turbo");
    form.append("language", "id");
    form.append("response_format", "json");
    form.append("prompt", "Ngobrol santai sama KAITO dan LINA. Gw Dipe. Lu lagi ngapain? Nggak bisa tidur, kocak.");

    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
        body: form,
        signal: AbortSignal.timeout(15_000)
    });
    if (!res.ok) throw new Error(`Groq STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return rapikanNama(String(((await res.json()) as { text?: string }).text ?? "").trim());
}
