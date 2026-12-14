import { storagePut } from "../storage";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { Readable } from "stream";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { MemberCardData } from "./memberAccountService";
import { getBranding, getOrgName, getOrgFullName, getOrgShortName, getPresidentName, getSerialPrefix } from "../config/branding";
import { getTermDisplayString } from "../config/termService";
import { childLogger } from "../_core/logger";

const log = childLogger("CardPdf");

/**
 * Directory of this module, independent of the process working directory.
 * The logo PNGs live in client/src/assets/msap/ relative to server/services/.
 */
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const MSAP_ASSETS_DIR = path.resolve(MODULE_DIR, "..", "..", "client", "src", "assets", "msap");

/**
 * Document Service for MSAP Member Portal
 * Generates membership letters, cards, and certificates
 */

interface MembershipLetterContext {
  memberName: string;
  cnic: string;
  membershipId: string;
  institution: string;
  degree: string;
  localCouncilName: string;
  issueDate: Date;
  presidentName?: string;
  presidentSignature?: string;
}

interface MembershipCardContext {
  memberName: string;
  cnic: string;
  membershipId: string;
  localCouncilName: string;
  position?: string;
  issueDate: Date;
  expiryDate: Date;
  presidentName?: string;
  lcLogoUrl?: string;
}

interface CertificateContext {
  memberName: string;
  certificateType: string;
  achievementTitle: string;
  issueDate: Date;
  presidentName?: string;
  presidentSignature?: string;
}

/**
 * Generate membership letter PDF
 */
export async function generateMembershipLetter(
  memberId: number,
  context: MembershipLetterContext
): Promise<{ url: string; key: string }> {
  const doc = new PDFDocument({
    size: "A4",
    margin: 50,
  });

  // Create PDF content (branding-aware)
  const branding = await getBranding();
  doc.fontSize(20).font("Helvetica-Bold").text(`${branding.orgShortName.toUpperCase()} PAKISTAN`, { align: "center" });
  doc.fontSize(12).font("Helvetica").text(branding.orgFullName, { align: "center" });
  doc.moveDown();

  doc.fontSize(14).font("Helvetica-Bold").text("MEMBERSHIP LETTER", { align: "center" });
  doc.moveDown(2);

  doc.fontSize(11).font("Helvetica").text(`Date: ${context.issueDate.toLocaleDateString()}`);
  doc.moveDown();

  doc.text(context.memberName);
  doc.text(context.institution);
  doc.moveDown();

  doc.fontSize(12).font("Helvetica-Bold").text(`Dear ${context.memberName},`);
  doc.moveDown();

  doc.fontSize(11).font("Helvetica").text(
    `This is to certify that ${context.memberName} is a member of Medical Students' Association of Pakistan.`
  );
  doc.moveDown();

  doc.text(`Membership ID: ${context.membershipId}`);
  doc.text(`CNIC: ${context.cnic}`);
  doc.text(`Degree: ${context.degree}`);
  doc.text(`Local Council: ${context.localCouncilName}`);
  doc.moveDown();

  doc.text(
    `The member is entitled to all privileges and benefits as per the Constitution and Bylaws of ${branding.orgName}.`
  );
  doc.moveDown(2);

  doc.text("Authorized by:");
  doc.moveDown();
  doc.text(context.presidentName || `${branding.presidentName}, ${branding.presidentTitle}`);

  // Convert to buffer
  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => chunks.push(chunk));

  return new Promise((resolve, reject) => {
    doc.on("end", async () => {
      const buffer = Buffer.concat(chunks);
      const key = `membership-letters/${memberId}-${Date.now()}.pdf`;

      try {
        const result = await storagePut(key, buffer, "application/pdf");
        resolve(result);
      } catch (error) {
        reject(error);
      }
    });

    doc.on("error", reject);
    doc.end();
  });
}

/**
 * Generate membership card PDF
 */
