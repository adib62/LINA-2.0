import type { Emosi } from "../emosi";
export interface VoiceTuning { tempo: number; nada: number; intonasi: number; volume: number; }
export interface VoiceProfile {
    styles: Record<Emosi, readonly string[]>;
    fallback: Record<Emosi, VoiceTuning>;
}
export interface VoiceStyle { id: number; nama: string; }
export interface VoiceStyleSelection { id: number; tuning: VoiceTuning | null; styleName: string | null; }
