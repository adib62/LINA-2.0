import { getPersona, kurangiBro } from "./persona";
import { askGroq, AskOptions } from "./groq";
import { ChatMessage } from "./history";
import { dispatchTool } from "../tools/dispatcher";
import { coerceResponse, parseGroqResponse } from "../utils/json";
import { kotaDisebut } from "./cuaca";
import { listMemories } from "./memory";
import { tavilyAktif } from "./tavily";
import { kotaDariQuery, TANYA_KOTA } from "../tools/web/search";
import { ToolCall } from "../tools/toolCall";
import { ToolResult } from "../tools/tool";
import { alasanTolak, kabarTugasKelar } from "./penjagaTool";
import { listTugas, namaTugas, nyinggungTugas } from "./tugas";
import { mintaKamera } from "../vision/webcam";
import { kameraAktif, keluarKamera, matikanKamera, nyalakanKamera } from "../vision/kamera";
import { lanjutSesudahChrome, tanganiPilot } from "../pilot/pilot";
import { jawabProfil, mintaChrome } from "./profilChrome";
import { getSettings } from "./settings";
import { buildReactionInstruction } from "./reactionGuard";
import { adaLampiran, pesanMurni } from "./riwayat";

export interface ChatOutcome {
    /** Raw JSON string dari LLM (jawaban final). */
    raw: string;
    /** Respons yang boleh dipakai buat nyimpen ingatan (lihat chatWithTools). */
    memoryRaw: string;
    toolCall?: ToolCall;
    toolResult?: ToolResult;
}

/**
 * Riwayat disimpan sebagai teks biasa, tapi LINA wajib jawab JSON. Kalau dikirim
 * apa adanya, model niru riwayatnya: balas teks biasa, gak pernah manggil tool,
 * gak pernah nyimpen ingatan. Jadi balasan lama dibungkus ke bentuk JSON lagi.
 */
function samakanFormat(m: ChatMessage): ChatMessage {
    if (m.role !== "assistant") return m;

    try {
        if (typeof JSON.parse(m.content)?.indo === "string") return m;
    } catch {
        /* teks biasa, dibungkus di bawah */
    }

    return { role: "assistant", content: jawabanJson(m.content) };
}

function jawabanJson(indo: string): string {
    return JSON.stringify({ indo, jepang: "", action: "none", old_memory: "", ingatan_baru: "", topik: "" });
}

/**
 * Ditaruh paling akhir, karena di obrolan panjang model suka lupa aturan tool di
 * awal prompt: bilang "tunggu, lagi nyari" tanpa manggil apa pun, atau ngarang.
 */
const INFO_TERKINI = tavilyAktif()
    ? "pakai web.search dengan jenis \"berita\" atau \"harga\", jangan jawab dari ingatan sendiri. "
    : "kamu belum punya sumbernya, jadi katakan terus terang dan jangan sebut angka apa pun. ";

/** Obrolan biasa: cukup ingetin formatnya, biar modelnya gak kepikiran nawarin tool terus. */
const PENGINGAT_NGOBROL: ChatMessage = {
    role: "system",
    content:
        "Sebelum menjawab pesan terakhir: balas satu objek JSON dan isi \"emosi\" sesuai suasananya. Ini obrolan " +
        "biasa: tanggapi isinya seperti teman (lihat CARA NGOBROL), jangan menawarkan tool, jangan tutup dengan " +
        "\"ada yang bisa aku bantu\", jangan bilang sudah melakukan sesuatu, dan jangan meniru jawabanmu sebelumnya. " +
        "\"Bos\" atau \"Dipe\" paling sekali tiap beberapa jawaban."
};