export async function generateMembershipCard(
  memberId: number,
  context: MembershipCardContext
): Promise<{ url: string; key: string }> {
  const doc = new PDFDocument({
    size: [200, 320], // Card size in points (approximately 3.5" x 5.6")
    margin: 10,
  });

  // Card background (simulated with border)
  doc.rect(10, 10, 180, 300).stroke();

  // Logo area (branding-aware)
  const letterBranding = await getBranding();
  doc.fontSize(10).font("Helvetica-Bold").text(letterBranding.orgShortName, { align: "center" });
  doc.fontSize(8).font("Helvetica").text(letterBranding.orgName.replace(/.*of\s*/i, ""), { align: "center" });
  doc.moveDown();

  // Member name
  doc.fontSize(12).font("Helvetica-Bold").text(context.memberName, { align: "center" });
  doc.moveDown();

  // Membership ID
  doc.fontSize(9).font("Helvetica").text(`ID: ${context.membershipId}`, { align: "center" });

  // CNIC (last 4 digits)
  const cnicLast4 = context.cnic.slice(-4);
  doc.fontSize(8).font("Helvetica").text(`CNIC: ****${cnicLast4}`, { align: "center" });
  doc.moveDown();

  // Local Council
  doc.fontSize(9).font("Helvetica").text(context.localCouncilName, { align: "center" });

  // Position if available
  if (context.position) {
    doc.fontSize(8).font("Helvetica").text(context.position, { align: "center" });
  }

  doc.moveDown();

  // Validity dates
  doc.fontSize(7).font("Helvetica").text(
    `Valid: ${context.issueDate.toLocaleDateString()} - ${context.expiryDate.toLocaleDateString()}`,
    { align: "center" }
  );

  // President signature area
  doc.moveDown(2);
  doc.fontSize(8).font("Helvetica").text("President Signature", { align: "center" });

  // Convert to buffer
  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => chunks.push(chunk));

  return new Promise((resolve, reject) => {
    doc.on("end", async () => {
      const buffer = Buffer.concat(chunks);
      const key = `membership-cards/${memberId}-${Date.now()}.pdf`;

      try {
        const result = await storagePut(key, buffer, "application/pdf");
        resolve(result);
      } catch (error) {
        reject(error);
      }
    });

    doc.on("error", reject);
    doc.end();
  });
}

/**
 * ============================================================================
 * PREMIUM MEMBERSHIP CARD PDF (print-ready CR80)
 *
 * Mirrors the client-side card: navy->teal gradient, gold guilloche frame,
 * rippled-ring pattern, holographic patch, microtext band, HMAC verification
 * QR, MSAP logos, holder + National President signatures and issue/expiry.
 * Renders into a PDF Buffer (no storage dependency) so it can be streamed
 * directly to the browser for printing.
 * ============================================================================
 */

// CR80 credit card: 85.6mm x 54mm in PostScript points.
const CR80_W = 242.65;
const CR80_H = 153.07;
// Client card was 340x214 CSS px; everything scales by this factor.
const S = CR80_W / 340;

const C_NAVY = "#16284A";
const C_NAVY_2 = "#1B355E";
const C_TEAL = "#0E5D4D";
const C_GOLD = "#C9A227";
const C_GOLD_SOFT = "#E4C568";
const C_GOLD_MID = "#D9B45A";
const C_GOLD_LIGHT = "#F2DEA0";
const C_GOLD_DARK = "#8F6B1C";
const C_IVORY = "#F7F4EA";
const C_INK = "#23344E";
const C_INK_SOFT = "#4A5B74";

/** Deterministic serial number: {prefix}-{year}-{digits from the membership ID}. */
async function serialOfPdf(
  membershipId: string,
  issuedAt: string | Date | null | undefined
): Promise<string> {
  const prefix = await getSerialPrefix();
  const digits = (membershipId.match(/\d+/g) ?? []).join("").slice(0, 6);
  const year = issuedAt ? new Date(issuedAt).getFullYear() : new Date().getFullYear();
  return `${prefix}-${year}-${(digits || "0001").padStart(4, "0")}`;
}

const MONO_FONT = "Courier";
const MONO_FONT_BOLD = "Courier-Bold";

let warnedMissingPortalBaseUrl = false;

/** Base URL embedded in the verification QR; defaults to localhost in dev. */
function portalBaseUrl(): string {
  const base = process.env.PORTAL_BASE_URL;
  if (!base && !warnedMissingPortalBaseUrl) {
    warnedMissingPortalBaseUrl = true;
    log.warn("PORTAL_BASE_URL not set — verification QRs will point at localhost");
  }
  return base || `http://localhost:${process.env.PORT || 3000}`;
}

