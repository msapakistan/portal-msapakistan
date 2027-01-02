/** Word, Excel and PowerPoint files that people can go on editing, written without a package: each is a ZIP of small XML parts. */
import fs from "fs";
import path from "path";
import { zip } from "../certificateExport";
import { MSAP_ASSETS_DIR } from "./documentService";

const NAVY = "1B355E", GREEN = "106E5B", MINT = "E7F4F0", SOFT = "5D7086", LINE = "B9CBC6", FILL_IN = "FFF2CC";
export const HEAD = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`, REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PACK = "http://schemas.openxmlformats.org/package/2006";
/** Text for XML: marks escaped, control characters that Office refuses left out. */
// eslint-disable-next-line no-control-regex
export const esc = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const logo = () => fs.readFileSync(path.join(MSAP_ASSETS_DIR, "logo-office.png"));

export async function pack(parts: Array<{ name: string; data: Buffer | string }>, small = false): Promise<Buffer> {
  const out: Buffer[] = [];
  for await (const chunk of zip((async function* () { for (const p of parts) yield { name: p.name, data: Buffer.from(p.data as string), small }; })())) out.push(chunk);
  return Buffer.concat(out);
}
export const rels = (list: Array<[id: string, type: string, target: string]>) => `${HEAD}<Relationships xmlns="${PACK}/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type.startsWith("http") ? type : `${REL}/${type}`}" Target="${target}"/>`).join("")}</Relationships>`;
export const types = (list: Array<[part: string, type: string]>) => `${HEAD}<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${list.map(([p, t]) => `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join("")}</Types>`;
export const core = (title: string) => `${HEAD}<cp:coreProperties xmlns:cp="${PACK}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title><dc:creator>MSA-Pakistan</dc:creator></cp:coreProperties>`;
export const CORE = `${PACK}/relationships/metadata/core-properties`;
export const coreType = (x: string) => x.replace("</Types>", `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);

// ---------------------------------------------------------------- Word
export type WordBlock =
  | { kind: "text" | "head" | "note"; text: string }
  | { kind: "list" | "check" | "steps"; items: string[] }
  /** `empty` adds rows to write in; `tall` is their height in points. */
  | { kind: "table"; columns: Array<[label: string, width: number]>; rows?: string[][]; empty?: number; tall?: number }
  | { kind: "fill"; fields: string[] }
  | { kind: "space"; lines: number }
  | { kind: "page" };
/** `plain` has no logo: it goes on somebody else's letterhead. */
export type WordFile = { title: string; intro?: string; plain?: boolean; heading?: boolean; blocks: WordBlock[] };

const WIDE = 9638; // the text of an A4 page with 2 cm margins, in twentieths of a point
const run = (t: string, p = "") => `<w:r>${p && `<w:rPr>${p}</w:rPr>`}${t.split("\n").map((l) => `<w:t xml:space="preserve">${esc(l)}</w:t>`).join("<w:br/>")}</w:r>`;
/** What is in [brackets] is for the user to fill in, and is marked. */
const runs = (t: string, p = "") => t.split(/(\[[^\]\n]+\])/).filter(Boolean).map((s) => run(s, s.startsWith("[") ? `${p}<w:shd w:val="clear" w:color="auto" w:fill="${FILL_IN}"/>` : p)).join("");
const para = (inner: string, style = "", extra = "") => `<w:p><w:pPr>${style && `<w:pStyle w:val="${style}"/>`}${extra}</w:pPr>${inner}</w:p>`;
const bullet = (n: number) => `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${n}"/></w:numPr>`;
function wordTable(columns: Array<[string, number]>, rows: string[][], tall: number, empty: number, named = columns.some(([l]) => l)): string {
  const all = columns.reduce((s, [, w]) => s + w, 0), widths = columns.map(([, w]) => Math.round((w / all) * WIDE));
  const cell = (i: number, inner: string, fill = "") => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${fill && `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`}</w:tcPr>${inner}</w:tc>`;
  const high = tall ? `<w:trHeight w:val="${tall * 20}" w:hRule="atLeast"/>` : "";
  const edge = (n: string) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="${LINE}"/>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${WIDE}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(edge).join("")}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${
    named ? `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${columns.map(([l], i) => cell(i, para(run(l, `<w:b/><w:color w:val="${NAVY}"/>`), "Cell"), MINT)).join("")}</w:tr>` : ""}${
    [...rows, ...Array.from({ length: empty }, () => columns.map(() => ""))].map((r) => `<w:tr><w:trPr><w:cantSplit/>${high}</w:trPr>${columns.map((_, i) => cell(i, para(runs(r[i] ?? "", i === 0 && named && r[i] ? "<w:b/>" : ""), "Cell"))).join("")}</w:tr>`).join("")}</w:tbl>${para("", "Cell")}`;
}
function wordBlock(b: WordBlock, steps: () => number): string {
  switch (b.kind) {
    case "head": return para(run(b.text), "Heading1");
    case "text": return b.text.split("\n\n").map((t) => para(runs(t))).join("");
    case "note": return para(runs(b.text), "Note");
    case "list": return b.items.map((t) => para(runs(t), "Item", bullet(1))).join("");
    case "check": return b.items.map((t) => para(runs(t), "Item", bullet(2))).join("");
    case "steps": { const n = steps(); return b.items.map((t) => para(runs(t), "Item", bullet(n))).join(""); }
    case "table": return wordTable(b.columns, b.rows ?? [], b.tall ?? 0, b.empty ?? 0);
    case "fill": return wordTable([["", 3], ["", 7]], b.fields.map((f) => [f, ""]), 20, 0);
    case "space": return para("").repeat(b.lines);
    case "page": return `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
  }
}
const WORD = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${REL}"`;
const picture = (id: string, w: number, h: number) => `<w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="1" name="Logo" descr="MSA-Pakistan"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="Logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;

export function wordFile(f: WordFile): Promise<Buffer> {
  let numbered = 2;
  const body = (f.heading === false ? "" : para(run(f.title), "Title")) + (f.intro ? para(runs(f.intro), "Intro") : "") + f.blocks.map((b) => wordBlock(b, () => ++numbered)).join("");
  const style = (id: string, name: string, p: string, r: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
  const level = (id: number, fmt: string, sign: string, font = "") => `<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${sign}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="400" w:hanging="400"/></w:pPr><w:rPr>${font && `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}" w:hint="default"/>`}<w:color w:val="${GREEN}"/></w:rPr></w:lvl></w:abstractNum>`;
  const main = "wordprocessingml.";
  const list: Array<[string, string]> = [["word/document.xml", main + "document.main"], ["word/styles.xml", main + "styles"], ["word/numbering.xml", main + "numbering"], ["word/footer1.xml", main + "footer"], ...(f.plain ? [] : [["word/header1.xml", main + "header"] as [string, string]])];
  return pack([
    { name: "[Content_Types].xml", data: coreType(types(list)) },
    { name: "_rels/.rels", data: rels([["rId1", "officeDocument", "word/document.xml"], ["rId2", CORE, "docProps/core.xml"]]) },
    { name: "docProps/core.xml", data: core(f.title) },
    { name: "word/_rels/document.xml.rels", data: rels([["rId1", "styles", "styles.xml"], ["rId2", "numbering", "numbering.xml"], ["rId3", "footer", "footer1.xml"], ...(f.plain ? [] : [["rId4", "header", "header1.xml"] as [string, string, string]])]) },
    { name: "word/document.xml", data: `${HEAD}<w:document ${WORD}><w:body>${body}<w:sectPr>${f.plain ? "" : `<w:headerReference w:type="default" r:id="rId4"/>`}<w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${f.plain ? 2200 : 1900}" w:right="1134" w:bottom="1100" w:left="1134" w:header="560" w:footer="480" w:gutter="0"/></w:sectPr></w:body></w:document>` },
    { name: "word/styles.xml", data: `${HEAD}<w:styles ${WORD}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="269" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${
      style("Title", "Title", `<w:keepNext/><w:spacing w:before="0" w:after="100" w:line="240" w:lineRule="auto"/>`, `<w:b/><w:color w:val="${NAVY}"/><w:sz w:val="40"/>`)}${
      style("Heading1", "heading 1", `<w:keepNext/><w:spacing w:before="260" w:after="90"/><w:outlineLvl w:val="0"/>`, `<w:b/><w:color w:val="${GREEN}"/><w:sz w:val="26"/>`)}${
      style("Intro", "Intro", `<w:spacing w:after="220"/>`, `<w:color w:val="${SOFT}"/>`)}${
      style("Note", "Note", `<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${GREEN}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${MINT}"/><w:ind w:left="200"/>`, "")}${
      style("Item", "Item", `<w:spacing w:after="60"/>`, "")}${style("Cell", "Cell", `<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>`, `<w:sz w:val="20"/>`)}</w:styles>` },
    { name: "word/numbering.xml", data: `${HEAD}<w:numbering ${WORD}>${level(1, "bullet", "•")}${level(2, "bullet", "☐", "Segoe UI Symbol")}${level(3, "decimal", "%1.")}<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>${Array.from({ length: numbered - 2 }, (_, i) => `<w:num w:numId="${i + 3}"><w:abstractNumId w:val="3"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join("")}</w:numbering>` },
    { name: "word/footer1.xml", data: `${HEAD}<w:ftr ${WORD}>${f.plain ? para("") : para(`${run(`${f.title}. Medical Students Nationwide, msapakistan.org`, `<w:color w:val="${SOFT}"/><w:sz w:val="16"/>`)}<w:r><w:tab/></w:r><w:r><w:rPr><w:color w:val="${SOFT}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run("1", `<w:color w:val="${SOFT}"/><w:sz w:val="16"/>`)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`, "", `<w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="${LINE}"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${WIDE}"/></w:tabs>`)}</w:ftr>` },
    ...(f.plain ? [] : [
      { name: "word/header1.xml", data: `${HEAD}<w:hdr ${WORD}>${para(`<w:r>${picture("rId1", 1_835_000, 450_000)}</w:r>`, "", `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="8" w:color="${GREEN}"/></w:pBdr>`)}</w:hdr>` },
      { name: "word/_rels/header1.xml.rels", data: rels([["rId1", "image", "media/logo.png"]]) },
      { name: "word/media/logo.png", data: logo() },
    ]),
  ]);
}

// ---------------------------------------------------------------- Excel
type Format = "text" | "date" | "money" | "count" | "score";
/** A formula with the value it has in the empty file, which Excel shows before anyone allows editing. */
export type Cell = string | number | { f: string; v: string | number } | null;
export type SheetColumn = { label: string; width: number; format?: Format; /** The choices of a list. */ list?: readonly string[]; /** Fills itself in; shown in grey. */ auto?: boolean };
export type SheetPage = { name: string; title: string; note: string; columns: SheetColumn[]; rows: Cell[][]; /** Rows to write in, after `rows`. `{r}` in `fill` is the number of the row. */ empty?: number; fill?: (r: number) => Cell[]; /** Turns a row red: a formula for the first row of the table. */ alarm?: string };
/** The first row below the title, the note and the names of the columns. */
export const FIRST_ROW = 4;
export const col = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : col(Math.floor(i / 26) - 1) + col(i % 26));
/** Excel counts days from the end of 1899. */
export const day = (iso: string): number => Math.round(Date.parse(iso) / 86_400_000) + 25_569;

