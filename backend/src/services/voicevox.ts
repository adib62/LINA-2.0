import { namaKatakana } from "./persona";
import { VOICEVOX_API_URL } from "../config/env";
import { Emosi, pilihGaya } from "./emosi";

/**
 * Potong teks Jepang per kalimat, biar kalimat pertama bisa langsung dibacain. Potongan yang terlalu
 * pendek digabung ke sebelahnya, karena tiap potongan ada jeda kecil.
 */
export function pecahKalimat(teks: string): string[] {
    const kalimat = teks.match(/[^。！？!?\n]+[。！？!?\n]*/g)?.map(k => k.trim()).filter(Boolean) ?? [];
    const hasil: string[] = [];
    for (const k of kalimat) {
        const akhir = hasil.length - 1;
        if (akhir >= 0 && (hasil[akhir].length < 8 || (akhir > 0 && k.length < 8))) hasil[akhir] += k;
        else hasil.push(k);
    }
    return hasil;
}

export async function generateVoice(
    text: string,
    speakerId: number,
    signal: AbortSignal,
    emosi: Emosi = "normal"
): Promise<string> {
    text = namaKatakana(text);

    // Daftar suara gagal diambil → tetap bersuara pakai gaya aslinya.
    const karakter = (await listVoices().catch(() => [])).find(v => v.gaya.some(g => g.id === speakerId));
    const gaya = karakter ? pilihGaya(karakter.gaya, emosi) : { id: speakerId, tiruan: null };
    speakerId = gaya.id;

    console.log("=============== TEKS KE VOICEVOX ===============");
    console.log("TEKS JEPANG :", text);
    console.log(`EMOSI : ${emosi} (gaya ${speakerId}${gaya.tiruan ? ", ditiru lewat nada" : ""})`);
    console.log("==============================")

    const params = new URLSearchParams({
        text,
        speaker: speakerId.toString()
    });

    const queryResponse = await fetch(
        `${VOICEVOX_API_URL}/audio_query?${params.toString()}`,
        {
            method: "POST",
            signal
        }
    );

    if(!queryResponse.ok) {
            throw new Error("Audio Query gagal")
        }

    console.log("audio query selesai");

    const queryJson = await queryResponse.json();

    if (gaya.tiruan) {
        queryJson.speedScale *= gaya.tiruan.tempo;
        queryJson.pitchScale += gaya.tiruan.nada;
        queryJson.intonationScale *= gaya.tiruan.intonasi;
        queryJson.volumeScale *= gaya.tiruan.volume;
    }

    console.log("query json OK!");
    console.log("request synthesis");

    const synthResponse = await fetch(
        `${VOICEVOX_API_URL}/synthesis?speaker=${speakerId}`, {
            method: "POST",
            headers: {
                "Content-type": "application/json"
            },
            body: JSON.stringify(queryJson),
            signal
        }
    );

    if (!synthResponse.ok) {
            throw new Error("synthesis gagal")
        }

    console.log("synthesis selesai");

    const audioBase64 = Buffer.from(
        await synthResponse.arrayBuffer()
    ).toString("base64");

    return audioBase64;
}

export interface Voice {
    nama: string;
    gaya: { id: number; nama: string }[];
}

let voices: Voice[] | null = null;

/** Semua karakter dan gaya bicara yang ada di VOICEVOX. */
export async function listVoices(): Promise<Voice[]> {
    if (voices) return voices;

    const response = await fetch(`${VOICEVOX_API_URL}/speakers`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error("Daftar suara gagal diambil");

    const speakers = await response.json() as { name: string; styles: { id: number; name: string }[] }[];
    voices = speakers.map(s => ({ nama: s.name, gaya: s.styles.map(g => ({ id: g.id, nama: g.name })) }));
    return voices;
}