/** px (client design) -> pt (pdfkit). */
const pt = (px: number) => px * 0.75;
const px = (v: number) => v * S;

let cachedLogoWhite: Buffer | null | undefined;
let cachedLogoVertical: Buffer | null | undefined;

function loadLogo(
  file: "logo-horizontal-compact-white.png" | "logo-vertical-white.png"
): Buffer | null {
  const cache = file === "logo-horizontal-compact-white.png" ? cachedLogoWhite : cachedLogoVertical;
  if (cache !== undefined) return cache;
  try {
    const logoPath = path.join(MSAP_ASSETS_DIR, file);
    const buffer = fs.readFileSync(logoPath);
    if (file === "logo-horizontal-compact-white.png") cachedLogoWhite = buffer;
    else cachedLogoVertical = buffer;
    return buffer;
  } catch {
    if (file === "logo-horizontal-compact-white.png") cachedLogoWhite = null;
    else cachedLogoVertical = null;
    return null;
  }
}

/**
 * True for hostnames that could reach internal infrastructure (SSRF guard).
 * Blocks literal IP literals in private/loopback/link-local/documentation
 * ranges and ambiguous localhost aliases before any DNS resolution happens.
 */
function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "localhost.localdomain" || h.endsWith(".localhost")) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const octets = ipv4.slice(1).map(Number);
  if (octets.some((o) => o > 255)) return true; // malformed
  const [a, b] = octets;
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    a === 169 && b === 254 ||
    a === 172 && b >= 16 && b <= 31 ||
    a === 192 && b === 168 ||
    a >= 224
  );
}

/** Max bytes we will fetch from a remote image (1 MB) to bound memory. */
const MAX_REMOTE_IMAGE_BYTES = 1_000_000;

/**
 * Fetch an http(s) image or decode a data URL into a Buffer (best effort).
 * Remote fetches are SSRF-guarded: https only (no plaintext http), no
 * private/loopback hosts, and a hard size cap.
 */
async function imageToBuffer(
  src: string | null | undefined
): Promise<Buffer | null> {
  if (!src) return null;
  try {
    if (src.startsWith("data:")) {
      const comma = src.indexOf(",");
      if (comma === -1) return null;
      return Buffer.from(src.slice(comma + 1), "base64");
    }
    if (/^https:\/\//i.test(src)) {
      const url = new URL(src);
      if (isPrivateHost(url.hostname)) return null;
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const contentLength = Number(resp.headers.get("content-length") || "0");
      if (contentLength > MAX_REMOTE_IMAGE_BYTES) return null;
      const reader = resp.body?.getReader();
      if (!reader) return null;
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_REMOTE_IMAGE_BYTES) return null;
        chunks.push(value);
      }
      return Buffer.concat(chunks.map((c) => Buffer.from(c)));
    }
    return null;
  } catch {
    return null;
  }
}

function formatDatePdf(
  d: string | Date | null | undefined,
  monthYear = false
): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(
    "en-GB",
    monthYear
      ? { month: "short", year: "numeric" }
      : { day: "2-digit", month: "short", year: "numeric" }
  );
}

function initialsOf(name: string | null | undefined): string {
  if (!name) return "M";
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "M"
  );
}

/**
 * Render the membership card as a two-page, print-ready CR80 PDF.
 * Page 1 is the front (who the member is), page 2 the back (the single
 * verification QR, terms and the holder's signature). Same layout as the
 * on-screen card in client/src/components/MembershipCard.tsx.
 */
