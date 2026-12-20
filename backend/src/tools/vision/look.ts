import { Tool } from "../tool";
import { analyzeDesktop } from "../../vision/desktop";
import { analyzeWebcam } from "../../vision/webcam";

const AKSI = ["layar", "webcam"] as const;

interface VisionRaw {
    success?: boolean;
    description?: string | null;
    ocr?: unknown;
}

/** Ubah hasil OCR (array objek atau string) jadi satu baris teks ringkas. */
function ocrToText(ocr: unknown): string {
    if (typeof ocr === "string") return ocr.trim();

    if (Array.isArray(ocr)) {
        return ocr
            .map((o: unknown) => {
                if (typeof o === "string") return o;
                if (o && typeof o === "object" && "text" in o) {
                    return String((o as { text?: unknown }).text ?? "");
                }
                return "";
            })
            .filter(Boolean)
            .join(", ");
    }

    return "";
}

function susunHasil(raw: VisionRaw, sumberLabel: string) {
    const deskripsi = (raw.description ?? "").toString().trim();
    const ocrText = ocrToText(raw.ocr);

    if (!deskripsi && !ocrText) {
        return {
            success: false,
            message:
                `Aku belum bisa lihat ${sumberLabel}. ` +
                (sumberLabel === "webcam"
                    ? "Pastikan webcam-nya kecolok, gak lagi dipakai aplikasi lain, dan vision-service jalan."
                    : "Pastikan vision-service jalan.")
        };
    }

    const bagian = [
        deskripsi ? `Yang aku lihat: ${deskripsi}` : null,
        ocrText ? `Teks yang terbaca: ${ocrText}` : null
    ].filter(Boolean);

    return {
        success: true,
        message: `Hasil pengamatan ${sumberLabel}:\n${bagian.join("\n")}`,
        data: { sumber: sumberLabel, description: deskripsi, ocr: ocrText }
    };
}

export const VisionLook: Tool = {

    name: "vision.look",

    description:
        "LINA MELIHAT langsung lewat kamera/layar lalu mendeskripsikan isinya. " +
        "Pakai tool ini kalau pengguna minta LINA melihat sesuatu secara real-time, misalnya: " +
        "'lihat layarku dong', 'apa yang ada di monitor sekarang', 'coba lihat lewat webcam', " +
        "'baca tulisan di layar ini'. " +
        "Pilih sumber lewat parameter \"aksi\": 'layar' untuk menangkap & membaca monitor, " +
        "'webcam' untuk melihat lewat kamera. Kamera selalu mati dan cuma dinyalakan sebentar saat " +
        "pengguna memintanya, misalnya 'coba liat ini'; jangan pilih 'webcam' tanpa diminta. " +
        "JANGAN pakai untuk menganalisa file/foto yang di-upload.",

    parameters: {
        aksi: `string — salah satu dari: ${AKSI.join(" | ")} ('layar' = monitor, 'webcam' = kamera)`
    },

    async execute(args) {
        const aksi = String(args.aksi ?? "").trim().toLowerCase();

        try {
            if (aksi === "layar" || aksi === "monitor" || aksi === "screen" || aksi === "desktop") {
                const raw = (await analyzeDesktop()) as unknown as VisionRaw;
                return susunHasil(raw, "layar");
            }

            if (aksi === "webcam" || aksi === "kamera" || aksi === "camera") {
                const raw = (await analyzeWebcam()) as VisionRaw;
                return susunHasil(raw, "webcam");
            }

            return {
                success: false,
                message: `Aksi "${aksi}" gak dikenali. Pilih: ${AKSI.join(", ")}.`
            };
        } catch (error) {
            return {
                success: false,
                message:
                    "Vision service gak merespons. Pastikan vision-service jalan di :8000 " +
                    "(jalanin lewat ./start.sh tanpa --no-vision). " +
                    (error instanceof Error ? error.message : "")
            };
        }
    }
};
