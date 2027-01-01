/**
 * Draws the membership letter from its saved design (shared/letterDesign.ts)
 * and one member's record. Positions are in PDF points on A4 (595 x 842).
 * Long texts shrink the body a little at a time instead of running into the
 * signatures.
 */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { LetterDesign, LetterField, LetterFont } from "@shared/letterDesign";
import { getOrgFullName } from "../config/branding";
import type { MemberCardData } from "./memberAccountService";
import {
  LetterUnavailableError,
  MSAP_ASSETS_DIR,
  formatDatePdf,
  generateTemplateMembershipLetterPdf,
  letterFontDirs,
  letterReferenceOf,
  portalBaseUrl,
} from "./documentService";
import { BISMILLAH_BOX, BISMILLAH_PATHS, EMBLEM_BOX, EMBLEM_PATHS, LOGO_BOX, LOGO_PATHS } from "./letterArt";
import { letterAssetBuffer, savedLetterDesign } from "./letterDesignService";

const PAGE_W = 595.28, PAGE_H = 841.89;
const LEFT = 150.3, RIGHT = 504.9;
/** The body must end above the signatures. */
const BODY_END = 686;
const SIGN_LINE_Y = 738;

type Doc = PDFKit.PDFDocument;
type Style = "text" | "bold" | "accent";
type Word = { parts: Array<{ t: string; style: Style }>; w: number };
type FontSet = Record<LetterFont, string> & { slantItalic: boolean };

/** Licensed fonts kept on the server; the bundled open fonts are the fallback. */
const SERVER_FONTS: Record<LetterFont, string> = {
  text: "AvenirLTStd-Roman.otf",
  italic: "AvenirLTStd-Oblique.otf",
  bold: "AvenirLTStd-Heavy.otf",
  heading: "AvenirLTStd-Black.otf",
  script: "ITCEDSCR.TTF",
};
const BUNDLED_FONTS: Record<LetterFont, string> = {
  text: "NunitoSans-Medium.ttf",
  italic: "NunitoSans-MediumItalic.ttf",
  bold: "NunitoSans-ExtraBold.ttf",
  heading: "NunitoSans-Black.ttf",
  script: "PinyonScript-Regular.ttf",
};

function registerFonts(doc: Doc, design: LetterDesign): FontSet {
  const own = (key: LetterFont): Buffer | string | null =>
    letterAssetBuffer(design.fonts[key]) ??
    letterFontDirs().map((dir) => path.join(dir, SERVER_FONTS[key])).find((file) => fs.existsSync(file)) ??
    null;
  const register = (key: LetterFont, source: Buffer | string) => {
    doc.registerFont(`letter-${key}`, source);
    return `letter-${key}`;
  };
  const bundled = (key: LetterFont) => path.join(MSAP_ASSETS_DIR, "letter-fonts", BUNDLED_FONTS[key]);
  const found = { text: own("text"), italic: own("italic"), bold: own("bold"), heading: own("heading"), script: own("script") };
  // A missing weight borrows from the same family before mixing two families.
  const text = register("text", found.text ?? bundled("text"));
  const bold = found.bold || !found.text ? register("bold", found.bold ?? bundled("bold")) : text;
  return {
    text,
    bold,
    heading: found.heading || !found.bold ? register("heading", found.heading ?? bundled("heading")) : bold,
    italic: found.italic || !found.text ? register("italic", found.italic ?? bundled("italic")) : text,
    slantItalic: !found.italic && Boolean(found.text),
    script: register("script", found.script ?? bundled("script")),
  };
}

/** Splits **bold** and [[green]] text into words that keep their style. */
function wordsOf(text: string): Word[][] {
  return text.split("\n").map((paragraph) => {
    const words: Word[] = [];
    let open = false;
    for (const piece of paragraph.split(/(\*\*.+?\*\*|\[\[.+?\]\])/)) {
      const style: Style = /^\*\*.+\*\*$/.test(piece) ? "bold" : /^\[\[.+\]\]$/.test(piece) ? "accent" : "text";
      for (const bit of (style === "text" ? piece : piece.slice(2, -2)).split(/(\s+)/)) {
        if (!bit) continue;
        if (/^\s+$/.test(bit)) open = false;
        else if (open) words[words.length - 1].parts.push({ t: bit, style });
        else {
          words.push({ parts: [{ t: bit, style }], w: 0 });
          open = true;
        }
      }
    }
    return words;
  });
}

