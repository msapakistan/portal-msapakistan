import { useEffect, useId, useRef, useState } from "react";
import { AlignCenter, AlignLeft, AlignRight, Bold, Heading2, Italic, List, ListOrdered, Redo2, RemoveFormatting, Underline, Undo2 } from "lucide-react";
import { showPartialDate } from "@shared/councilProfile";
import { BISMILLAH_BOX, BISMILLAH_PATHS, EMBLEM_BOX, EMBLEM_PATHS, LOGO_BOX, LOGO_PATHS } from "@shared/letterArt";
import { joinSpans, readLetter, writeLine, type Align, type Line, type Span } from "@shared/letterText";
import bold from "@/assets/msap/letter-fonts/Montserrat-Bold.ttf?url";
import boldItalic from "@/assets/msap/letter-fonts/Montserrat-BoldItalic.ttf?url";
import italic from "@/assets/msap/letter-fonts/Montserrat-Italic.ttf?url";
import extra from "@/assets/msap/letter-fonts/Montserrat-ExtraBold.ttf?url";
import light from "@/assets/msap/letter-fonts/Montserrat-Light.ttf?url";
import medium from "@/assets/msap/letter-fonts/Montserrat-Medium.ttf?url";
import semi from "@/assets/msap/letter-fonts/Montserrat-SemiBold.ttf?url";
import regular from "@/assets/msap/letter-fonts/Montserrat-Regular.ttf?url";

/** Montserrat, the official font of letters, as in the PDF. */
const FACES = ([[light, 300, "normal"], [medium, 500, "normal"], [semi, 600, "normal"], [extra, 800, "normal"], [regular, 400, "normal"], [italic, 400, "italic"], [bold, 700, "normal"], [boldItalic, 700, "italic"]] as const).map(([url, weight, style]) => `@font-face{font-family:"MSAP Letter";src:url(${url});font-weight:${weight};font-style:${style};font-display:swap}`).join("");

const escape = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const inline = (spans: Span[]) => spans.map((s) => [s.bold && "b", s.italic && "i", s.underline && "u"].filter(Boolean).reduce((html, t) => `<${t}>${html}</${t}>`, escape(s.text))).join("");
/** Only our own marks become tags; everything typed is escaped. */
function toHtml(body: string): string {
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  const end = () => { if (list) out.push(`</${list}>`); list = null; };
  for (const l of readLetter(body)) {
    const want = l?.kind === "bullet" ? "ul" : l?.kind === "number" ? "ol" : null;
    if (want !== list) { end(); if (want) out.push(want === "ol" ? `<ol start="${parseInt(l!.mark)}">` : "<ul>"); list = want; }
    const look = l && l.align !== "left" ? ` style="text-align:${l.align}"` : "", tag = want ? "li" : l?.kind === "heading" ? "h3" : "p";
    out.push(`<${tag}${look}>${l ? inline(l.spans) || "<br>" : "<br>"}</${tag}>`);
  }
  end();
  return out.join("");
}
const BLOCK = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE)$/;
function toBody(root: HTMLElement): string {
  const lines: string[] = [];
  const walk = (node: HTMLElement, list: "ul" | "ol" | null, align: Align, start: number) => {
    let spans: Span[] = [], number = start, kind: Line["kind"] = /^H[1-6]$/.test(node.tagName) ? "heading" : "text", seen = false;
    const mine = (node.style.textAlign || node.getAttribute("align") || align) as Align, at: Align = mine === "center" || mine === "right" ? mine : "left";
    const mark = `${start}.`;
    if (node.tagName === "LI") kind = list === "ol" ? "number" : "bullet";
    const push = (always = false) => {
      const line = writeLine({ kind, mark, align: at, spans: joinSpans(spans).map((s) => ({ ...s, text: s.text.replace(/\u00a0/g, " ") })) });
      if (always || spans.some((s) => s.text.trim())) lines.push(spans.some((s) => s.text.trim()) ? line : "");
      spans = [];
    };
    const text = (n: Node, look: Omit<Span, "text">) => {
      if (n.nodeType === Node.TEXT_NODE) { const t = (n.textContent ?? "").replace(/[\n\t ]+/g, " "); if (t) spans.push({ ...look, text: t }); return; }
      if (!(n instanceof HTMLElement)) return;
      if (n.tagName === "BR") { push(true); seen = true; return; }
      if (n.tagName === "UL" || n.tagName === "OL") { push(); let i = Number(n.getAttribute("start")) || 1; for (const li of Array.from(n.children)) if (li instanceof HTMLElement) walk(li, n.tagName === "OL" ? "ol" : "ul", at, i++); seen = true; return; }
      if (BLOCK.test(n.tagName)) { push(); walk(n, list, at, number++); seen = true; return; }
      const weight = n.style.fontWeight, next = { bold: look.bold || /^(B|STRONG)$/.test(n.tagName) || weight === "bold" || Number(weight) >= 600, italic: look.italic || /^(I|EM)$/.test(n.tagName) || n.style.fontStyle === "italic", underline: look.underline || n.tagName === "U" || n.style.textDecoration.includes("underline") };
      n.childNodes.forEach((c) => text(c, next));
    };
    node.childNodes.forEach((c) => text(c, { bold: false, italic: false, underline: false }));
    push(!seen && node !== root);
  };
  walk(root, null, "left", 1);
  return lines.join("\n").replace(/\s+$/, "");
}