/** Pesan yang kedengeran kayak nyuruh atau nanya fakta: baru di sini aturan tool diingetin. */
const MINTA_SESUATU = new RegExp(
    "\\b(buka|bukain|bukakan|tutup|tutupin|cari|cariin|carikan|googling|ing[ae]tin|ingatkan|pengingat|reminder|" +
    "ada tugas|tugas (?:apa|gw|gue|aku|ku)|tugasku|deadline\\w*|tenggat|dikumpul\\w*|kelar|selesai|" +
    "jadwal|agenda|putar|puterin|putarin|setel|stel|bikin|bikinin|buat|buatin|buatkan|liat|lihat|cek|kirim|catat|" +
    "hapus|batalin|batalkan|ganti|pindah|mode|matiin|matikan|nyalain|nyalakan|aktifin|aktifkan|nonaktifin|stop|berhenti|jeda|pause|skip|next|lanjutin|ganggu|sembunyiin|tampilin|youtube|google|wikipedia|cuaca|hujan|harga|berita|kurs|skor|" +
    "siapa|kapan|dimana|di mana|berapa|kenapa|mengapa|jelasin|jelaskan|artinya|apa itu|gimana cara|bagaimana)\\b",
    "i"
);

const PENGINGAT_TOOL: ChatMessage = {
    role: "system",
    content:
        "Sebelum menjawab pesan terakhir: balas satu objek JSON, dan selalu isi \"emosi\" sesuai suasananya. Kalau butuh tool, WAJIB sertakan " +
        "\"toolCall\" di JSON yang sama; tanpa itu tidak ada yang dijalankan, jadi JANGAN bilang sedang " +
        "mencari atau menyuruh menunggu. Pertanyaan fakta/pengetahuan (tokoh, penemu, tempat, sejarah, " +
        "sains) atau permintaan cek Wikipedia: pakai web.search jenis \"umum\". Cuaca atau hujan: pakai web.search jenis \"cuaca\" dan " +
        "isi \"kota\"; kalau kota tidak disebut, pakai kota tempat tinggal pengguna kalau kamu tahu, kalau tidak " +
        "tanyakan kotanya. Berita, harga, dan skor terkini: " +
        INFO_TERKINI
};

/** Pengingat + cara manggil asisten yang lagi aktif (KAITO gw/lu, LINA aku/kamu). */
const denganSapaan = (p: ChatMessage): ChatMessage => ({ role: p.role, content: `${p.content} ${getPersona().sapaan}` });

/** Permintaan yang jelas butuh tool. Kalau model gak manggil, diminta ulang sekali. */
const JELAS_BUTUH_TOOL = /\b(ing[ae]tin|ingatkan|wikipedia|cariin|carikan|googling|cuaca|hujan|ujan|gerimis)\b/i;

const WAKTU = /\b(sekarang|hari ini|besok|lusa|nanti|pagi|siang|sore|malam|minggu|senin|selasa|rabu|kamis|jumat|sabtu|terbaru|terkini)\b/i;
const BERTANYA = /\?|\b(gimana|bagaimana|apa|apakah|berapa|bakal|cek|ga ya|gak ya|nggak ya)\b/i;

/**
 * Pertanyaan yang jawabannya pasti basi atau ngarang kalau gak dicari. Sengaja ketat
 * (harus bertanya + ada waktunya), biar "gw suka hujan" gak dianggap nanya cuaca.
 */
function infoTerkiniDitanya(pesan: string): "cuaca" | "berita" | "harga" | null {
    if (!BERTANYA.test(pesan)) return null;
    if (/\bcuaca\b/i.test(pesan)) return "cuaca";
    if (!WAKTU.test(pesan)) return null;
    if (/\b(hujan|ujan|gerimis)\b/i.test(pesan)) return "cuaca";
    if (/\b(berita|skor)\b/i.test(pesan)) return "berita";
    if (/\b(harga|kurs)\b/i.test(pesan)) return "harga";
    return null;
}

/**
 * Rangkaian pertanyaan terakhir, yang terbaru di depan. "cuaca semarang besok?" lalu
 * "kalo di jaksel?" itu satu rangkaian; begitu juga nama kota yang dijawab pengguna
 * setelah LINA nanya kotanya. Tanpa ini, pesan sambungan dijawab dari karangan.
 */
