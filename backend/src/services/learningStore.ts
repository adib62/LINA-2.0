import * as fs from "fs";
import * as path from "path";
import { JsonStore } from "./store";
import { loadThreads } from "./threads";
import { bacaJson, tulisJson } from "../utils/simpanJson";

export interface SlangEntry {
    id: string;
    kata: string;
    arti: string;
    contoh: string;
    /** false = LINA belum yakin artinya; dicek ke kamus, atau ditanyain ke pengguna. */
    yakin: boolean;
    sumber: string;
    /** Udah pernah dicari di kamus online, biar gak dicari terus-terusan. */
    dicek: boolean;
    /** Udah pernah ditanyain ke pengguna, biar gak nanya terus. */
    ditanya?: boolean;
    at: number;
}

export interface KnowledgeEntry {
    id: string;
    topik: string;
    ringkasan: string;
    sumber: string[];
    at: number;
}

/** Inti obrolan, satu per sekali belajar. */
export interface SummaryEntry {
    id: string;
    teks: string;
    at: number;
}

export interface Turn {
    id: string;
    user: string;
    lina: string;
    threadId: string | null;
    /** Asisten yang lagi aktif waktu itu: bahan buku harian masing-masing. */
    persona?: "lina" | "kaito";
}

interface LearningState {
    /** Obrolan yang belum dipelajari. */
    pending: Turn[];
    /** Topik yang mau dicari di internet. */
    antrean: string[];
    /** Topik yang udah pernah dicari (lowercase). */
    selesai: string[];
    hari: string;
    panggilan: number;
    riset: number;
    lastRisetAt: number;
    /** Berapa kali batch paling depan gagal dipelajari. */
    gagal: number;
}

export const slangStore = new JsonStore<SlangEntry>("slang.json");
export const knowledgeStore = new JsonStore<KnowledgeEntry>("knowledge.json");
export const summaryStore = new JsonStore<SummaryEntry>("summaries.json");

const MAX_PENDING = 200;
const statePath = path.join(process.cwd(), "src", "data", "learning-state.json");

let nomor = 0;
export function buatTurn(user: string, lina: string, threadId: string | null, persona?: "lina" | "kaito"): Turn {
    return {
        id: `${Date.now()}_${nomor++}`,
        user: user.slice(0, 1500),
        lina: lina.slice(0, 500),
        threadId,
        persona
    };
}

/** Pertama kali jalan: riwayat chat yang udah ada ikut dipelajari. */
function pendingAwal(): Turn[] {
    const hasil: Turn[] = [];
    for (const t of loadThreads()) {
        t.messages.forEach((m, i) => {
            if (m.role !== "user") return;
            const balasan = t.messages[i + 1];
            hasil.push(buatTurn(m.content, balasan?.role === "assistant" ? balasan.content : "", t.id));
        });
    }
    return hasil.slice(-MAX_PENDING);
}

let cache: LearningState | null = null;

function hariIni(): string {
    return new Date().toLocaleDateString("sv-SE");
}

export function getState(): LearningState {
    if (!cache) {
        const kosong: LearningState = {
            pending: [], antrean: [], selesai: [],
            hari: hariIni(), panggilan: 0, riset: 0, lastRisetAt: 0, gagal: 0
        };
        cache = fs.existsSync(statePath)
            ? { ...kosong, ...bacaJson<Partial<LearningState>>(statePath, {}) }
            : { ...kosong, pending: pendingAwal() };
    }

    const state = cache!;
    if (state.hari !== hariIni()) {
        state.hari = hariIni();
        state.panggilan = 0;
        state.riset = 0;
    }
    return state;
}

export function saveState(): void {
    const state = getState();
    state.pending = state.pending.slice(-MAX_PENDING);
    state.antrean = state.antrean.slice(-50);
    state.selesai = state.selesai.slice(-500);
    tulisJson(statePath, state);
}
