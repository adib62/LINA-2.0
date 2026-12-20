import * as path from "path";
import { bacaJson, tulisJson } from "../utils/simpanJson";

/**
 * Penyimpanan JSON sederhana berbasis file.
 * Dipakai reminder dan calendar supaya tidak menduplikasi kode baca/tulis.
 */
export class JsonStore<T extends { id: string }> {

    private cache: T[] | null = null;
    private readonly filePath: string;

    constructor(fileName: string) {
        this.filePath = path.join(process.cwd(), "src", "data", fileName);
    }

    private persist(): void {
        tulisJson(this.filePath, this.cache ?? []);
    }

    all(): T[] {
        this.cache ??= bacaJson<T[]>(this.filePath, []);
        return this.cache;
    }

    find(id: string): T | undefined {
        return this.all().find(x => x.id === id);
    }

    add(item: T): T {
        this.all().push(item);
        this.persist();
        return item;
    }

    update(id: string, patch: Partial<T>): T | undefined {
        const item = this.find(id);
        if (!item) return undefined;

        Object.assign(item, patch);
        this.persist();
        return item;
    }

    remove(id: string): boolean {
        const list = this.all();
        const i = list.findIndex(x => x.id === id);

        if (i === -1) return false;

        list.splice(i, 1);
        this.persist();
        return true;
    }

    /** Dipanggil setelah mengubah objek hasil `all()` secara langsung. */
    save(): void {
        this.persist();
    }
}

export function makeId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}
