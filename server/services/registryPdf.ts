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

  // The code sits in the middle of the letterhead, between the logo and the Bismillah.
  if (verifyUrl) {
    const qr = QRCode.create(verifyUrl, { errorCorrectionLevel: "M" }).modules, side = 52, m = side / qr.size, left = (W - side) / 2, y = 38;
    for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.get(r, c)) doc.rect(left + c * m, y + r * m, m * 1.03, m * 1.03);
    doc.fill(NAVY);
    doc.font("text").fontSize(7).fillColor(SOFT).text("Scan to verify", X, y + side + 5, { width: WIDTH, align: "center", lineBreak: false });
  }

  const office = mou ? null : officeLine(d.signers.find((s) => s.as === "signer")?.position ?? signing), top = office ? 155 : 141;
  if (office) {
    let size = 11.5;
    while (size > 7 && doc.font("bold").fontSize(size).widthOfString(office) > WIDTH) size -= 0.25;
    doc.fillColor(NAVY).text(office, X, 121, { width: WIDTH + 1, align: "center", lineBreak: false });
  }
  doc.font("bold").fontSize(9).fillColor(GREEN).text(`Term ${termNow ?? d.term}`, X, office ? 136 : 122, { width: WIDTH, align: "center", lineBreak: false });
  doc.font("text").fontSize(9.5).fillColor(INK).text(`Reference: ${d.number ?? "given when it is sent for signing"}`, X, top, { width: WIDTH / 2 }).text(`Date: ${showDay(d.on)}`, X + WIDTH / 2, top, { width: WIDTH / 2, align: "right" });

  doc.y = top + 32;
  doc.x = X;
  if (mou) {
    doc.font("head").fontSize(20).fillColor(NAVY).text("MEMORANDUM OF UNDERSTANDING", X, doc.y, { width: WIDTH, align: "center" }).moveDown(0.4);
    doc.font("text").fontSize(10.5).fillColor(SOFT).text("between", { width: WIDTH, align: "center" });
    doc.font("bold").fontSize(12).fillColor(INK).text("Medical Students' Association of Pakistan (MSA-Pakistan)", { width: WIDTH, align: "center" });
    doc.font("text").fontSize(10.5).fillColor(SOFT).text("and", { width: WIDTH, align: "center" });
    doc.font("bold").fontSize(12).fillColor(INK).text(partner ?? d.recipient.name, { width: WIDTH, align: "center" }).moveDown(0.8);
    doc.font("bold").fontSize(11).fillColor(GREEN).text(d.title, { width: WIDTH, align: "center" });
    if (d.from) doc.font("text").fontSize(10).fillColor(INK).text(`In force from ${showDay(d.from)}${d.until ? ` to ${showDay(d.until)}` : ""}`, { width: WIDTH, align: "center" });
    doc.moveDown(1.2);
  } else {
    doc.font("bold").fontSize(11).fillColor(INK).text(d.recipient.name, X, doc.y, { width: WIDTH });
    if (d.recipient.detail) doc.font("text").fontSize(10.5).fillColor(SOFT).text(d.recipient.detail, { width: WIDTH });
    doc.moveDown(1.1).font("head").fontSize(15).fillColor(NAVY).text(d.title, { width: WIDTH }).moveDown(0.7);
  }

  drawLetterText(doc, d.body, room);

  // ---------- Signatures, three in a row ----------
  doc.y += 18;
  const col = WIDTH / 3, ROW = 118;
  const block = (people: Array<{ name: string; title: string; picture?: Picture; behalf?: string }>) => {
    for (let i = 0; i < people.length; i += 3) {
      room(ROW);
      const y = doc.y;
      let end = y + 84;
      people.slice(i, i + 3).forEach((p, n) => {
        const x = X + n * col, w = col - 16;
        if (p.picture?.stamp) doc.image(p.picture.stamp, x + w - 52, y + 2, { fit: [52, 52], align: "center", valign: "center" });
        if (p.picture?.signature) doc.image(p.picture.signature, x, y + 4, { fit: [w - 30, 46], align: "center", valign: "bottom" });
        doc.moveTo(x, y + 54).lineTo(x + w, y + 54).lineWidth(0.7).strokeColor(SOFT).stroke();
        doc.font("bold").fontSize(9.5).fillColor(INK).text(p.name, x, y + 58, { width: w });
        if (p.behalf) doc.font("bold").fontSize(7.5).fillColor("#8A4B00").text(p.behalf, x, doc.y, { width: w });
        doc.font("text").fontSize(8.5).fillColor(SOFT).text(p.title, x, doc.y, { width: w, height: p.behalf ? 24 : 34, ellipsis: true });
        end = Math.max(end, doc.y);
      });
      doc.x = X;
      doc.y = Math.min(end + 14, y + ROW);
    }
  };
  const label = (t: string) => { room(ROW + 20); doc.font("bold").fontSize(10.5).fillColor(GREEN).text(t, X, doc.y, { width: WIDTH }).moveDown(0.3); };
  const show = (s: Signer) => ({ name: s.name, title: s.as === "contact" ? `${SIGNER_ROLES.contact}. ${s.position}` : s.position, picture: pictures.get(s), behalf: s.behalf ? behalfLine(s) : undefined });
  if (mou) label("For MSA-Pakistan");
  block(d.signers.filter((s) => s.as === "signer").map(show));
  const others = d.signers.filter((s) => s.as !== "signer");
  if (others.length) { label("Also signed by"); block(others.map(show)); }
  if (mou) { label(`For ${partner ?? d.recipient.name}`); block([{ name: "Name:", title: "Position and date:" }]); }

  closeLetterhead(doc, d.number, draft ? "NOT SIGNED" : null);
  return finished;
}
