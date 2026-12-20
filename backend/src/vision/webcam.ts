import { panggilVision } from "./client";

export async function analyzeWebcam() {

    return panggilVision("/vision/webcam");
}

/**
 * Kamera cuma boleh nyala kalau pengguna yang minta: "coba liat ini", atau nyebut
 * kameranya langsung ("liat lewat kamera"). File, link, dan layar bukan urusan kamera.
 */
export function mintaKamera(pesan: string): boolean {
    if (/\[FILE TERLAMPIR\]|https?:\/\//i.test(pesan)) return false;
    if (/\b(jangan|gak usah|ga usah|nggak usah|matiin|matikan)\b/i.test(pesan)) return false;

    const lihat = "(?:liat|lihat|liatin|lihatin)";
    if (new RegExp(`\\b${lihat}\\b.*\\b(?:kamera|webcam|camera)\\b`, "i").test(pesan)) return true;
    if (/\b(layar|monitor|screen|desktop)\b/i.test(pesan)) return false;

    return new RegExp(`(?:\\bcoba\\s+(?:(?:lu|lo|kamu|deh|dong)\\s+)?|^\\s*(?:(?:lina|kaito)[\\s,]+)?)${lihat}\\s+(?:ini|nih)\\b`, "i").test(pesan);
}
