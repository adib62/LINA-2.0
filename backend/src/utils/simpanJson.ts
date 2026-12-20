import * as fs from "fs";
import * as path from "path";
import { logError } from "./logger";

/** Tulis ke file sementara dulu lalu ditukar, jadi laptop mati di tengah jalan gak bikin data rusak. */
export function tulisJson(filePath: string, data: unknown): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const sementara = `${filePath}.tmp`;
    fs.writeFileSync(sementara, JSON.stringify(data, null, 4), { mode: 0o600 });
    fs.renameSync(sementara, filePath);
}

/** File yang rusak disisihkan jadi `.rusak-<waktu>`, gak ditimpa, biar isinya masih bisa diselamatkan. */
export function bacaJson<T>(filePath: string, bawaan: T): T {
    if (!fs.existsSync(filePath)) return bawaan;
    try {
        const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        if (data === null || Array.isArray(data) !== Array.isArray(bawaan)) throw new Error("Bentuk datanya tidak sesuai.");
        return data;
    } catch (error) {
        const cadangan = `${filePath}.rusak-${Date.now()}`;
        fs.renameSync(filePath, cadangan);
        logError(`⚠️ ${path.basename(filePath)} rusak, disisihkan ke ${path.basename(cadangan)}.`, error);
        return bawaan;
    }
}
