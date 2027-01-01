/** Official letters and MOUs on the letterhead: A4, as many pages as the text needs. */
import QRCode from "qrcode";
import { SIGNER_ROLES, type OfficialDocument, type Signer } from "@shared/registry";
import { BOTTOM, closeLetterhead, GREEN, H, INK, NAVY, openLetterhead, SOFT, WIDTH, X } from "./letterhead";

type Picture = { signature: Buffer | null; stamp: Buffer | null };
export type RegistryPdf = {
  doc: Pick<OfficialDocument, "type" | "number" | "on" | "title" | "recipient" | "body" | "signers" | "from" | "until">;
  partner: string | null; verifyUrl: string | null; pictures: Map<Signer, Picture>; draft: boolean;
};
const showDay = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function renderRegistryPdf({ doc: d, partner, verifyUrl, pictures, draft }: RegistryPdf): Promise<Buffer> {
  const mou = d.type === "mou";
  const { doc, finished, room } = openLetterhead(d.title, d.number ?? "Draft");

  doc.fontSize(9.5).fillColor(INK).text(`Reference: ${d.number ?? "given when it is sent for signing"}`, X, 124, { width: WIDTH / 2 }).text(`Date: ${showDay(d.on)}`, X + WIDTH / 2, 124, { width: WIDTH / 2, align: "right" });

  doc.y = 160;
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

  // ---------- Text: blank lines part paragraphs, **bold** ----------
  for (const line of d.body.replace(/\r/g, "").split("\n")) {
    if (!line.trim()) { doc.y += 7; continue; }
    const parts = line.split(/(\*\*.+?\*\*)/).filter(Boolean);
    const plain = parts.map((p) => p.replace(/^\*\*(.+)\*\*$/, "$1"));
    const height = doc.font("bold").fontSize(10.8).heightOfString(plain.join(""), { width: WIDTH, lineGap: 3.2 });
    // A long paragraph may break across pages; a short one stays whole.
    // A heading stays with the lines under it.
    if (height < 60) room(height + (parts.length === 1 && /^\*\*/.test(line) ? 70 : 0));
    doc.page.margins.bottom = H - BOTTOM;
    parts.forEach((p, i) => {
      const how = { width: WIDTH, lineGap: 3.2, continued: i < parts.length - 1 };
      doc.font(/^\*\*.+\*\*$/.test(p) ? "bold" : "text").fontSize(10.8).fillColor(INK);
      if (i) doc.text(plain[i], how);
      else doc.text(plain[i], X, doc.y, how);
    });
    doc.page.margins.bottom = 0;
  }

  // ---------- Signatures, three in a row ----------
  doc.y += 18;
  const col = WIDTH / 3, ROW = 118;
  const block = (people: Array<{ name: string; title: string; picture?: Picture }>) => {
    for (let i = 0; i < people.length; i += 3) {
      room(ROW);
      const y = doc.y;
      people.slice(i, i + 3).forEach((p, n) => {
        const x = X + n * col, w = col - 16;
        if (p.picture?.stamp) doc.image(p.picture.stamp, x + w - 52, y + 2, { fit: [52, 52], align: "center", valign: "center" });
        if (p.picture?.signature) doc.image(p.picture.signature, x, y + 4, { fit: [w - 30, 46], align: "center", valign: "bottom" });
        doc.moveTo(x, y + 54).lineTo(x + w, y + 54).lineWidth(0.7).strokeColor(SOFT).stroke();
        doc.font("bold").fontSize(9.5).fillColor(INK).text(p.name, x, y + 58, { width: w });
        doc.font("text").fontSize(8.5).fillColor(SOFT).text(p.title, x, doc.y, { width: w, height: 34, ellipsis: true });
      });
      doc.x = X;
      doc.y = y + ROW;
    }
  };
  const label = (t: string) => { room(ROW + 20); doc.font("bold").fontSize(10.5).fillColor(GREEN).text(t, X, doc.y, { width: WIDTH }).moveDown(0.3); };
  const show = (s: Signer) => ({ name: s.name, title: s.as === "contact" ? `${SIGNER_ROLES.contact}. ${s.position}` : s.position, picture: pictures.get(s) });
  if (mou) label("For MSA-Pakistan");
  block(d.signers.filter((s) => s.as === "signer").map(show));
  const others = d.signers.filter((s) => s.as !== "signer");
  if (others.length) { label("Also signed by"); block(others.map(show)); }
  if (mou) { label(`For ${partner ?? d.recipient.name}`); block([{ name: "Name:", title: "Position and date:" }]); }
  if (verifyUrl) {
    room(66);
    const qr = QRCode.create(verifyUrl, { errorCorrectionLevel: "M" }).modules, side = 48, m = side / qr.size, y = doc.y;
    for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.get(r, c)) doc.rect(X + c * m, y + r * m, m * 1.03, m * 1.03);
    doc.fill(NAVY);
    doc.font("text").fontSize(8.5).fillColor(SOFT).text("Signed in the MSA-Pakistan portal.\nScan the code to check that this document is genuine.", X + side + 10, y + 12, { width: 260 });
  }

  closeLetterhead(doc, d.number, draft ? "NOT SIGNED" : null);
  return finished;
}
