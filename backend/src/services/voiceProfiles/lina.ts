import type { Emosi } from "../emosi";
import type { VoiceProfile } from "./types";
/** LINA: hangat, feminin, ringan, dan natural saat bicara santai. */
export const LINA_VOICE_PROFILE: VoiceProfile = {
    styles: {
        normal: ["ノーマル", "ふつう"],
        senang: ["あまあま", "喜び", "たのしい", "わーい", "うきうき", "明るい"],
        semangat: ["元気", "熱血", "つよつよ", "覚醒"],
        sedih: ["悲しみ", "かなしみ", "かなしい", "哀しみ", "なみだめ", "泣き"],
        marah: ["ツンツン", "怒り", "おこ", "不機嫌", "ツンギレ"],
        takut: ["びくびく", "こわがり", "恐怖", "おどおど"],
        lembut: ["しっとり", "おちつき"],
        ngambek: ["ツンツン"],
        cemburu: ["ツンツン"],
        manja: ["あまあま"]
    },
    fallback: {
        normal:   { tempo: 1.00, nada: 0.000, intonasi: 1.00, volume: 1.00 },
        senang:   { tempo: 1.04, nada: 0.035, intonasi: 1.35, volume: 1.04 },
        semangat: { tempo: 1.10, nada: 0.045, intonasi: 1.55, volume: 1.10 },
        sedih:    { tempo: 0.90, nada: -0.035, intonasi: 0.70, volume: 0.90 },
        marah:    { tempo: 1.08, nada: -0.035, intonasi: 1.50, volume: 1.10 },
        takut:    { tempo: 1.06, nada: 0.045, intonasi: 0.75, volume: 0.90 },
        lembut:   { tempo: 0.94, nada: -0.015, intonasi: 0.80, volume: 0.92 },
        ngambek:  { tempo: 0.97, nada: -0.018, intonasi: 1.12, volume: 0.96 },
        cemburu:  { tempo: 1.02, nada: -0.025, intonasi: 1.24, volume: 1.00 },
        manja:    { tempo: 0.98, nada: 0.025, intonasi: 1.22, volume: 0.98 }
    }
};
const _emosi: readonly Emosi[] = ["normal", "senang", "semangat", "sedih", "marah", "takut", "lembut", "ngambek", "cemburu", "manja"];
void _emosi;
