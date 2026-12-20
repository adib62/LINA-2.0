import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";

/** Ubah draft Agent (markdown ringan) jadi dokumen Word: judul, daftar, tabel, tebal/miring. */

const JUDUL = [HeadingLevel.TITLE, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];

// `bold: false` menimpa gaya judul, jadi yang gak tebal dibiarkan kosong.
function teks(isi: string, tebal?: boolean): TextRun[] {
    return isi.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/).filter(Boolean).map(p =>
        /^\*\*.+\*\*$/.test(p) ? new TextRun({ text: p.slice(2, -2), bold: true })
        : /^\*.+\*$/.test(p) ? new TextRun({ text: p.slice(1, -1), italics: true, bold: tebal })
        : new TextRun({ text: p.replace(/^`(.+)`$/, "$1"), bold: tebal }));
}

const sel = (baris: string) => baris.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim());

export async function markdownKeDocx(markdown: string): Promise<Buffer> {
    const isi: (Paragraph | Table)[] = [];
    const baris = markdown.replace(/\r/g, "").split("\n");

    for (let i = 0; i < baris.length; i++) {
        const b = baris[i].trim();
        if (!b || /^([-*_])\1{2,}$/.test(b)) continue;

        const judul = b.match(/^(#{1,6})\s+(.+)$/);
        if (judul) {
            isi.push(new Paragraph({
                heading: JUDUL[Math.min(judul[1].length, 4) - 1],
                alignment: judul[1].length === 1 ? AlignmentType.CENTER : undefined,
                children: teks(judul[2].replace(/\*\*/g, ""))
            }));
        } else if (b.startsWith("|") && /^\|?[\s:|-]+\|?$/.test(baris[i + 1] ?? "") && (baris[i + 1] ?? "").includes("-")) {
            const isiTabel = [sel(b)];
            for (i += 2; i < baris.length && baris[i].trim().startsWith("|"); i++) isiTabel.push(sel(baris[i]));
            i--;
            const kolom = Math.max(...isiTabel.map(r => r.length));
            isi.push(new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: isiTabel.map((r, n) => new TableRow({
                    children: Array.from({ length: kolom }, (_, k) => new TableCell({ children: [new Paragraph({ children: teks(r[k] ?? "", n === 0 || undefined) })] }))
                }))
            }));
        } else if (/^[-*•]\s+/.test(b)) {
            isi.push(new Paragraph({ bullet: { level: /^\s{2,}/.test(baris[i]) ? 1 : 0 }, children: teks(b.replace(/^[-*•]\s+/, "")) }));
        } else if (/^(\d+[.)]|\[\d+\])\s/.test(b)) {
            isi.push(new Paragraph({ indent: { left: 567, hanging: 567 }, children: teks(b) }));
        } else {
            isi.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, children: teks(b.replace(/^>\s*/, "")) }));
        }
    }

    const hitam = { font: "Times New Roman", color: "000000", bold: true };
    return Packer.toBuffer(new Document({
        styles: {
            default: {
                document: { run: { font: "Times New Roman", size: 24 }, paragraph: { spacing: { line: 360, after: 120 } } },
                title: { run: { ...hitam, size: 32 }, paragraph: { spacing: { after: 240 } } },
                heading1: { run: { ...hitam, size: 28 }, paragraph: { spacing: { before: 240, after: 120 } } },
                heading2: { run: { ...hitam, size: 26 }, paragraph: { spacing: { before: 200, after: 100 } } },
                heading3: { run: { ...hitam, size: 24 }, paragraph: { spacing: { before: 160, after: 80 } } }
            }
        },
        sections: [{ children: isi }]
    }));
}