const FORMATS: Format[] = ["text", "date", "money", "count", "score"];
export function excelFile(title: string, pages: SheetPage[]): Promise<Buffer> {
  // Styles 3 to 7 are for writing, 8 to 12 for cells that fill themselves in, in the order of FORMATS.
  const styleOf = (c: SheetColumn) => 3 + FORMATS.indexOf(c.format ?? "text") + (c.auto ? FORMATS.length : 0);
  const cell = (ref: string, v: Cell | undefined, s: number) => {
    if (v === null || v === undefined || v === "") return `<c r="${ref}" s="${s}"/>`;
    if (typeof v === "number") return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    if (typeof v === "string") return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    return `<c r="${ref}" s="${s}"${typeof v.v === "string" ? ` t="str"` : ""}><f>${esc(v.f)}</f><v>${esc(String(v.v))}</v></c>`;
  };
  const sheet = (p: SheetPage, n: number) => {
    const last = col(p.columns.length - 1), from = FIRST_ROW, rows = [...p.rows, ...Array.from({ length: p.empty ?? 0 }, (_, i) => p.fill?.(from + p.rows.length + i) ?? [])], end = from + Math.max(rows.length, 1) - 1;
    const wide = p.columns.reduce((s, c) => s + c.width, 0), lists = p.columns.flatMap((c, i) => (c.list ? [`<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Choose from the list" error="Choose one of the answers in the list." sqref="${col(i)}${from}:${col(i)}${end}"><formula1>${esc(`"${c.list.join(",")}"`)}</formula1></dataValidation>`] : []));
    return `${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><tabColor rgb="FF${n % 2 ? NAVY : GREEN}"/><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"${n === 0 ? ` tabSelected="1"` : ""}><pane ySplit="${from - 1}" topLeftCell="A${from}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${from}" sqref="A${from}"/></sheetView></sheetViews><cols>${p.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("")}</cols><sheetData><row r="1" ht="30" customHeight="1">${cell("A1", p.title, 1)}</row><row r="2" ht="${15 * Math.ceil(p.note.length / (wide * 1.05)) + 4}" customHeight="1">${cell("A2", p.note, 13)}</row><row r="3" ht="32" customHeight="1">${p.columns.map((c, i) => cell(`${col(i)}3`, c.label, 2)).join("")}</row>${
      rows.map((r, i) => `<row r="${from + i}">${p.columns.map((c, k) => cell(`${col(k)}${from + i}`, r[k], styleOf(c))).join("")}</row>`).join("")}</sheetData><mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells>${
      p.alarm ? `<conditionalFormatting sqref="A${from}:${last}${end}"><cfRule type="expression" dxfId="0" priority="1"><formula>${esc(p.alarm)}</formula></cfRule></conditionalFormatting>` : ""}${
      lists.length ? `<dataValidations count="${lists.length}">${lists.join("")}</dataValidations>` : ""}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
  };
  const number = [0, 164, 165, 1, 166], xf = (fmt: number, font: number, fill: number, wrap = true) => `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"${wrap ? ` wrapText="1"` : ""}/></xf>`;
  const main = "spreadsheetml.";
  return pack([
    { name: "[Content_Types].xml", data: coreType(types([["xl/workbook.xml", main + "sheet.main"], ["xl/styles.xml", main + "styles"], ...pages.map((_, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, main + "worksheet"])])) },
    { name: "_rels/.rels", data: rels([["rId1", "officeDocument", "xl/workbook.xml"], ["rId2", CORE, "docProps/core.xml"]]) },
    { name: "docProps/core.xml", data: core(title) },
    { name: "xl/workbook.xml", data: `${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${pages.map((p, i) => `<sheet name="${esc(p.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${pages.map((p, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(`'${p.name}'`)}!$3:$3</definedName>`).join("")}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: rels([...pages.map((_, i): [string, string, string] => [`rId${i + 1}`, "worksheet", `worksheets/sheet${i + 1}.xml`]), ["rId99", "styles", "styles.xml"]]) },
    { name: "xl/styles.xml", data: `${HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="d\\ mmm\\ yyyy"/><numFmt numFmtId="165" formatCode="#,##0"/><numFmt numFmtId="166" formatCode="0.0"/></numFmts><fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="18"/><color rgb="FF${NAVY}"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF${SOFT}"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF${NAVY}"/><name val="Calibri"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${GREEN}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${MINT}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${["left", "right", "top", "bottom"].map((s) => `<${s} style="thin"><color rgb="FF${LINE}"/></${s}>`).join("")}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="14"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>${number.map((f) => xf(f, 0, 4)).join("")}${number.map((f) => xf(f, 4, 3)).join("")}<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><font><color rgb="FF9C1C1C"/></font><fill><patternFill><bgColor rgb="FFFDE8E8"/></patternFill></fill></dxf></dxfs></styleSheet>` },
    ...pages.map((p, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheet(p, i) })),
  ]);
}

// ---------------------------------------------------------------- Calendar
/** All-day entries that a phone or Google Calendar can import, each with a reminder three days before. */
export function calendarFile(name: string, on: string, events: Array<{ id: string; day: string; title: string; text: string }>): Buffer {
  const safe = (t: string) => t.replace(/\\/g, "\\\\").replace(/[;,]/g, "\\$&").replace(/\r?\n/g, "\\n"), stamp = (d: string) => d.replace(/-/g, "");
  // A line may hold 75 bytes; a longer one goes on after a space.
  const fold = (l: string) => { let out = "", size = 0; for (const c of l) { const n = Buffer.byteLength(c); if (size + n > 73) { out += "\r\n "; size = 1; } out += c; size += n; } return out; };
  const next = (d: string) => new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MSA-Pakistan//Council deadlines//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${safe(name)}`,
    ...events.flatMap((e) => ["BEGIN:VEVENT", `UID:${e.id.replace(/[^a-z0-9-]/gi, "-")}@msapakistan.org`, `DTSTAMP:${stamp(on)}T000000Z`, `DTSTART;VALUE=DATE:${stamp(e.day)}`, `DTEND;VALUE=DATE:${stamp(next(e.day))}`, `SUMMARY:${safe(e.title)}`, `DESCRIPTION:${safe(e.text)}`, "TRANSP:TRANSPARENT", "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${safe(e.title)}`, "TRIGGER:-P3D", "END:VALARM", "END:VEVENT"]), "END:VCALENDAR"];
  return Buffer.from(lines.map(fold).join("\r\n") + "\r\n", "utf8");
}
