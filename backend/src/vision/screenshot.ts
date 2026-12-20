import { panggilVision } from "./client";

export interface ScreenshotResult {
    success: boolean;
    type: string;
    ocr: unknown;
    description: string | null;
}

/**
 * Ambil tangkapan layar desktop lewat vision-service (MSS + EasyOCR).
 * Dipakai tombol "Take a screenshot" di chat mode.
 */
export async function captureScreenshot(): Promise<ScreenshotResult> {
    return panggilVision("/vision/desktop");
}
