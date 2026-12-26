import type { Emosi } from "../emosi";
import type { PersonaId } from "../persona";
import { KAITO_VOICE_PROFILE } from "./kaito";
import { LINA_VOICE_PROFILE } from "./lina";
import type { VoiceProfile, VoiceStyle, VoiceStyleSelection } from "./types";
export type { VoiceProfile, VoiceStyle, VoiceStyleSelection, VoiceTuning } from "./types";
export function getVoiceProfile(persona: PersonaId): VoiceProfile {
    return persona === "kaito" ? KAITO_VOICE_PROFILE : LINA_VOICE_PROFILE;
}
/** Pakai native style jika cocok; selebihnya fallback AudioQuery persona. */
export function resolveVoiceStyle(
    availableStyles: readonly VoiceStyle[],
    emosi: Emosi,
    requestedSpeakerId: number,
    persona: PersonaId
): VoiceStyleSelection {
    const profile = getVoiceProfile(persona);
    const findStyle = (emotion: Emosi): VoiceStyle | undefined =>
        profile.styles[emotion]
            .map(name => availableStyles.find(style => style.nama === name))
            .find((style): style is VoiceStyle => style !== undefined);
    if (emosi === "normal") return { id: requestedSpeakerId, tuning: null, styleName: null };
    const tuning = profile.fallback[emosi];
    const nativeStyle = findStyle(emosi);
    // Hybrid: native style membentuk karakter suara, AudioQuery memberi prosodi emosional.
    if (nativeStyle) return { id: nativeStyle.id, tuning, styleName: nativeStyle.nama };
    const neutralStyle = findStyle("normal")
        ?? availableStyles.find(style => style.id === requestedSpeakerId)
        ?? availableStyles[0];
    return { id: neutralStyle?.id ?? requestedSpeakerId, tuning: profile.fallback[emosi], styleName: null };
}