function rangkaianPertanyaan(messages: ChatMessage[]): string[] {
    const obrolan = messages.filter(m => m.role !== "system");
    const hasil: string[] = [];

    // Pesan yang dibatalkan gak punya balasan, jadi urutannya gak selalu selang-seling.
    const sebelum = (i: number) => obrolan[i - 1]?.role === "user" ? i - 1 : i - 2;

    for (let i = obrolan.length - 1; i >= 0; i = sebelum(i)) {
        const p = pesanMurni(obrolan[i].content).trim();
        if (obrolan[i].role !== "user") break;
        hasil.push(p);

        const jawabKota = obrolan[i - 1]?.content.includes(TANYA_KOTA) && p.split(/\s+/).length <= 4;
        const sambungan =
            p.split(/\s+/).length <= 6 &&
            /^(kalo|kalau|klo|di|(terus|trus) (di|kalo|kalau))\b/i.test(p) &&
            !/\b(lo|lu|kamu|gw|gue|aku|suka)\b/i.test(p) &&
            (WAKTU.test(p) || kotaDariQuery(p) !== "");

        if (!jawabKota && !sambungan) break;
    }

    // Induknya bukan soal cuaca/berita/harga → pesan terakhir berdiri sendiri.
    return infoTerkiniDitanya(hasil[hasil.length - 1] ?? "") ? hasil : hasil.slice(0, 1);
}

/** Digabung jadi satu kalimat; waktu yang baru disebut menang atas waktu sebelumnya. */
function gabungPertanyaan(rangkaian: string[]): string {
    const i = rangkaian.findIndex(p => WAKTU.test(p));
    return rangkaian
        .map((p, n) => i !== -1 && n > i ? p.replace(new RegExp(WAKTU.source, "gi"), " ") : p)
        .reverse()
        .join(" ");
}

/** Angka di jawaban (2 digit ke atas) yang gak ada di hasil pencarian atau pertanyaan = karangan. */
function adaAngkaKarangan(jawaban: string, sumber: string): boolean {
    const angka = (s: string) => (s.match(/\d[\d.,]*/g) ?? []).map(a => a.replace(/\D/g, "")).filter(a => a.length >= 2);
    const ada = new Set(angka(sumber));
    return angka(jawaban).some(a => !ada.has(a));
}

/** Cadangan kalau jawaban LLM gak bisa dipercaya: kutip hasil teratas apa adanya. */
function kutipHasil(data: unknown): string {
    const hasil = (data as { results?: { judul: string; isi: string; url: string }[] })?.results?.slice(0, 2) ?? [];
    return `Ini yang ${getPersona().aku} temuin:\n` +
        hasil.map(h => `${h.judul}: ${h.isi.replace(/\s+/g, " ").slice(0, 300)} (${h.url})`).join("\n");
}

/**
 * Tentuin kota dari ucapan pengguna, bukan tebakan model (yang suka nyontek contoh di
 * prompt). Kota dari model cuma dipakai kalau ada di rangkaian pertanyaan atau ingatan.
 */
function rapikanCuaca(toolCall: ToolCall, rangkaian: string[], messages: ChatMessage[]): void {
    const args = toolCall.args;
    const query = String(args.query ?? "");
    if (args.jenis !== "cuaca" && !/\bcuaca\b/i.test(query)) return;

    const kota = String(args.kota ?? "").trim() || kotaDariQuery(query);
    const kandidat = rangkaian.map(kotaDariQuery).filter(Boolean);
    const terbaru = rangkaian.find(p => kotaDariQuery(p)) ?? "";
    const pernahDisebut = [
        ...messages.filter(m => m.role === "user").map(m => pesanMurni(m.content)),
        ...listMemories().map(m => m.text)
    ].join("\n");

    // Kota terbaru yang disebut menang; kota dari obrolan lama/ingatan cuma cadangan.
    const cocok = kota !== "" && kotaDisebut(kota, terbaru);
    if (!cocok && kota && kotaDisebut(kota, pernahDisebut)) kandidat.push(kota);

    toolCall.args = { query: "cuaca", jenis: "cuaca", kota: cocok ? kota : "", kandidat };
}

