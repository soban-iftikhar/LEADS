import "server-only";
import PDFDocument from "pdfkit";
import { palette, type BrandTheme } from "@/lib/brand-theme";

/** A list as a printed table: logo and title on top, the heading row on every page, page numbers below. */

type PdfColumn = { label: string; right?: boolean };
type Input = { title: string; /** Small lines under the title: the filters used, the date, the count. */ lines: string[]; columns: PdfColumn[]; rows: string[][]; theme: BrandTheme };

const MARGIN = 32;
const FONT = 8;
const PAD = 6;
const MAX_LINES = 3;
/** The light theme on white paper. */
function inkOf(theme: BrandTheme) {
  const { light } = palette(theme);
  return { brand: light["--m"]!, onBrand: light["--on-m"]!, ink: light["--ink"]!, soft: light["--ink-3"]!, dot: light["--bot-face"]!, line: "#DDD9D0", head: "#F3F1EC", zebra: "#FAF9F6" };
}

/** The built-in PDF fonts only hold Latin text: anything else would print as noise. */
const printable = (s: string) => s.replace(/[^\x20-\x7E -ÿ–—‘’“”•…\n]/g, "").trim();

export function tablePdf({ title, lines, columns, rows, theme }: Input): Promise<Buffer> {
  const C = inkOf(theme);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: MARGIN, bufferPages: true, info: { Title: `LEADS ${title}`, Author: "LEADS" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const width = doc.page.width - MARGIN * 2;
    const bottom = doc.page.height - MARGIN - 18; // room for the page number
    const cells = rows.map((r) => r.map(printable));
    const widths = fit(doc, columns, cells, width);

    // logo: the same mark as the site header
    doc.save().translate(MARGIN, MARGIN).scale(34 / 48);
    doc.roundedRect(0, 0, 48, 48, 13).fill(C.brand);
    doc.path("M11 19.5 17.5 13 24 19.5V31h13v6H11z").fill(C.onBrand);
    doc.circle(32, 20, 5).fill(C.dot);
    doc.restore();
    doc.font("Helvetica-Bold").fontSize(16).fillColor(C.ink).text("leads", MARGIN + 42, MARGIN + 9, { lineBreak: false });
    doc.fontSize(15).text(title, MARGIN, MARGIN, { width, align: "right" });
    doc.font("Helvetica").fontSize(8.5).fillColor(C.soft);
    let y = MARGIN + 20;
    for (const l of lines) {
      const text = printable(l);
      doc.text(text, MARGIN + 160, y, { width: width - 160, align: "right" });
      y += doc.heightOfString(text, { width: width - 160 }) + 2;
    }
    y = Math.max(y, MARGIN + 42) + 10;

    const row = (texts: string[], top: number, style: "head" | "odd" | "even"): number => {
      doc.font(style === "head" ? "Helvetica-Bold" : "Helvetica").fontSize(FONT);
      const line = doc.currentLineHeight(true);
      const lineCount = Math.max(1, ...texts.map((t, i) => Math.min(MAX_LINES, Math.ceil(doc.heightOfString(t || " ", { width: widths[i]! - PAD * 2 }) / line - 0.01))));
      const h = lineCount * line + PAD * 2;
      let at = top;
      if (at + h > bottom) {
        doc.addPage();
        at = row(columns.map((c) => c.label), MARGIN, "head");
        doc.font("Helvetica").fontSize(FONT);
      }
      if (style !== "odd") doc.rect(MARGIN, at, width, h).fill(style === "head" ? C.head : C.zebra);
      doc.moveTo(MARGIN, at + h).lineTo(MARGIN + width, at + h).lineWidth(0.5).stroke(C.line);
      doc.fillColor(C.ink);
      let x = MARGIN;
      texts.forEach((t, i) => {
        doc.text(t, x + PAD, at + PAD, { width: widths[i]! - PAD * 2, height: lineCount * line, ellipsis: true, align: columns[i]!.right ? "right" : "left" });
        x += widths[i]!;
      });
      return at + h;
    };

    y = row(columns.map((c) => c.label), y, "head");
    cells.forEach((r, i) => (y = row(r, y, i % 2 ? "even" : "odd")));

    const { count } = doc.bufferedPageRange();
    for (let i = 0; i < count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // or writing in the margin would start a new page
      doc.font("Helvetica").fontSize(8).fillColor(C.soft).text(`Page ${i + 1} of ${count}`, MARGIN, doc.page.height - MARGIN - 6, { width, align: "right", lineBreak: false });
    }
    doc.end();
  });
}

/** Column widths from their longest text, shrunk together when the table is wider than the page. */
function fit(doc: PDFKit.PDFDocument, columns: PdfColumn[], rows: string[][], width: number): number[] {
  const natural = columns.map((c, i) => {
    doc.font("Helvetica-Bold").fontSize(FONT);
    // a heading may wrap, but never inside a word
    const head = Math.max(...c.label.split(" ").map((w) => doc.widthOfString(w)));
    doc.font("Helvetica");
    const body = rows.slice(0, 300).reduce((m, r) => Math.max(m, doc.widthOfString(r[i] ?? "")), 0);
    return { min: head + PAD * 2 + 2, want: Math.min(220, Math.max(head, body)) + PAD * 2 + 2 };
  });
  const want = natural.reduce((s, n) => s + n.want, 0);
  if (want <= width) return natural.map((n) => n.want + (width - want) / columns.length);
  const min = natural.reduce((s, n) => s + n.min, 0);
  if (min >= width) return natural.map((n) => (n.min / min) * width);
  const share = (width - min) / (want - min);
  return natural.map((n) => n.min + (n.want - n.min) * share);
}
