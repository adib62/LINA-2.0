import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";
import pdfParse from "pdf-parse";
import { resolveExistingPath } from "../config/paths";
import { describePhoto } from "../vision/photo";
import { logError } from "./logger";

/** Dibatasi kecil karena isinya disuntik ke prompt beberapa sub-agent sekaligus (Agent Mode). */
const MAX_CHARS = 4000;

/** Isi dokumen Office jarang lebih dari ini; penjaga dari file zip yang mengembang gila-gilaan. */
const MAX_XML = 30_000_000;

const TEXT_EXTENSIONS = new Set([
    ".txt", ".md", ".csv", ".tsv", ".json", ".log", ".xml", ".yml", ".yaml", ".sql", ".sh",
    ".js", ".ts", ".jsx", ".tsx", ".py", ".java", ".c", ".cpp", ".h", ".cs", ".php", ".go", ".rs", ".html", ".css"
]);

const IMAGE_EXTENSIONS = new Set([
    ".jpg", ".jpeg", ".png", ".webp", ".bmp"
]);

const lepasXml = (s: string) => s
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");

async function bacaOffice(filePath: string, ext: string): Promise<string> {
    const zip = await JSZip.loadAsync(fs.readFileSync(filePath));
    let total = 0;
    const xml = async (nama: string): Promise<string> => {
        const file = zip.file(nama);
        if (!file) return "";
        total += (file as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
        if (total > MAX_XML) throw new Error("Isi file terlalu besar.");
        return file.async("string");
    };
    const urut = (pola: RegExp) => Object.keys(zip.files)
        .filter(n => pola.test(n))
        .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
    const paragraf = (isi: string, p: string) => lepasXml(
        isi.replace(/<(?:w|a):tab\/>/g, "\t").replace(/<(?:w|a):br[^>]*\/>/g, "\n").replace(new RegExp(`</${p}>`, "g"), "\n")
    ).replace(/\n{3,}/g, "\n\n").trim();

    if (ext === ".docx") return paragraf(await xml("word/document.xml"), "w:p");

    if (ext === ".pptx") {
        const slide: string[] = [];
        for (const n of urut(/^ppt\/slides\/slide\d+\.xml$/)) {
            slide.push(`[Slide ${slide.length + 1}]\n${paragraf(await xml(n), "a:p")}`);
        }
        return slide.join("\n\n");
    }

    const bersama = [...(await xml("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => lepasXml(m[1]));
    const lembar: string[] = [];
    for (const n of urut(/^xl\/worksheets\/sheet\d+\.xml$/)) {
        const baris = [...(await xml(n)).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r =>
            [...r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, atribut, isi = ""]) => {
                const nilai = isi.match(/<v>([\s\S]*?)<\/v>/)?.[1];
                return /t="s"/.test(atribut) ? bersama[Number(nilai)] ?? "" : lepasXml(nilai ?? isi);
            }).join(" | "));
        lembar.push(`[Sheet ${lembar.length + 1}]\n${baris.join("\n")}`);
    }
    return lembar.join("\n\n");
}

/**
 * Ambil isi teks dari lampiran (PDF, Word, PowerPoint, Excel, teks, atau foto). Null kalau
 * tipenya belum didukung atau gagal dibaca, biar pemanggil bilang terus terang.
 */
export async function extractFileText(inputPath: string, maxChars = MAX_CHARS): Promise<string | null> {
    const potong = (teks: string): string => {
        const rapi = teks.trim();
        return rapi.length > maxChars ? rapi.slice(0, maxChars) + "\n...(terpotong, dokumen lebih panjang)" : rapi;
    };

    try {
        const filePath = resolveExistingPath(inputPath);
        const ext = path.extname(filePath).toLowerCase();
        let teks: string | null = null;

        if (ext === ".pdf") teks = (await pdfParse(fs.readFileSync(filePath))).text;
        else if ([".docx", ".pptx", ".xlsx"].includes(ext)) teks = await bacaOffice(filePath, ext);
        else if (TEXT_EXTENSIONS.has(ext)) teks = fs.readFileSync(filePath, "utf-8");
        else if (IMAGE_EXTENSIONS.has(ext)) teks = await describePhoto(filePath);

        return teks?.trim() ? potong(teks) : null;
    } catch (error) {
        logError("Lampiran gagal dibaca.", error);
        return null;
    }
}
