/**
 * The text of a letter. Each line is a paragraph, an empty line is a gap.
 * **bold**, *italic*, ++underlined++; "## " starts a heading, "- " a list, "1. " a numbered list, "^^ " centres and ">> " sets right.
 * People write in the editor and never see these marks.
 */
export type Span = { text: string; bold: boolean; italic: boolean; underline: boolean };
export type LineKind = "text" | "heading" | "bullet" | "number";
export type Align = "left" | "center" | "right";
export type Line = { kind: LineKind; /** "1." of a numbered line. */ mark: string; align: Align; spans: Span[] };

export const escapeMarks = (t: string): string => t.replace(/[\\*]|\+\+/g, (m) => (m === "++" ? "\\+\\+" : `\\${m}`));

export function readSpans(line: string): Span[] {
  const spans: Span[] = [], on = { "**": false, "*": false, "++": false };
  let text = "";
  const flush = () => { if (text) spans.push({ text, bold: on["**"], italic: on["*"], underline: on["++"] }); text = ""; };
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\" && /[\\*+]/.test(line[i + 1] ?? "")) { text += line[++i]; continue; }
    const mark = (["**", "++", "*"] as const).find((m) => line.startsWith(m, i));
    // A mark counts only in pairs, so a lone star stays a star.
    if (mark && (on[mark] || (/\S/.test(line[i + mark.length] ?? "") && closes(line, i + mark.length, mark)))) { flush(); on[mark] = !on[mark]; i += mark.length - 1; } else if (mark) { text += mark; i += mark.length - 1; } else text += line[i];
  }
  flush();
  return spans;
}
function closes(line: string, from: number, mark: string): boolean {
  for (let i = from; i < line.length; i++) {
    if (line[i] === "\\") { i++; continue; }
    if (mark === "*" && line.startsWith("**", i)) { i++; continue; }
    if (line.startsWith(mark, i)) return true;
  }
  return false;
}
/** null is an empty line. */
export function readLetter(body: string): Array<Line | null> {
  return body.replace(/\r/g, "").split("\n").map((raw) => {
    if (!raw.trim()) return null;
    let rest = raw.trim(), align: Align = "left", kind: LineKind = "text", mark = "";
    if (/^\^\^ /.test(rest)) { align = "center"; rest = rest.slice(3); } else if (/^>> /.test(rest)) { align = "right"; rest = rest.slice(3); }
    const number = /^(\d{1,3}\.) (.*)$/.exec(rest);
    if (rest.startsWith("## ")) { kind = "heading"; rest = rest.slice(3); } else if (rest.startsWith("- ")) { kind = "bullet"; rest = rest.slice(2); } else if (number) { kind = "number"; mark = number[1]; rest = number[2]; }
    return { kind, mark, align, spans: readSpans(rest) };
  });
}
export const writeSpans = (spans: Span[]): string => spans.map((s) => {
  // Marks sit against the words, never against a space.
  const [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s.text)!;
  if (!words) return s.text;
  const marks = [s.bold && "**", s.italic && "*", s.underline && "++"].filter(Boolean) as string[];
  return `${before}${marks.join("")}${escapeMarks(words)}${[...marks].reverse().join("")}${after}`;
}).join("");
export const writeLine = (l: Line): string => `${l.align === "center" ? "^^ " : l.align === "right" ? ">> " : ""}${l.kind === "heading" ? "## " : l.kind === "bullet" ? "- " : l.kind === "number" ? `${l.mark} ` : ""}${writeSpans(l.spans)}`;
/** Joins neighbours that look the same, so bold and italic meet in one pair of marks. */
export function joinSpans(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) { const last = out[out.length - 1]; if (last && last.bold === s.bold && last.italic === s.italic && last.underline === s.underline) last.text += s.text; else if (s.text) out.push({ ...s }); }
  return out;
}