export async function generatePremiumMembershipCardPdf(
  card: MemberCardData
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: [CR80_W, CR80_H],
    margin: 0,
    autoFirstPage: false,
    info: {
      Title: `${await getOrgShortName()} Membership Card - ${card.memberName}`,
      Author: await getOrgFullName(),
      Subject: "Membership Card",
      CreationDate: new Date(),
    },
  });
  // Design units are the client's 340 x 214 px; F() converts sizes too.
  const F = (v: number) => v * S;
  const W = 340;
  const PAD = 18;
  const name = card.memberName || "Member";
  const term = (await getTermDisplayString()).replace(/^TERM\s+/i, "");
  const serial = await serialOfPdf(card.membershipId, card.issuedAt);
  const logo = loadLogo("logo-horizontal-compact-white.png");
  const branding = await getBranding();

  /** Largest size from `sizes` at which `text` fits in `maxLines` lines. */
  const fitSize = (text: string, font: string, width: number, sizes: number[], maxLines: number) => {
    for (const size of sizes) {
      doc.font(font).fontSize(F(size));
      const lineH = doc.currentLineHeight(true);
      if (doc.heightOfString(text, { width: F(width) }) <= lineH * maxLines + 0.5) return size;
    }
    return sizes[sizes.length - 1];
  };
  const text = (
    t: string,
    x: number,
    y: number,
    o: { font?: string; size: number; color: string; opacity?: number; width?: number; align?: "left" | "right" | "center"; spacing?: number; lines?: number }
  ) => {
    doc.font(o.font ?? "Helvetica").fontSize(F(o.size)).fillColor(o.color).fillOpacity(o.opacity ?? 1);
    const lineH = doc.currentLineHeight(true);
    doc.text(t, F(x), F(y), {
      width: o.width ? F(o.width) : undefined,
      align: o.align,
      characterSpacing: o.spacing ? F(o.spacing) : 0,
      lineGap: 0,
      ...(o.lines ? { height: lineH * o.lines + 0.5, ellipsis: true } : { lineBreak: Boolean(o.width) }),
    });
    doc.fillOpacity(1);
  };
  const label = (t: string, x: number, y: number, color: string, width?: number, align?: "left" | "right") =>
    text(t.toUpperCase(), x, y, { font: "Helvetica-Bold", size: 5.6, color, opacity: 0.75, spacing: 0.9, width, align });

  // ======================= FRONT =======================
  doc.addPage();
  doc.save().roundedRect(0, 0, CR80_W, CR80_H, F(14)).clip();
  const bg = doc.linearGradient(0, 0, CR80_W, CR80_H);
  bg.stop(0, "#0B1730").stop(0.55, "#14284A").stop(1, "#0F4A40");
  doc.rect(0, 0, CR80_W, CR80_H).fill(bg);
  // Single fine gold frame.
  // Faint emblem behind the identity block.
  const emblem = loadLogo("logo-vertical-white.png");
  if (emblem) doc.save().opacity(0.05).image(emblem, F(232), F(60), { width: F(110) }).restore();
  doc.roundedRect(F(7), F(7), F(W - 14), F(214 - 14), F(9)).lineWidth(0.5).strokeColor(C_GOLD_SOFT).strokeOpacity(0.45).stroke();
  doc.strokeOpacity(1);

  if (logo) doc.image(logo, F(PAD), F(15), { width: F(84) });
  else text(branding.orgShortName.toUpperCase(), PAD, 18, { font: "Helvetica-Bold", size: 10, color: "#FFFFFF" });
  text("MEMBERSHIP CARD", 150, 16, { font: "Helvetica-Bold", size: 7, color: C_GOLD_SOFT, width: W - PAD - 150, align: "right", spacing: 1.6 });
  text(card.issued ? `Term ${term}` : "Not yet issued", 150, 26, {
    size: 6.5, color: card.issued ? "#FFFFFF" : "#F5C26B", opacity: card.issued ? 0.75 : 1, width: W - PAD - 150, align: "right",
  });
  const rule = doc.linearGradient(F(PAD), 0, F(W - PAD), 0);
  rule.stop(0, C_GOLD_SOFT).stop(1, C_GOLD_SOFT, 0);
  doc.rect(F(PAD), F(43), F(W - PAD * 2), 0.6).fill(rule);

  // Photo.
  const pX = PAD, pY = 54, pW = 66, pH = 84;
  const photo = await imageToBuffer(card.photoUrl);
  doc.save().roundedRect(F(pX), F(pY), F(pW), F(pH), F(6)).clip();
  if (photo) {
    doc.image(photo, F(pX), F(pY), { cover: [F(pW), F(pH)], align: "center", valign: "center" });
  } else {
    doc.rect(F(pX), F(pY), F(pW), F(pH)).fill("#1F3558");
    text(initialsOf(name), pX, pY + pH / 2 - 10, { font: "Helvetica-Bold", size: 20, color: "#FFFFFF", opacity: 0.9, width: pW, align: "center" });
  }
  doc.restore();
  doc.roundedRect(F(pX), F(pY), F(pW), F(pH), F(6)).lineWidth(0.6).strokeColor(C_GOLD_SOFT).stroke();

  // Identity column.
  const iX = 96, iW = W - PAD - iX;
  let y = 52;
  const nameSize = fitSize(name, "Helvetica-Bold", iW, [15, 13.5, 12, 11, 10], 2);
  text(name, iX, y, { font: "Helvetica-Bold", size: nameSize, color: "#FFFFFF", width: iW, lines: 2 });
  doc.font("Helvetica-Bold").fontSize(F(nameSize));
  y += doc.heightOfString(name, { width: F(iW) }) / S + 2;
  text(card.membershipId || "—", iX, y, { font: MONO_FONT_BOLD, size: 8.5, color: C_GOLD_SOFT, spacing: 0.4 });
  y += 15;
  const inst = card.institution || "—";
  label("Institution", iX, y, "#FFFFFF");
  const instSize = fitSize(inst, "Helvetica-Bold", iW, [8, 7.2, 6.6], 2);
  text(inst, iX, y + 7, { font: "Helvetica-Bold", size: instSize, color: "#FFFFFF", width: iW, lines: 2 });
  doc.font("Helvetica-Bold").fontSize(F(instSize));
  y += 7 + doc.heightOfString(inst, { width: F(iW) }) / S + 5;
  const colW = iW / 2 - 5;
  const programme = [card.discipline, card.graduationYear ? String(card.graduationYear) : card.yearOfStudy].filter(Boolean).join(" · ") || "—";
  label("Local council", iX, y, "#FFFFFF", colW);
  text(card.localCouncil || "—", iX, y + 7, { font: "Helvetica-Bold", size: 7.2, color: "#FFFFFF", width: colW, lines: 2 });
  label("Programme", iX + colW + 10, y, "#FFFFFF", colW);
  text(programme, iX + colW + 10, y + 7, { font: "Helvetica-Bold", size: 7.2, color: "#FFFFFF", width: colW, lines: 2 });

  // Footer: validity (left) and National President (right).
  label("Valid until", PAD, 176, "#FFFFFF");
  text(formatDatePdf(card.expiresAt), PAD, 184, { font: "Helvetica-Bold", size: 10, color: C_GOLD_SOFT });
  const sX = 210, sW = W - PAD - sX;
  const presSig = card.president.signatureUrl ? await imageToBuffer(card.president.signatureUrl) : null;
  if (presSig) {
    doc.image(presSig, F(sX), F(166), { fit: [F(sW), F(18)], align: "center", valign: "bottom" });
  } else {
    text(card.president.name, sX, 172, { font: "Helvetica-Oblique", size: 8, color: "#FFFFFF", opacity: 0.85, width: sW, align: "center" });
  }
  doc.rect(F(sX), F(186), F(sW), 0.5).fill(C_GOLD_SOFT);
  text(presSig ? `${card.president.name}, ${card.president.title}` : card.president.title, sX - 30, 189, {
    size: 5.8, color: "#FFFFFF", opacity: 0.75, width: sW + 30, align: "right",
  });
  doc.restore();

  // ======================= BACK =======================
  doc.addPage();
  doc.save().roundedRect(0, 0, CR80_W, CR80_H, F(14)).clip();
  doc.rect(0, 0, CR80_W, CR80_H).fill("#FAF8F3");
  const band = doc.linearGradient(0, 0, CR80_W, 0);
  band.stop(0, "#0B1730").stop(1, "#14284A");
  doc.rect(0, 0, CR80_W, F(30)).fill(band);
  doc.rect(0, F(30), CR80_W, 0.8).fill(C_GOLD);
  text((await getOrgFullName()).toUpperCase(), PAD, 11, { font: "Helvetica-Bold", size: 6.8, color: "#FFFFFF", spacing: 1, width: W - PAD * 2 });

  const lX = PAD, lW = 196;
  text(`The holder is a registered member of ${await getOrgName()}, bound by its Constitution and Bylaws.`, lX, 42, {
    size: 7.4, color: "#1B2B44", width: lW,
  });
  const terms = [
    "Valid only for the named member while membership is active.",
    "Remains the property of the Association. Return it on request.",
    "If lost, email vpm@msapakistan.org for a replacement.",
  ];
  let ty = 64;
  for (const t of terms) {
    text(`•  ${t}`, lX, ty, { size: 6.2, color: "#5A6B82", width: lW });
    ty += 9;
  }
  // Holder signature panel.
  doc.roundedRect(F(lX), F(112), F(150), F(26), F(4)).fill("#FFFFFF");
  doc.roundedRect(F(lX), F(112), F(150), F(26), F(4)).lineWidth(0.4).strokeColor("#D5DBE3").stroke();
  const holderSig =
    card.holderSignature.status === "approved" && card.holderSignature.dataUrl
      ? await imageToBuffer(card.holderSignature.dataUrl)
      : null;
  if (holderSig) doc.image(holderSig, F(lX + 6), F(114), { fit: [F(138), F(20)], align: "center", valign: "center" });
  label("Member's signature", lX, 141, "#6B7A90");

  // The one QR code.
  const qS = 84, qX = W - PAD - qS, qY = 42;
  doc.roundedRect(F(qX - 4), F(qY - 4), F(qS + 8), F(qS + 8), F(6)).fill("#FFFFFF");
  doc.roundedRect(F(qX - 4), F(qY - 4), F(qS + 8), F(qS + 8), F(6)).lineWidth(0.4).strokeColor("#D5DBE3").stroke();
  if (card.verificationToken && card.membershipId) {
    const verifyUrl = `${portalBaseUrl()}/verify?m=${encodeURIComponent(card.membershipId)}&t=${encodeURIComponent(card.verificationToken)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { width: 400, margin: 0, errorCorrectionLevel: "M", color: { dark: C_NAVY, light: "#FFFFFF" } });
    doc.image(qrBuf, F(qX), F(qY), { width: F(qS), height: F(qS) });
    text("Scan to verify", qX - 4, qY + qS + 8, { font: "Helvetica-Bold", size: 6.4, color: "#1B2B44", width: qS + 8, align: "center" });
  } else {
    text("QR code appears once the card is issued", qX + 4, qY + qS / 2 - 8, { size: 6.2, color: "#6B7A90", width: qS - 8, align: "center" });
  }

  doc.rect(0, F(178), CR80_W, 0.4).fill("#E3E8EE");
  text(card.issued ? `Issued ${formatDatePdf(card.issuedAt)}   ·   Serial ${serial}` : "Not yet issued", PAD, 190, { size: 6.4, color: "#5A6B82" });
  text("msapakistan.org", 200, 190, { font: "Helvetica-Bold", size: 7, color: C_NAVY, width: W - PAD - 200, align: "right" });
  doc.restore();

  // ---------- Buffer ----------
  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => chunks.push(chunk));
  return new Promise((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

/**
 * Generate certificate PDF
 */
export async function generateCertificate(
  memberId: number,
  context: CertificateContext
): Promise<{ url: string; key: string }> {
  const doc = new PDFDocument({
    size: "A4",
    margin: 50,
  });

  // Certificate header
  doc.fontSize(24).font("Helvetica-Bold").text("CERTIFICATE", { align: "center" });
  doc.fontSize(14).font("Helvetica").text("of " + context.certificateType, { align: "center" });
  doc.moveDown(2);

  // Certificate body
  doc.fontSize(12).font("Helvetica").text("This certifies that");
  doc.moveDown();

  doc.fontSize(16).font("Helvetica-Bold").text(context.memberName, { align: "center" });
  doc.moveDown();

  doc.fontSize(12).font("Helvetica").text("has successfully completed");
  doc.moveDown();

  doc.fontSize(14).font("Helvetica-Bold").text(context.achievementTitle, { align: "center" });
  doc.moveDown(2);

  doc.fontSize(11).font("Helvetica").text(`Date: ${context.issueDate.toLocaleDateString()}`, {
    align: "center",
  });
  doc.moveDown(2);

  doc.text("Authorized by:");
  doc.moveDown();
  doc.text(context.presidentName || `${await getOrgName()}`);

  // Convert to buffer
  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => chunks.push(chunk));

  return new Promise((resolve, reject) => {
    doc.on("end", async () => {
      const buffer = Buffer.concat(chunks);
      const key = `certificates/${memberId}-${Date.now()}.pdf`;

      try {
        const result = await storagePut(key, buffer, "application/pdf");
        resolve(result);
      } catch (error) {
        reject(error);
      }
    });

    doc.on("error", reject);
    doc.end();
  });
}