/** Kamera gak boleh nyala atas inisiatif model, atau kalau izinnya dimatikan di Pengaturan. */
function tolakKamera(toolCall: ToolCall, diminta: boolean): ToolResult | null {
    if (toolCall.name !== "vision.look") return null;
    if (!/^\s*(webcam|kamera|camera)\s*$/i.test(String(toolCall.args?.aksi ?? ""))) return null;

    if (!getSettings().webcam) {
        return { success: false, jawaban: "Izin kamera lagi dimatikan. Nyalain dulu di Pengaturan, bagian Vision." };
    }
    if (!diminta) {
        return { success: false, jawaban: `Kameranya lagi mati. Bilang "coba liat ini" kalau mau ${getPersona().aku} liat.` };
    }
    return null;
}

/**
 * Alur: minta jawaban ke LLM. Kalau LLM minta tool, jalankan tool-nya,
 * lalu minta LLM menyusun jawaban final berdasarkan hasil tool.
 */
export async function chatWithTools(
    riwayat: ChatMessage[],
    signal: AbortSignal,
    options: AskOptions = {}
): Promise<ChatOutcome> {
    const hasil = await jawabDenganTool(riwayat, signal, options);
    if (getSettings().persona !== "kaito") return hasil;
    try {
        const json = JSON.parse(hasil.raw);
        if (typeof json.indo !== "string") return hasil;
        const lama = riwayat.filter(m => m.role === "assistant").map(m => coerceResponse(m.content).indo ?? "");
        const baru = kurangiBro(json.indo, lama);
        return baru === json.indo ? hasil : { ...hasil, raw: JSON.stringify({ ...json, indo: baru }) };
    } catch {
        return hasil;
    }
}

