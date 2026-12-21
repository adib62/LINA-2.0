import { getPersona } from "../../services/persona";
import { Tool } from "../tool";
import { updateSettings } from "../../services/settings";

const SOAL = "(?:ganggu\\w*|notif\\w*|(?:ng|meng)?inget\\w*|(?:ng|meng)?ingat\\w*|pengingat\\w*|reminder\\w*|nyeletuk\\w*|berisik|inisiatif)";
const MATIKAN = new RegExp(
    `\\b(?:jangan|jgn|(?:gak|ga|gk|nggak|ngga) usah|stop|setop|berhenti|matiin|matikan)\\b.{0,30}\\b${SOAL}\\b` +
    "|\\b(?:diem|diam|diemin|diamin)\\s+(?:aja\\s+)?dulu\\b", "i");
const NYALAKAN = new RegExp(
    `\\b(?:boleh|nyalain|nyalakan|aktifin|aktifkan|hidupin|hidupkan)\\b.{0,30}\\b${SOAL}\\b` +
    "|\\b(?:ingetin|ingatkan)\\b.*\\blagi\\b", "i");

/** Model suka manggil tool ini tanpa sebab, padahal akibatnya pengingat mati diam-diam. */
export function mintaInisiatif(pesan: string, aktif: boolean): boolean {
    return (aktif ? NYALAKAN : MATIKAN).test(pesan);
}

export const SetInitiative: Tool = {

    name: "system.initiative",

    description:
        "Menyalakan atau mematikan kebiasaan LINA menyampaikan pengingat/jadwal " +
        "sendiri tanpa diminta. Pakai kalau pengguna bilang 'jangan ganggu dulu', " +
        "'diemin dulu ya', 'stop notif', atau sebaliknya 'boleh notif lagi', " +
        "'nyalain lagi pengingatnya'. JANGAN dipakai kalau pengguna cuma curhat, capek, atau bertanya.",

    parameters: {
        aktif: "boolean — true untuk menyalakan, false untuk mematikan"
    },

    async execute(args) {
        const aktif = args.aktif !== false;

        updateSettings({ initiativeEnabled: aktif });

        return {
            success: true,
            message: aktif
                ? `Oke, ${getPersona().aku} bakal ingetin lagi kalau ada jadwal atau reminder.`
                : `Oke, ${getPersona().aku} diem dulu, gak bakal nyeletuk sendiri sampai ${getPersona().kamu} bilang lagi.`,
            data: { initiativeEnabled: aktif }
        };
    }
};
