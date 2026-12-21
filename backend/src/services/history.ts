export type Role = "user" | "assistant" | "system";
import { MAX_HISTORY } from "../config/constants";
import { loadConversation, saveConversation } from "./conversation";
export interface ChatMessage{
    role: Role;
    content: string;
}

/** Di file, jawaban asisten ditandai siapa yang jawab (LINA atau KAITO). */
type Tersimpan = ChatMessage & { persona?: "lina" | "kaito" };

let historyObrolan: Tersimpan[] = loadConversation();

export function getHistory() {
    return historyObrolan;
}

export function addHistory(role: Role, content: string, persona?: "lina" | "kaito") {
    historyObrolan.push(persona ? { role, content, persona } : { role, content });

    if(historyObrolan.length > MAX_HISTORY) {
        historyObrolan = historyObrolan.slice(-MAX_HISTORY);
    }

    saveConversation(historyObrolan);
}

/** Riwayat buat dikirim ke model, tanpa jawaban asisten satunya (biar LINA dan KAITO gak saling nyontek). */
export function riwayatUntuk(persona: "lina" | "kaito"): ChatMessage[] {
    // Isi jawaban asisten satunya gak dikirim (kalau kelihatan, modelnya nyontek kata per kata),
    // cuma tanda bahwa pesan itu udah dijawab, biar gak dijawab dobel.
    return historyObrolan.map(m => m.role === "assistant" && m.persona && m.persona !== persona
        ? { role: "system" as const, content: `(Pesan di atas tadi dijawab ${m.persona === "kaito" ? "KAITO" : "LINA"}, bukan kamu. Gak perlu dijawab lagi.)` }
        : { role: m.role, content: m.content });
}

export function clearHistory() {
    historyObrolan = [];
    saveConversation(historyObrolan);
}