async function jawabDenganTool(
    riwayat: ChatMessage[],
    signal: AbortSignal,
    options: AskOptions
): Promise<ChatOutcome> {
    const messages = riwayat.map(samakanFormat);

    const pesanTerakhir = messages[messages.length - 1];
    const pesan = pesanTerakhir?.role === "user" ? pesanMurni(pesanTerakhir.content) : "";
    const lampiran = pesanTerakhir?.role === "user" && adaLampiran(pesanTerakhir.content);
    // Mode pilot: "mode pilot, buka kalkulator..." dan pesan-pesan sesudahnya disetir di desktop.
    if (!lampiran) {
        // Lagi ditanya "Chrome-nya mau pakai akun yang mana?": ini jawabannya.
        const profil = await jawabProfil(pesan);
        if (profil) {
            const teks = profil.lanjutPilot ? await lanjutSesudahChrome(profil.teks, profil.lanjutPilot, signal) : profil.teks;
            return { raw: jawabanJson(teks), memoryRaw: "{}" };
        }
        const pilot = await tanganiPilot(pesan, signal);
        if (pilot !== null) return { raw: jawabanJson(pilot), memoryRaw: "{}" };
        const chrome = await mintaChrome(pesan);
        if (chrome) return { raw: jawabanJson(chrome.teks), memoryRaw: "{}" };
    }

    // Mode kamera: selama nyala, tiap pesan dijawab sambil ngeliat, sampai pengguna bilang "out".
    const kameraNyala = !lampiran && await kameraAktif();
    const keluar = kameraNyala && keluarKamera(pesan);
    if (keluar) await matikanKamera();
    const kamera = !lampiran && !keluar && (kameraNyala || mintaKamera(pesan));
    if (kamera && !kameraNyala && getSettings().webcam) await nyalakanKamera();
    const tugasKelar = !lampiran && !keluar && kabarTugasKelar(pesan) && nyinggungTugas(pesan);
    const ngobrol = keluar || !(lampiran || tugasKelar || MINTA_SESUATU.test(pesan));
    let pengingat = denganSapaan(ngobrol ? PENGINGAT_NGOBROL : PENGINGAT_TOOL);
    if (keluar) {
        pengingat = {
            role: "system",
            content: `${pengingat.content} Kamera barusan dimatikan karena pengguna bilang udahan. ` +
                "Jawab singkat aja (misalnya oke, kameranya udah dimatiin), tanpa toolCall."
        };
    }
    if (tugasKelar) {
        pengingat = {
            role: "system",
            content: `${pengingat.content} Tugas yang masih aktif: ${listTugas().map(namaTugas).join("; ")}. ` +
                "Kalau pengguna mengabari salah satunya sudah selesai atau dikumpul, WAJIB panggil tugas.manage aksi \"selesai\" " +
                "dengan nama dari daftar itu. Kalau maksudnya bukan itu, jawab biasa."
        };
    }

    const reactionInstruction = buildReactionInstruction(messages, getSettings().persona);
    if (reactionInstruction) {
        pengingat = {
            role: "system",
            content: `${pengingat.content}\n\n${reactionInstruction}`
        };
    }

    // Obrolan santai lebih hidup (dan LINA/KAITO gak seragam) kalau jawabannya gak terlalu "aman".
    const opsiPertama: AskOptions = ngobrol ? { ...options, temperature: 0.8 } : options;

    // "coba liat ini" pasti soal kamera, jadi gak usah nunggu model milih tool.
    let firstResponse = kamera
        ? JSON.stringify({ indo: "", jepang: "", toolCall: { name: "vision.look", args: { aksi: "webcam" } } })
        : await askGroq([...messages, pengingat], signal, opsiPertama);
    let parsed = parseGroqResponse(firstResponse);

    // JSON-nya kepotong (biasanya model kejebak ngulang kalimat): minta sekali lagi.
    if (!parsed && firstResponse.trimStart().startsWith("{")) {
        firstResponse = await askGroq([...messages, pengingat], signal, opsiPertama);
        parsed = parseGroqResponse(firstResponse);
    }

    const rangkaian = rangkaianPertanyaan(messages);
    const pertanyaan = gabungPertanyaan(rangkaian);
    const terkini = infoTerkiniDitanya(pertanyaan);

    if (!parsed?.toolCall && (terkini || JELAS_BUTUH_TOOL.test(pesan))) {
        const ulang = await askGroq([
            ...messages,
            denganSapaan(PENGINGAT_TOOL),
            {
                role: "system",
                content: "Permintaan terakhir butuh tool, tapi jawabanmu barusan tidak menyertakan toolCall " +
                    "sehingga tidak ada yang dijalankan. Balas ulang dengan toolCall yang sesuai" +
                    (terkini
                        ? `: web.search dengan jenis "${terkini}"` +
                          (terkini === "cuaca" ? " dan kota yang disebut pengguna." : ".")
                        : ". Kalau memang tidak ada tool yang cocok, jawab tanpa mengaku sudah melakukannya.")
            }
        ], signal, options);
        const hasilUlang = parseGroqResponse(ulang);
        if (hasilUlang) {
            firstResponse = ulang;
            parsed = hasilUlang;
        }

        // Masih bandel: cari langsung, daripada jawaban karangannya yang nyampe ke pengguna.
        if (terkini && parsed && !parsed.toolCall) {
            parsed.toolCall = {
                name: "web.search",
                args: { query: terkini === "cuaca" ? "cuaca" : pertanyaan, jenis: terkini }
            };
        }
    }

    const sebelumnya = messages.filter(m => m.role === "assistant").pop()?.content ?? "";
    const alasan = (r: typeof parsed) =>
        lampiran && r?.toolCall?.name === "vision.look"
            ? "Isi file/foto yang dilampirkan SUDAH dibacakan di pesan pengguna, jadi tidak perlu kamera atau layar."
        : r?.toolCall ? alasanTolak(r.toolCall, pesan, pertanyaan, coerceResponse(sebelumnya).indo) : null;

    // Tool yang gak nyambung sama ucapan pengguna gak dijalankan. Minta jawaban yang bener sekali lagi.
    const ditolak = alasan(parsed);
    if (ditolak) {
        console.log(`⚠️ ${parsed?.toolCall?.name} ditolak: ${ditolak}`);
        firstResponse = await askGroq([
            ...messages,
            denganSapaan(PENGINGAT_TOOL),
            {
                role: "system",
                content: `${ditolak} Jangan pakai ${parsed?.toolCall?.name}. Jawab langsung isi pesan terakhir pengguna.`
            }
        ], signal, options);
        parsed = parseGroqResponse(firstResponse);

        if (parsed && alasan(parsed)) {
            delete parsed.toolCall;
            parsed.indo ||= `Sori, ${getPersona().aku} salah nangkep. Bisa diulang?`;
            firstResponse = JSON.stringify(parsed);
        }
    }

    if (!parsed || !parsed.toolCall) {
        return { raw: firstResponse, memoryRaw: firstResponse };
    }

    console.log("========== TOOL CALL ==========");
    console.dir(parsed.toolCall, { depth: null });
    console.log("===============================");

    if (parsed.toolCall.name === "web.search") {
        rapikanCuaca(parsed.toolCall, rangkaian, messages);
        parsed.toolCall.args.pertanyaan = pertanyaan;
    }

    const toolResult = tolakKamera(parsed.toolCall, kamera) ?? await dispatchTool(parsed.toolCall);

    // Pencarian yang error di tengah jalan juga gak boleh diisi tebakan sama LLM.
    if (parsed.toolCall.name === "web.search" && !toolResult.success && !toolResult.jawaban) {
        toolResult.jawaban = `Pencariannya gagal, Bos. ${toolResult.message ?? ""}`.trim();
    }

    console.log("========== TOOL RESULT ==========");
    console.dir(toolResult, { depth: null });
    console.log("=================================");

    if (toolResult.jawaban) {
        return {
            raw: jawabanJson(toolResult.jawaban),
            memoryRaw: firstResponse,
            toolCall: parsed.toolCall,
            toolResult
        };
    }

    const secondMessages: ChatMessage[] = [
        ...messages,
        { role: "assistant", content: firstResponse },
        {
            role: "system",
            content: "HASIL TOOL:\n" + JSON.stringify(toolResult, null, 2) +
                "\n\nSusun jawaban akhir dari hasil ini. Tool sudah selesai, jangan sertakan toolCall lagi. Tetap isi \"emosi\"."
        }
    ];

    let finalResponse = await askGroq(secondMessages, signal, options);

    if (parsed.toolCall.name === "web.search") {
        const sumber = JSON.stringify(toolResult) + pertanyaan;
        if (adaAngkaKarangan(coerceResponse(finalResponse).indo, sumber)) {
            console.log("⚠️ Jawaban memuat angka yang gak ada di sumber.");
            // Harga/berita yang salah angka menyesatkan, jadi diganti kutipan. Pengetahuan
            // umum biasanya dari ingatan model dan sering benar, jadi cukup dikasih tanda.
            finalResponse = jawabanJson(terkini
                ? kutipHasil(toolResult.data)
                : `${coerceResponse(finalResponse).indo}\n\n(Ada angka di jawaban ini yang gak ${getPersona().aku} temuin di artikelnya, jadi cek lagi ya.)`);
        }
    }

    return {
        raw: finalResponse,
        // Jawaban sesudah web.search udah kecampur isi internet, jadi ingatan tentang
        // pengguna diambil dari respons pertama, sebelum LINA baca hasil pencarian.
        memoryRaw: parsed.toolCall.name === "web.search" ? firstResponse : finalResponse,
        toolCall: parsed.toolCall,
        toolResult
    };
}

/** Dipertahankan supaya kode lama yang import `chat` tetap jalan. */
export async function chat(
    messages: ChatMessage[],
    signal: AbortSignal,
    options: AskOptions = {}
): Promise<string> {
    const outcome = await chatWithTools(messages, signal, options);
    return outcome.raw;
}