const TOOLS = [
  ["bold", "Bold", Bold], ["italic", "Italic", Italic], ["underline", "Underline", Underline], ["h3", "Heading", Heading2], ["insertUnorderedList", "Bulleted list", List], ["insertOrderedList", "Numbered list", ListOrdered],
  ["justifyLeft", "Align left", AlignLeft], ["justifyCenter", "Centre", AlignCenter], ["justifyRight", "Align right", AlignRight], ["removeFormat", "Plain text", RemoveFormatting], ["undo", "Undo", Undo2], ["redo", "Redo", Redo2],
] as const;

/** The letter itself: the MSA-Pakistan page with Bismillah on top, and the text written straight onto it. */
export function LetterWriter({ value, onChange, title, to, detail, on, number, office, term, signing, heading }: { value: string; onChange: (body: string) => void; title: string; to: string; detail?: string; on: string; number?: string | null; /** Whose office it comes from. */ office?: string | null; term?: string; /** The place for the signature, shown under the text. */ signing?: React.ReactNode; /** Printed in place of the person, for an MOU. */ heading?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), written = useRef<string | null>(null), label = useId();
  const [active, setActive] = useState<Record<string, boolean>>({});
  // Only text that came from elsewhere, like another kind of letter, is put in again; otherwise the cursor would jump.
  useEffect(() => { if (box.current && value !== written.current) { box.current.innerHTML = toHtml(value); written.current = value; } }, [value]);
  const read = () => { if (!box.current) return; const body = toBody(box.current); written.current = body; onChange(body); };
  const look = () => { if (document.activeElement === box.current) setActive({ ...Object.fromEntries(["bold", "italic", "underline", "insertUnorderedList", "insertOrderedList", "justifyCenter", "justifyRight"].map((c) => [c, document.queryCommandState(c)])), h3: document.queryCommandValue("formatBlock") === "h3" }); };
  const run = (command: string) => {
    box.current?.focus();
    document.execCommand("styleWithCSS", false, "false");
    if (command === "h3") document.execCommand("formatBlock", false, document.queryCommandValue("formatBlock") === "h3" ? "p" : "h3"); else document.execCommand(command);
    read(); look();
  };
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-[#D9E4E1] bg-white">
      <style>{FACES}</style>
      <div role="toolbar" aria-label="Text tools" className="sticky top-0 z-10 flex flex-wrap gap-1 border-b border-[#D9E4E1] bg-[#F3F8F6] p-2">{TOOLS.map(([c, name, Icon]) => <button key={c} type="button" title={name} aria-label={name} aria-pressed={active[c] ?? undefined} className={`grid h-9 w-9 place-items-center rounded-md text-[#1B355E] hover:bg-white focus-visible:outline-2 focus-visible:outline-[#138A73] ${active[c] ? "bg-white shadow-sm ring-1 ring-[#138A73]" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => run(c)}><Icon className="h-4 w-4" aria-hidden /></button>)}</div>
      <div style={{ fontFamily: '"MSAP Letter", sans-serif' }} className="relative isolate text-[#23344E]">
        <svg aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -z-10 w-2/3 -translate-x-1/2 -translate-y-1/2 opacity-[0.09]" viewBox={`${EMBLEM_BOX.x} ${EMBLEM_BOX.y} ${EMBLEM_BOX.w} ${EMBLEM_BOX.h}`} fill="#7A8490">{EMBLEM_PATHS.map((p, i) => <path key={i} d={p} />)}</svg>
        <div className="h-2 bg-gradient-to-r from-[#1B355E] to-[#138A73]" />
        <div className="px-5 pb-10 pt-6 sm:px-[10%]">
          <div className="flex items-start justify-between gap-4 border-b border-[#C9D6D2] pb-3">
            <svg role="img" aria-label="MSA Pakistan" className="w-28 shrink-0 sm:w-36" viewBox={`${LOGO_BOX.x} ${LOGO_BOX.y} ${LOGO_BOX.w} ${LOGO_BOX.h}`}>{LOGO_PATHS.map(([colour, d], i) => <path key={i} d={d} fill={colour} />)}</svg>
            <div className="text-right text-xs text-[#5D7086]"><svg role="img" aria-label="Bismillah" className="mb-2 ml-auto w-20 sm:w-24" viewBox={`0 0 ${BISMILLAH_BOX.w} ${BISMILLAH_BOX.h}`}><g transform={`translate(0 ${BISMILLAH_BOX.h}) scale(1 -1)`} fill="#106E5B">{BISMILLAH_PATHS.map((d, i) => <path key={i} d={d} />)}</g></svg>Medical Students&apos; Association of Pakistan<br />msapakistan.org</div>
          </div>
          {(office || term) && <div className="pt-3 text-center">{office && <p className="break-words font-extrabold text-[#1B355E]">{office}</p>}{term && <p className="text-xs font-semibold text-[#106E5B]">Term {term}</p>}</div>}
          <div className="flex flex-wrap justify-between gap-2 py-3 text-xs"><span className="font-light">Reference: <span className="font-semibold">{number ?? "given when it is sent for signing"}</span></span><span className="font-light">Date: <span className="font-semibold">{showPartialDate(on)}</span></span></div>
          {heading ?? <div className="mb-4 mt-2"><p className="break-words font-semibold">{to || "Addressed to"}</p>{detail && <p className="break-words text-sm text-[#5D7086]">{detail}</p>}<p className="mt-4 break-words text-xl font-extrabold text-[#1B355E]">{title || "Subject"}</p></div>}
          <div ref={box} id={label} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Text of the letter" spellCheck
            className="min-h-72 break-words rounded-md text-[15px] leading-[1.65] outline-none ring-offset-4 focus-visible:ring-2 focus-visible:ring-[#9CCFC1] [&_b]:font-bold [&_h3]:mt-2 [&_h3]:text-lg [&_h3]:font-extrabold [&_h3]:text-[#1B355E] [&_ol]:list-decimal [&_ol]:pl-7 [&_p]:min-h-[0.9em] [&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-7 [&_ul]:marker:text-[#106E5B]"
            onFocus={() => { document.execCommand("defaultParagraphSeparator", false, "p"); look(); }} onInput={read} onKeyUp={look} onMouseUp={look}
            onPaste={(e) => { e.preventDefault(); document.execCommand("insertHTML", false, toHtml(e.clipboardData.getData("text/plain").trim().replace(/\\|\*|\+\+/g, (m) => m.replace(/./g, "\\$&")))); read(); }} />
          <div className="mt-8 border-t border-dashed border-[#C9D6D2] pt-3">{signing ?? <p className="text-xs text-[#5D7086]">The signatures, the stamp and the contact details are added here when it is signed, and the QR code on the right under the date.</p>}</div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#1B355E] to-[#138A73] px-5 py-3 text-xs text-white sm:px-[10%]"><svg role="img" aria-label="MSA Pakistan" className="h-11 shrink-0" viewBox={`${LOGO_BOX.x} ${LOGO_BOX.y} ${LOGO_BOX.w} ${LOGO_BOX.h}`} fill="currentColor">{LOGO_PATHS.map(([, p], i) => <path key={i} d={p} />)}</svg><span className="text-right"><strong className="block">Medical Students Nationwide</strong>msapakistan.org</span></div>
      </div>
    </div>
  );
}
