import path from "path";
import { ChatMessage } from "./history";
import { bacaJson, tulisJson } from "../utils/simpanJson";

const conversationFilePath = path.join(process.cwd(), "src", "data", "conversation.json");

export function loadConversation(): ChatMessage[] {
    return bacaJson<ChatMessage[]>(conversationFilePath, []);
}

export function saveConversation(history: ChatMessage[]) {
    tulisJson(conversationFilePath, history);
}
