/** Official letters and MOUs on the letterhead: A4, as many pages as the text needs. */
import QRCode from "qrcode";
import { behalfLine, officeLine, SIGNER_ROLES, type OfficialDocument, type Signer } from "@shared/registry";
import { closeLetterhead, drawLetterText, GREEN, INK, NAVY, openLetterhead, SOFT, W, WIDTH, X } from "./letterhead";

type Picture = { signature: Buffer | null; stamp: Buffer | null };
export type RegistryPdf = {
  doc: Pick<OfficialDocument, "type" | "number" | "on" | "title" | "recipient" | "body" | "signers" | "from" | "until" | "term">;
  partner: string | null; verifyUrl: string | null; pictures: Map<Signer, Picture>; draft: boolean; /** Position of the person who will sign, while nobody is asked yet. */ signing?: string | null; /** The term it is issued in, when that is not the term it is about. */ termNow?: string;
};
const showDay = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function renderRegistryPdf({ doc: d, partner, verifyUrl, pictures, draft, signing, termNow }: RegistryPdf): Promise<Buffer> {
  const mou = d.type === "mou";
  const { doc, finished, room } = openLetterhead(d.title, d.number ?? "Draft");

  const office = mou ? null : officeLine(d.signers.find((s) => s.as === "signer")?.position ?? signing), top = office ? 155 : 141;
  if (office) {
    let size = 11.5;
    while (size > 7 && doc.font("head").fontSize(size).widthOfString(office) > WIDTH) size -= 0.25;
    doc.fillColor(NAVY).text(office, X, 121, { width: WIDTH + 1, align: "center", lineBreak: false });
  }
  doc.font("semi").fontSize(9).fillColor(GREEN).text(`Term ${termNow ?? d.term}`, X, office ? 136 : 122, { width: WIDTH, align: "center", lineBreak: false });
  // Light labels, semibold values.
  const pair = (label: string, value: string, right: boolean) => {
    const wide = doc.font("light").fontSize(9.5).widthOfString(label), all = wide + doc.font("semi").widthOfString(value), x = right ? X + WIDTH - all : X;
    doc.font("light").fillColor(SOFT).text(label, x, top, { lineBreak: false });
    doc.font("semi").fillColor(INK).text(value, x + wide, top, { lineBreak: false });
  };
  pair("Reference:  ", d.number ?? "given when it is sent for signing", false);
  pair("Date:  ", showDay(d.on), true);

  doc.y = top + 32;
  doc.x = X;
  // The code stands at the right, under the date. Its place is kept free in drafts too, so that signing moves nothing.
  const SIDE = 58, under = (y: number) => {
    const text = doc.y;
    if (verifyUrl) {
      const qr = QRCode.create(verifyUrl, { errorCorrectionLevel: "M" }).modules, m = SIDE / qr.size, left = W - X - SIDE;
      for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.get(r, c)) doc.rect(left + c * m, y + r * m, m * 1.03, m * 1.03);
      doc.fill(NAVY);
      doc.font("medium").fontSize(7).fillColor(SOFT).text("Scan to verify", left, y + SIDE + 4, { width: SIDE + 1, align: "center", lineBreak: false });
    }
    doc.x = X;
    doc.y = text;
    return y + SIDE + 24;
  };
  if (mou) {
    doc.font("head").fontSize(20).fillColor(NAVY).text("MEMORANDUM OF UNDERSTANDING", X, doc.y, { width: WIDTH, align: "center" }).moveDown(0.4);
    const y = doc.y, from = under(y + 4), middle = { width: WIDTH - 2 * (SIDE + 6), align: "center" as const };
    doc.font("light").fontSize(10.5).fillColor(SOFT).text("between", X + SIDE + 6, y, middle);
    doc.font("bold").fontSize(11.2).fillColor(INK).text("Medical Students' Association of Pakistan (MSA-Pakistan)", middle);
    doc.font("light").fontSize(10.5).fillColor(SOFT).text("and", middle);
    doc.font("bold").fontSize(11.2).fillColor(INK).text(partner ?? d.recipient.name, middle);
    doc.font("semi").fontSize(11.5).fillColor(GREEN).text(d.title, X, Math.max(doc.y + 10, from), { width: WIDTH, align: "center" });
    if (d.from) doc.font("text").fontSize(10).fillColor(INK).text(`In force from ${showDay(d.from)}${d.until ? ` to ${showDay(d.until)}` : ""}`, { width: WIDTH, align: "center" });
    doc.moveDown(1.2);
  } else {
    const beside = WIDTH - SIDE - 20, from = under(top + 30);
    doc.font("semi").fontSize(11.5).fillColor(INK).text(d.recipient.name, X, doc.y, { width: beside });
    if (d.recipient.detail) doc.font("text").fontSize(10.5).fillColor(SOFT).text(d.recipient.detail, { width: beside });
    doc.moveDown(1.1).font("head").fontSize(15).fillColor(NAVY).text(d.title, { width: beside }).moveDown(0.7);
    doc.y = Math.max(doc.y, from);
  }

  drawLetterText(doc, d.body, room);

  // ---------- Signatures, three in a row ----------
  doc.y += 18;
  const col = WIDTH / 3, ROW = 138;
  const block = (people: Array<{ name: string; title: string; picture?: Picture; behalf?: string; contact?: string[] }>) => {
    for (let i = 0; i < people.length; i += 3) {
      room(ROW);
      const y = doc.y;
      let end = y + 84;
      people.slice(i, i + 3).forEach((p, n) => {
        const x = X + n * col, w = col - 16, wide = people.length === 1 ? WIDTH * 0.7 : w;
        if (p.picture?.stamp) doc.image(p.picture.stamp, x + w - 52, y + 2, { fit: [52, 52], align: "center", valign: "center" });
        if (p.picture?.signature) doc.image(p.picture.signature, x, y + 4, { fit: [w - 30, 46], align: "center", valign: "bottom" });
        doc.moveTo(x, y + 54).lineTo(x + w, y + 54).lineWidth(0.7).strokeColor(SOFT).stroke();
        doc.font("bold").fontSize(9.5).fillColor(INK).text(p.name, x, y + 58, { width: wide });
        if (p.behalf) doc.font("semi").fontSize(7.5).fillColor("#8A4B00").text(p.behalf, x, doc.y, { width: wide });
        doc.font("medium").fontSize(8.5).fillColor(SOFT).text(p.title, x, doc.y, { width: wide, height: p.behalf ? 24 : 34, ellipsis: true });
        // An email address stays on one line, so that it can be read and copied.
        (p.contact ?? []).forEach((t, k) => {
          let size = 8;
          while (size > 5 && doc.font("text").fontSize(size).widthOfString(t) > wide) size -= 0.25;
          const at = doc.y + (k ? 0 : 3);
          doc.fillColor(INK).text(t, x, at, { lineBreak: false });
          doc.y = at + 11;
        });
        end = Math.max(end, doc.y);
      });
      doc.x = X;
      doc.y = Math.min(end + 14, y + ROW);
    }
  };
  const label = (t: string) => { room(ROW + 20); doc.font("bold").fontSize(10.5).fillColor(GREEN).text(t, X, doc.y, { width: WIDTH }).moveDown(0.3); };
  const show = (s: Signer) => ({ name: s.name, title: s.as === "contact" ? `${SIGNER_ROLES.contact}. ${s.position}` : s.position, picture: pictures.get(s), behalf: s.behalf ? behalfLine(s) : undefined, contact: [s.contact?.email, s.contact?.phone].filter((t): t is string => Boolean(t)) });
  if (mou) label("For MSA-Pakistan");
  block(d.signers.filter((s) => s.as === "signer").map(show));
  const others = d.signers.filter((s) => s.as !== "signer");
  if (others.length) { label("Also signed by"); block(others.map(show)); }
  if (mou) { label(`For ${partner ?? d.recipient.name}`); block([{ name: "Name:", title: "Position and date:" }]); }

  closeLetterhead(doc, d.number, draft ? "NOT SIGNED" : null);
  return finished;
}