export function sampleLetterMember(): MemberCardData {
  return {
    memberName: "Ayesha Khan",
    membershipId: "MSAP-LHR-2026-0142",
    institution: "King Edward Medical University",
    discipline: "MBBS",
    yearOfStudy: "3rd year",
    localCouncil: "LC KEMU Lahore",
    graduationYear: 2028,
    photoUrl: "",
    status: "Active",
    role: "user",
    issued: true,
    version: 1,
    issuedAt: new Date(),
    expiresAt: new Date("2029-12-31T12:00:00Z"),
    verificationToken: "sample",
    dataChangedSinceIssuance: false,
    reissueRequested: false,
    holderSignature: { dataUrl: null, status: "none", submittedAt: null, reviewedAt: null },
    president: { name: "", title: "", signatureUrl: null },
    termDisplay: "",
  };
}

/** `fits` is false when the text is too long for the page even at its smallest. */
export async function renderLetterPdf(design: LetterDesign, card: MemberCardData): Promise<{ pdf: Buffer; fits: boolean }> {
  const doc = new PDFDocument({
    size: [PAGE_W, PAGE_H],
    margin: 0,
    info: {
      Title: `Membership Letter - ${card.memberName}`,
      Author: await getOrgFullName(),
      Subject: "Membership Letter",
      CreationDate: new Date(),
    },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const { colours: C, parts } = design;
  const fonts = registerFonts(doc, design);
  const membershipId = card.membershipId || "—";
  const fill = (t: string) =>
    t.replaceAll("{term}", design.term).replaceAll("{name}", card.memberName || "Member").replaceAll("{id}", membershipId);
  const put = (t: string, x: number, y: number, font: string, size: number, colour: string, oblique = false) =>
    doc.font(font).fontSize(size).fillColor(colour).text(t, x, y, { lineBreak: false, baseline: "alphabetic", oblique });
  const widthOf = (t: string, font: string, size: number) => doc.font(font).fontSize(size).widthOfString(t);
  const shrink = (t: string, font: string, size: number, width: number, least: number) => {
    while (size > least && widthOf(t, font, size) > width) size -= 0.25;
    return size;
  };
  const centred = (t: string, cx: number, y: number, font: string, size: number, colour: string) =>
    put(t, cx - widthOf(t, font, size) / 2, y, font, size, colour);

  // ---------- Page ----------
  const background = letterAssetBuffer(design.background);
  const emblem = (x: number, y: number, size: number, paint: (d: string) => void) => {
    const k = size / EMBLEM_BOX.w;
    doc.save().translate(x, y).scale(k).translate(-EMBLEM_BOX.x, -EMBLEM_BOX.y);
    EMBLEM_PATHS.forEach(paint);
    doc.restore();
  };
  if (background) {
    doc.image(background, 0, 0, { width: PAGE_W, height: PAGE_H });
  } else {
    doc.rect(0, 0, PAGE_W, PAGE_H).fill(C.frame);
    doc.rect(90.3, 31.8, 473.6, 777.7).fill(C.paper);
  }
  if (parts.watermark) {
    doc.save().rect(104.7, 31.8, 459.2, 777.7).clip().fillOpacity(0.045);
    emblem(-100, 126, 694, (d) => doc.path(d).fill("#000000"));
    doc.restore();
  }
  if (!background) {
    if (parts.lines) {
      doc.rect(57.6, 50.7, 487.2, 741.2).lineWidth(3.2).strokeColor(C.gold).stroke();
      doc.rect(69.1, 55.4, 471.5, 731.8).lineWidth(1.6).strokeColor(C.gold).stroke();
    }
    doc.rect(0, 0, 104.7, PAGE_H).fill(C.side);
    if (parts.lines) doc.rect(103.6, 0, 2.8, 452).fill(C.gold);
  }
  if (parts.ribbon) {
    const shape = "M423.5 0H521.3V274C521.3 288 516 295 507 302.5L482 324Q472.4 332.5 462.8 324L437.8 302.5C429 295 423.5 288 423.5 274Z";
    doc.path(shape).fill(C.ribbon);
    doc.save().path(shape).clip().lineWidth(1).strokeColor("#FFFFFF").strokeOpacity(0.055);
    for (let y = -45; y < 330; y += 6.35) doc.moveTo(423.5, y).lineTo(521.3, y + 50.5).stroke();
    doc.restore();
    const cx = 472.4, cy = 265.7;
    const gold = (x0: number, y0: number, x1: number, y1: number) =>
      doc.linearGradient(x0, y0, x1, y1).stop(0, "#B88D35").stop(0.55, "#FBE59A").stop(1, "#CFA766");
    doc.circle(cx, cy, 41.6).fill(gold(cx - 41, cy - 10, cx + 41, cy + 10));
    doc.circle(cx, cy, 37.5).fill(gold(cx + 37, cy + 12, cx - 37, cy - 12));
    doc.circle(cx, cy, 35.2).fill(doc.linearGradient(cx - 21, cy + 35, cx + 21, cy - 35).stop(0, "#0E131A").stop(1, "#39434D"));
    const medal = EMBLEM_BOX;
    emblem(cx - 25, cy - 25, 50, (d) =>
      doc.path(d).fill(gold(medal.x, medal.y + medal.h, medal.x + medal.w, medal.y))
    );
  }
  if (design.sideText) {
    // The band writes the term as 2026/27.
    const t = fill(design.sideText.replaceAll("{term}", design.term.replace("-", "/")));
    const size = shrink(t, fonts.bold, 12, 400, 7);
    doc.save().translate(100.5, 170.6).rotate(-90);
    put(t, -widthOf(t, fonts.bold, size), 0, fonts.bold, size, "#C9CDD3");
    doc.restore();
  }
  if (parts.logo) {
    doc.save().translate(149.5, 91.3).scale(129.8 / LOGO_BOX.w).translate(-LOGO_BOX.x, -LOGO_BOX.y);
    for (const [colour, d] of LOGO_PATHS) doc.path(d).fill(colour);
    doc.restore();
  }
  if (parts.bismillah) {
    const k = 83 / BISMILLAH_BOX.w;
    doc.save().translate(285.3, 56.7 + BISMILLAH_BOX.h * k).scale(k, -k);
    for (const d of BISMILLAH_PATHS) doc.path(d).fill("#B08A3C");
    doc.restore();
  }

  // ---------- Heading ----------
  const heading = fill(design.heading).split("\n").slice(0, 2);
  const headW = parts.ribbon ? 268 : 380;
  const headSize = Math.min(...heading.map((t) => shrink(t, fonts.heading, 35, headW, 12)));
  heading.forEach((t, i) => put(t, 147.6, 201.5 + i * 34.5 * (headSize / 35), fonts.heading, headSize, C.text));
  const meta = (label: string, value: string, y: number) => {
    put(label, 149.2, y, fonts.text, 11, C.text);
    put(value, 149.2 + (label ? widthOf(label, fonts.text, 11) + 3.5 : 0), y, fonts.text, 11, C.text);
  };
  meta(fill(design.dateLabel), formatDatePdf(card.issuedAt ?? new Date()), 262.3);
  meta(fill(design.referenceLabel), letterReferenceOf(card.membershipId || "", design.term, design.referencePrefix), 275.4);
  put(fill(design.opening), LEFT, 316.4, fonts.italic, 11, C.text, fonts.slantItalic);
  const name = card.memberName || "Member";
  const nameSize = shrink(name, fonts.script, 29, 320, 13);
  centred(name, LEFT + 155, 342.5, fonts.script, nameSize, C.text);
  if (parts.nameLine) doc.moveTo(LEFT, 346.5).lineTo(LEFT + 310, 346.5).lineWidth(0.6).strokeColor(C.text).stroke();

  // ---------- Body ----------
  const showQr = parts.qr && Boolean(card.verificationToken && card.membershipId);
  const programme =
    [card.discipline, card.yearOfStudy].filter(Boolean).join(" – ") +
    (card.graduationYear ? ` (graduating ${card.graduationYear})` : "");
  const values: Record<LetterField, string> = {
    membershipId,
    institution: card.institution || "—",
    programme: programme || "—",
    localCouncil: card.localCouncil || "—",
    validUntil: formatDatePdf(card.expiresAt),
    issued: formatDatePdf(card.issuedAt),
    name,
  };
  const styles: Record<Style, [string, string]> = {
    text: [fonts.text, C.text],
    bold: [fonts.bold, C.text],
    accent: [fonts.bold, C.accent],
  };
  /** Lays words into lines; returns the baseline under the last one. */
  const rich = (t: string, x: number, y: number, width: number, size: number, lead: number, draw: boolean, justify = false) => {
    const space = widthOf(" ", fonts.text, size);
    for (const words of wordsOf(t)) {
      for (const w of words) w.w = w.parts.reduce((sum, p) => sum + widthOf(p.t, styles[p.style][0], size), 0);
      for (let from = 0; from < words.length || from === 0; ) {
        let to = from, used = 0;
        while (to < words.length && (to === from || used + space + words[to].w <= width)) {
          used += (to === from ? 0 : space) + words[to].w;
          to++;
        }
        if (draw) {
          const gaps = to - from - 1;
          const spread = justify && to < words.length && gaps > 0 ? (width - used) / gaps : 0;
          let at = x;
          for (const w of words.slice(from, to)) {
            for (const p of w.parts) {
              put(p.t, at, y, styles[p.style][0], size, styles[p.style][1]);
              at += widthOf(p.t, styles[p.style][0], size);
            }
            at += space + spread;
          }
        }
        y += lead;
        if (to >= words.length) break;
        from = to;
      }
    }
    return y;
  };
  const rows = design.rows;
  let qrTop = 0;
  /** `gap` is extra space between the blocks, so a short text still fills the page. */
  const body = (k: number, draw: boolean, gap = 0): number => {
    let y = rich(fill(design.statement), LEFT, 363, RIGHT - 13 - LEFT, 10 * k, 12 * k, draw);
    y += 5 * k + gap;
    if (rows.length || showQr) {
      qrTop = y - 2;
      const right = showQr ? 424 : RIGHT;
      if (design.credentialsHeading) {
        if (draw) put(fill(design.credentialsHeading), LEFT, y, fonts.bold, 12 * k, C.accent);
        y += 14 * k;
      }
      const labelW = Math.max(0, ...rows.map((r) => widthOf(fill(r.label), fonts.bold, 10 * k))) + 8;
      for (const r of rows) {
        if (draw) put(fill(r.label), LEFT, y, fonts.bold, 10 * k, C.text);
        const size = shrink(values[r.field], fonts.text, 10 * k, right - LEFT - labelW, 9 * k);
        y = rich(values[r.field].replaceAll("**", "").replaceAll("[[", ""), LEFT + labelW, y, right - LEFT - labelW, size, 11.8 * k, draw);
      }
      if (showQr) y = Math.max(y, qrTop + 72);
      y += 9 * k + gap;
    }
    design.terms.forEach((term, i) => {
      if (i) y += 9 * k + gap;
      const t = [term.title && `**${fill(term.title)}**`, fill(term.body)].filter(Boolean).join(" ");
      y = rich(t, LEFT, y, RIGHT - LEFT, 9 * k, 10.7 * k, draw, true);
    });
    return y - 10.7 * k;
  };
  let k = 1;
  while (k > 0.72 && body(k, false) > BODY_END) k -= 0.02;
  const end = body(k, false);
  const fits = end <= BODY_END;
  body(k, true, Math.min(4.5, Math.max(0, BODY_END - end) / (design.terms.length + 1)));

  if (showQr) {
    const url = `${portalBaseUrl()}/verify?m=${encodeURIComponent(card.membershipId!)}&t=${encodeURIComponent(card.verificationToken!)}`;
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
    const size = 52, x = 444, y = qrTop, m = size / qr.size;
    doc.roundedRect(x - 4, y - 4, size + 8, size + 8, 4).fillAndStroke("#FFFFFF", C.gold);
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (!qr.get(r, c)) continue;
        const from = c;
        while (c + 1 < qr.size && qr.get(r, c + 1)) c++;
        doc.rect(x + from * m, y + r * m, (c - from + 1) * m, m * 1.02);
      }
    }
    doc.fill("#0B1E3F");
    if (design.qrCaption) centred(fill(design.qrCaption), x + size / 2, y + size + 12, fonts.text, 6.8, C.accent);
  }

  // ---------- Signatures ----------
  const officials = design.officials;
  const seal = parts.seal && officials.length < 3;
  const step = Math.min(132, (RIGHT + 10 - LEFT) / officials.length);
  const colW = Math.min(108, step - 12);
  officials.forEach((o, i) => {
    const cx = LEFT + 46 + i * step + (colW - 92) / 2;
    const micro = "MSAPAKISTAN".repeat(7);
    const microSize = (2 * 92) / widthOf(micro, fonts.bold, 2);
    centred(micro, cx, SIGN_LINE_Y, fonts.bold, microSize, C.accent);
    const stamp = letterAssetBuffer(o.stamp);
    if (stamp) {
      doc.save().translate(cx + 25, SIGN_LINE_Y - 23).rotate(-12);
      doc.image(stamp, -24, -24, { fit: [48, 48], align: "center", valign: "center" }).restore();
    }
    const signature = letterAssetBuffer(o.signature);
    if (signature) {
      const w = 0.62 * o.signatureSize, h = 0.5 * o.signatureSize;
      doc.image(signature, cx - 14 - w / 2, SIGN_LINE_Y + 11 - h, { fit: [w, h], align: "center", valign: "bottom" });
    }
    const row = (t: string, y: number, font: string, size: number) =>
      t && centred(t, cx, y, font, shrink(t, font, size, colW + 8, 4.5), C.accent);
    row(fill(o.name), 749.5, fonts.bold, 7.4);
    row(fill(o.title), 758, fonts.text, 6.5);
    row(fill(o.email), 766, fonts.text, 6.2);
  });

  if (seal) {
    const cx = 472.3, cy = 722, r = 34;
    doc.save().opacity(0.09);
    doc.circle(cx, cy, r).lineWidth(0.6).strokeColor("#000000").stroke();
    doc.circle(cx, cy, r * 0.735).lineWidth(0.6).stroke();
    emblem(cx - 18, cy - 18, 36, (d) => doc.path(d).fill("#000000"));
    const ring = (await getOrgFullName()).toUpperCase();
    const size = 5.2, spacing = 0.5;
    const total = widthOf(ring, fonts.text, size) + spacing * ring.length;
    const baseline = r * 0.815;
    let turn = -total / baseline / 2;
    for (const ch of ring) {
      const w = widthOf(ch, fonts.text, size);
      turn += w / 2 / baseline;
      doc.save().translate(cx, cy).rotate((turn * 180) / Math.PI);
      put(ch, -w / 2, -baseline, fonts.text, size, "#000000");
      doc.restore();
      turn += (w / 2 + spacing) / baseline;
    }
    doc.restore();
  }

  if (design.footer) {
    const lines = fill(design.footer).split("\n").slice(0, 2);
    lines.forEach((t, i) =>
      centred(t, 334, (lines.length > 1 ? 822 : 827.5) + i * 9.5, fonts.text, shrink(t, fonts.text, 7.6, 440, 5), background ? C.text : "#FFFFFF")
    );
  }

  doc.end();
  return { pdf: await done, fits };
}

/** A member's own letter, in the saved design. */
export async function generateMembershipLetterPdf(card: MemberCardData): Promise<Buffer> {
  const design = savedLetterDesign();
  // Until a design is saved in the portal, the picture template is used if the server has it.
  if (card.status !== "Active") {
    throw new LetterUnavailableError("The membership letter is available once membership is active.");
  }
  if (!design) return generateTemplateMembershipLetterPdf(card);
  return (await renderLetterPdf(design, card)).pdf;
}
