import type { Emosi } from "../emosi";
import type { VoiceProfile } from "./types";
/** KAITO: maskulin, santai, mantap, dengan prosodi lebih rendah dan tenang. */
export const KAITO_VOICE_PROFILE: VoiceProfile = {
    styles: {
        normal: ["ノーマル", "ふつう"],
        senang: ["喜び", "たのしい", "わーい", "うきうき", "明るい"],
        semangat: ["熱血", "元気", "つよつよ", "覚醒"],
        sedih: ["悲しみ", "かなしみ", "かなしい", "哀しみ", "なみだめ", "泣き"],
        marah: ["怒り", "おこ", "不機嫌", "ツンギレ", "ツンツン"],
        takut: ["びくびく", "こわがり", "恐怖", "おどおど"],
        lembut: ["しっとり", "おちつき"],
        ngambek: [],
        cemburu: [],
        manja: []
    },
    fallback: {
        normal:   { tempo: 1.00, nada: 0.000, intonasi: 1.00, volume: 1.00 },
        senang:   { tempo: 1.04, nada: 0.015, intonasi: 1.30, volume: 1.04 },
        semangat: { tempo: 1.10, nada: 0.010, intonasi: 1.48, volume: 1.10 },
        sedih:    { tempo: 0.89, nada: -0.025, intonasi: 0.70, volume: 0.90 },
        marah:    { tempo: 1.08, nada: -0.035, intonasi: 1.55, volume: 1.12 },
        takut:    { tempo: 1.05, nada: 0.025, intonasi: 0.75, volume: 0.90 },
        lembut:   { tempo: 0.93, nada: -0.008, intonasi: 0.78, volume: 0.90 },
        ngambek:  { tempo: 0.96, nada: -0.018, intonasi: 1.08, volume: 0.96 },
        cemburu:  { tempo: 1.01, nada: -0.020, intonasi: 1.12, volume: 0.98 },
        manja:    { tempo: 0.99, nada: 0.008, intonasi: 1.08, volume: 0.98 }
    }
};
const _emosi: readonly Emosi[] = ["normal", "senang", "semangat", "sedih", "marah", "takut", "lembut", "ngambek", "cemburu", "manja"];
void _emosi;
