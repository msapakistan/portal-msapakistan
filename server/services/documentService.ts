import { storagePut } from "../storage";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { Readable } from "stream";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { MemberCardData } from "./memberAccountService";
import { MICROTEXT_ROWS, SEAL, SEAL_LETTER_SIZE, microtext, sealLetters, sealRosette } from "@shared/cardSecurity";
import { getBranding, getOrgName, getOrgFullName, getOrgShortName, getPresidentName } from "../config/branding";
import { getTermDisplayString } from "../config/termService";
import { childLogger } from "../_core/logger";

const log = childLogger("CardPdf");

/**
 * Directory of this module, independent of the process working directory.
 * The logo PNGs live in client/src/assets/msap/; a build copies them next to
 * the bundle (dist/msap-assets), where the source tree may not exist.
 */
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const BUILT_ASSETS_DIR = path.join(MODULE_DIR, "msap-assets");
export const MSAP_ASSETS_DIR = fs.existsSync(BUILT_ASSETS_DIR)
  ? BUILT_ASSETS_DIR
  : path.resolve(MODULE_DIR, "..", "..", "client", "src", "assets", "msap");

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

const MONO_FONT = "Courier";
const MONO_FONT_BOLD = "Courier-Bold";

let warnedMissingPortalBaseUrl = false;

/** Base URL embedded in the verification QR; defaults to localhost in dev. */
export function portalBaseUrl(): string {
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

export function formatDatePdf(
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
 * Render the membership card as a two-page, print-ready CR80 PDF in the
 * approved design: white card, curved navy header with a green sweep and a
 * gold hairline. Page 1 is the front (who the member is), page 2 the back
 * (the single verification QR, terms, issue date and membership ID). Same layout
 * and shapes as client/src/components/MembershipCard.tsx.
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
  const PAD = 16;
  const NAVY_DEEP = "#0B1E3F", NAVY = "#13294B", GREEN = "#0E8A5F", GREEN_LIGHT = "#14A86F";
  const GOLD = "#D4AF37", INK = "#2A3A52", MUTED = "#5F6F86", LINE_DARK = "#B8C2D0";
  const HEADER = {
    navy: "M0 0 H340 V30 C270 36 170 44 0 42 Z",
    green: "M150 42 C230 41 290 32 340 18 V30 C270 36 210 42 150 42 Z",
    gold: "M0 43.5 C170 45.5 270 37.5 340 31.5",
  };
  const FOOT = {
    bandNavy: "M0 188 C120 186 240 182 340 166 V214 H0 Z",
    bandGreen: "M150 186 C230 184 300 176 340 164 V174 C290 184 220 188 150 188 Z",
  };
  const name = card.memberName || "Member";
  const logo = loadLogo("logo-horizontal-compact-white.png");
  let watermark: Buffer | null = null;
  try {
    watermark = fs.readFileSync(path.join(MSAP_ASSETS_DIR, "logo-vertical-colored.png"));
  } catch {
    watermark = null;
  }
  const orgName = await getOrgName();

  /** Largest size from `sizes` at which `t` fits in `maxLines` lines. */
  const fitSize = (t: string, font: string, width: number, sizes: number[], maxLines: number) => {
    for (const size of sizes) {
      doc.font(font).fontSize(F(size));
      if (doc.heightOfString(t, { width: F(width) }) <= doc.currentLineHeight(true) * maxLines + 0.5) return size;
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
  const label = (t: string, x: number, y: number, color = MUTED, width?: number, align?: "left" | "right" | "center") =>
    text(t.toUpperCase(), x, y, { font: "Helvetica", size: 5.6, color, spacing: 1.1, width, align });
  const vline = (x: number, y: number, h: number) => doc.rect(F(x), F(y), 0.55, F(h)).fill(LINE_DARK);
  const shape = (d: string, fill: "navy" | "green") => {
    const g =
      fill === "navy"
        ? doc.linearGradient(0, 0, CR80_W, 0).stop(0, NAVY_DEEP).stop(1, NAVY)
        : doc.linearGradient(F(140), 0, CR80_W, 0).stop(0, GREEN, 0).stop(0.5, GREEN).stop(1, GREEN_LIGHT);
    doc.save().scale(S).path(d).fill(g).restore();
  };
  /** A line of the repeated organisation name, stretched to exactly `width`. */
  const microLine = (x: number, y: number, width: number, size: number, opacity: number) => {
    const t = microtext(width, size);
    doc.font("Helvetica-Bold").fontSize(F(size)).fillColor(NAVY).fillOpacity(opacity);
    const spacing = (F(width) - doc.widthOfString(t)) / t.length;
    doc.text(t, F(x), F(y), { lineBreak: false, characterSpacing: spacing });
    doc.fillOpacity(1);
  };
  const seal = (color: string, opacity: number, shift = 0) => {
    doc.save().scale(S).translate(shift, shift).strokeColor(color).strokeOpacity(opacity);
    doc.circle(SEAL.x, SEAL.y, SEAL.r).lineWidth(0.4).stroke();
    doc.circle(SEAL.x, SEAL.y, SEAL.r * 0.71).lineWidth(0.25).stroke();
    for (const d of sealRosette()) doc.path(d).lineWidth(0.28).stroke();
    doc.font("Helvetica-Bold").fontSize(SEAL_LETTER_SIZE).fillColor(color).fillOpacity(opacity);
    for (const l of sealLetters()) {
      doc.save().translate(l.x, l.y).rotate(l.turn);
      doc.text(l.ch, -doc.widthOfString(l.ch) / 2, -SEAL_LETTER_SIZE * 0.36, { lineBreak: false });
      doc.restore();
    }
    doc.restore().strokeOpacity(1).fillOpacity(1);
  };
  const waves = (color: (family: number) => string, opacity: number) => {
    for (let family = 0; family < 2; family++) {
      for (let gy = 46; gy <= 200; gy += 7) {
        const amp = 2.6, step = 17, shift = family === 0 ? 0 : step / 2;
        let sign = family === 0 ? 1 : -1;
        doc.save().scale(S).moveTo(-shift, gy);
        for (let gx = -shift; gx < W + step; gx += step) {
          doc.quadraticCurveTo(gx + step / 2, gy + amp * sign, gx + step, gy);
          sign = -sign;
        }
        doc.lineWidth(0.45).strokeColor(color(family)).strokeOpacity(opacity).stroke().strokeOpacity(1).restore();
      }
    }
  };
  const page = (footer: "corner" | "band") => {
    doc.addPage();
    doc.save().roundedRect(0, 0, CR80_W, CR80_H, F(14)).clip();
    doc.rect(0, 0, CR80_W, CR80_H).fill(
      doc.radialGradient(F(61), F(75), 0, F(61), F(75), F(260)).stop(0, "#FFFFFF").stop(1, "#E9EEF5")
    );
    // Security print: fine interlaced wave lines (same generator as the client).
    waves((family) => (family ? GREEN : NAVY), 0.055);
    for (const row of MICROTEXT_ROWS) microLine(0, row - 1.6, W, 2.1, 0.1);
    if (watermark) doc.save().opacity(0.05).image(watermark, F(190), F(52), { width: F(120) }).restore();
    shape(HEADER.navy, "navy");
    shape(HEADER.green, "green");
    doc.save().scale(S).path(HEADER.navy)
      .fill(doc.linearGradient(0, 0, W, 44).stop(0, "#FFFFFF", 0).stop(0.5, "#FFFFFF", 0.1).stop(1, "#FFFFFF", 0)).restore();
    doc.save().scale(S).path(HEADER.gold).lineWidth(1.1)
      .strokeColor(doc.linearGradient(0, 0, W, 0).stop(0, "#B8922A").stop(0.5, "#F3D77A").stop(1, GOLD)).stroke().restore();
    if (footer === "band") {
      shape(FOOT.bandNavy, "navy");
      shape(FOOT.bandGreen, "green");
    }
    if (logo) doc.image(logo, F(PAD), F(9), { width: F(92) });
    else text(orgName.toUpperCase(), PAD, 14, { font: "Helvetica-Bold", size: 10, color: "#FFFFFF" });
  };

  // ======================= FRONT =======================
  page("corner");
  // Only a card that isn't issued yet gets a marker; no term on the card.
  if (!card.issued) {
    const pill = "NOT YET ISSUED";
    doc.font("Helvetica-Bold").fontSize(F(7));
    const pillW = doc.widthOfString(pill, { characterSpacing: F(0.6) }) / S + 18;
    doc.roundedRect(F(W - PAD - pillW), F(10), F(pillW), F(15), F(7.5)).fillOpacity(0.35).fill(NAVY_DEEP).fillOpacity(1);
    doc.roundedRect(F(W - PAD - pillW), F(10), F(pillW), F(15), F(7.5)).lineWidth(0.7).strokeColor(GOLD).stroke();
    text(pill, W - PAD - pillW, 14, { font: "Helvetica-Bold", size: 7, color: GOLD, width: pillW, align: "center", spacing: 0.6 });
  }

  // Photo.
  const pX = PAD, pY = 54, pW = 62, pH = 78;
  const photo = await imageToBuffer(card.photoUrl);
  doc.save().roundedRect(F(pX), F(pY), F(pW), F(pH), F(8)).clip();
  if (photo) {
    doc.image(photo, F(pX), F(pY), { cover: [F(pW), F(pH)], align: "center", valign: "center" });
  } else {
    doc.rect(F(pX), F(pY), F(pW), F(pH)).fill(doc.linearGradient(F(pX), F(pY), F(pX + pW), F(pY + pH)).stop(0, "#E8EDF4").stop(1, "#D6DEE9"));
    text(initialsOf(name), pX, pY + pH / 2 - 11, { font: "Helvetica-Bold", size: 22, color: NAVY, width: pW, align: "center" });
  }
  doc.restore();
  doc.roundedRect(F(pX - 1.5), F(pY - 1.5), F(pW + 3), F(pH + 3), F(9)).lineWidth(F(2)).strokeColor("#FFFFFF").stroke();
  doc.roundedRect(F(pX), F(pY), F(pW), F(pH), F(8)).lineWidth(F(1.2)).strokeColor(GOLD).stroke();
  // Security print over the photo's edge: half on the photo, half on the card.
  doc.save().roundedRect(F(pX), F(pY), F(pW), F(pH), F(8)).clip();
  waves(() => "#FFFFFF", 0.16);
  seal(NAVY_DEEP, 0.3);
  seal("#FFFFFF", 0.55, 0.25);
  doc.restore();
  doc.save().rect(F(pX + pW + 2), 0, F(40), CR80_H).clip();
  seal(NAVY, 0.4);
  doc.restore();
  // Membership status under the photo.
  const active = card.status === "Active";
  doc.roundedRect(F(pX), F(138), F(pW), F(10), F(5)).fill(active ? GREEN : MUTED);
  text(active ? "ACTIVE MEMBER" : String(card.status || "Pending").toUpperCase(), pX, 140.6, {
    font: "Helvetica-Bold", size: 5.4, color: "#FFFFFF", width: pW, align: "center", spacing: 0.4,
  });

  // Identity.
  const iX = 92, iW = W - PAD - iX;
  let y = 52;
  // One line where a readable size allows it, like the on-screen card.
  const oneLine = [16, 14, 12.5, 11].find((size) => doc.font("Helvetica-Bold").fontSize(F(size)).widthOfString(name) <= F(iW) - 1);
  const nameSize = oneLine ?? 10;
  text(name, iX, y, { font: "Helvetica-Bold", size: nameSize, color: NAVY, width: iW, lines: 2 });
  doc.font("Helvetica-Bold").fontSize(F(nameSize));
  y += doc.heightOfString(name, { width: F(iW) }) / S + 2;
  text(card.membershipId || "—", iX, y, { font: "Helvetica-Bold", size: 8.5, color: GREEN, spacing: 0.3 });
  y += 15;
  const instW = iW * 0.6 - 10, progX = iX + iW * 0.6 + 2, progW = iW * 0.4 - 2;
  const inst = card.institution || "—";
  const programme = [card.discipline, card.graduationYear ? String(card.graduationYear) : card.yearOfStudy].filter(Boolean).join(" – ") || "—";
  label("Institution", iX, y);
  label("Programme", progX, y);
  const instSize = fitSize(inst, "Helvetica-Bold", instW, [8, 7.2, 6.6], 2);
  text(inst, iX, y + 7.5, { font: "Helvetica-Bold", size: instSize, color: NAVY, width: instW, lines: 2 });
  text(programme, progX, y + 7.5, { font: "Helvetica-Bold", size: 8, color: NAVY, width: progW, lines: 2 });
  doc.font("Helvetica-Bold").fontSize(F(instSize));
  const instH = doc.heightOfString(inst, { width: F(instW) }) / S;
  vline(iX + iW * 0.6 - 4, y, 7.5 + Math.max(instH, 10));
  y += 7.5 + instH + 5;
  label("Local council", iX, y);
  // Stops short of the issuing authority's signature.
  text(card.localCouncil || "—", iX, y + 7.5, { font: "Helvetica-Bold", size: 8, color: NAVY, width: 130, lines: 2 });

  // Footer: member's signature, valid until, issuing authority.
  const holderSig =
    card.holderSignature.status === "approved" && card.holderSignature.dataUrl
      ? await imageToBuffer(card.holderSignature.dataUrl)
      : null;
  if (holderSig) doc.image(holderSig, F(PAD), F(151), { fit: [F(110), F(35)], valign: "bottom" });
  microLine(PAD, 186.4, 112, 2.3, 0.85);
  label("Member's signature", PAD, 190, NAVY);
  vline(140, 172, 22);
  label("Valid until", 141, 172, NAVY, 72, "center");
  text(formatDatePdf(card.expiresAt), 141, 180, { font: "Helvetica-Bold", size: 9.5, color: NAVY, width: 72, align: "center" });
  vline(214, 172, 22);
  const sX = 224, sW = 100;
  const presSig = card.president.signatureUrl ? await imageToBuffer(card.president.signatureUrl) : null;
  if (presSig) doc.image(presSig, F(sX), F(139), { fit: [F(sW), F(47)], align: "center", valign: "bottom" });
  // No signature uploaded: the line stays empty, only the line shows, never a typed name.
  microLine(sX, 186.4, sW, 2.3, 0.85);
  label("Issuing Authority", sX, 190, NAVY, sW, "center");
  doc.restore();

  // ======================= BACK =======================
  page("band");
  doc.rect(F(PAD + 102), F(14), 0.55, F(18)).fillOpacity(0.45).fill("#FFFFFF").fillOpacity(1);
  text("MEMBERSHIP VERIFICATION", PAD + 112, 19, { font: "Helvetica-Bold", size: 8.5, color: "#FFFFFF", spacing: 1 });

  text(`The holder is a registered member of ${orgName}, bound by its Constitution and Bylaws.`, PAD, 54, {
    size: 8, color: NAVY, width: 210,
  });
  doc.rect(F(PAD), F(78), F(30), 0.75).fill(GREEN);
  const terms = [
    "Valid only for the named member while membership is active.",
    `Property of ${orgName}. Return it on request.`,
    "If lost, email vpm@msapakistan.org for a replacement.",
  ];
  let ty = 86;
  for (const t of terms) {
    doc.circle(F(PAD + 4), F(ty + 3.6), F(4)).fill(GREEN);
    doc.save().scale(S).moveTo(PAD + 2.2, ty + 3.7).lineTo(PAD + 3.6, ty + 5).lineTo(PAD + 5.9, ty + 2.4)
      .lineWidth(0.9).strokeColor("#FFFFFF").stroke().restore();
    text(t, PAD + 13, ty + 0.8, { size: 6.6, color: INK, width: 196 });
    doc.font("Helvetica").fontSize(F(6.6));
    ty += Math.max(11, doc.heightOfString(t, { width: F(196) }) / S + 4);
  }

  label("Issued", PAD, 138, NAVY);
  text(card.issued ? formatDatePdf(card.issuedAt) : "Not yet issued", PAD, 146, { font: "Helvetica-Bold", size: 9, color: NAVY });
  vline(100, 139, 20);
  label("Membership ID", 112, 138, NAVY);
  text(card.membershipId || "—", 112, 146, { font: "Helvetica-Bold", size: 9, color: NAVY });

  // The one QR code.
  const qS = 76, qX = W - PAD - qS, qY = 52;
  doc.roundedRect(F(qX), F(qY), F(qS), F(qS), F(6)).fill("#FFFFFF");
  doc.roundedRect(F(qX), F(qY), F(qS), F(qS), F(6)).lineWidth(0.7).strokeColor(NAVY).stroke();
  // Gold corner marks around the QR frame.
  for (const [cx, cy, dx, dy] of [[qX - 3, qY - 3, 1, 1], [qX + qS + 3, qY - 3, -1, 1], [qX - 3, qY + qS + 3, 1, -1], [qX + qS + 3, qY + qS + 3, -1, -1]]) {
    doc.save().scale(S).moveTo(cx, cy + 10 * dy).lineTo(cx, cy).lineTo(cx + 10 * dx, cy)
      .lineWidth(1.6).strokeColor(GOLD).stroke().restore();
  }
  if (card.verificationToken && card.membershipId) {
    const verifyUrl = `${portalBaseUrl()}/verify?m=${encodeURIComponent(card.membershipId)}&t=${encodeURIComponent(card.verificationToken)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { width: 400, margin: 0, errorCorrectionLevel: "M", color: { dark: NAVY_DEEP, light: "#FFFFFF" } });
    doc.image(qrBuf, F(qX + 5), F(qY + 5), { width: F(qS - 10), height: F(qS - 10) });
    text("Scan to verify", qX, qY + qS + 4, { size: 6.6, color: NAVY, width: qS, align: "center" });
  } else {
    text("QR code appears once the card is issued", qX + 6, qY + qS / 2 - 8, { size: 6, color: MUTED, width: qS - 12, align: "center" });
  }

  text("msapakistan.org", PAD, 198, { font: "Helvetica-Bold", size: 8, color: "#FFFFFF" });
  text("Medical Students Nationwide", 180, 199, { font: "Helvetica-Oblique", size: 7, color: "#FFFFFF", opacity: 0.9, width: W - PAD - 180, align: "right" });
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

// ============================================================================
// Membership letter on the official template
// ============================================================================

/**
 * The official letter template for the current term: an A4 page at 300 DPI
 * with the logo, terms, signatures and stamps already printed.
 *
 * It carries real signatures and stamps, so it is NOT kept in git (the
 * repository is public). It lives in the git-ignored .data/templates folder
 * on the server, or wherever MEMBERSHIP_LETTER_TEMPLATE points. A new term
 * only needs a new image there.
 */
const LETTER_TEMPLATE_FILE = "membership-letter-template-2026-27.png";
function loadLetterTemplate(): Buffer | null {
  const candidates = [
    process.env.MEMBERSHIP_LETTER_TEMPLATE,
    path.resolve(MODULE_DIR, "..", "..", ".data", "templates", LETTER_TEMPLATE_FILE),
    path.resolve(process.cwd(), ".data", "templates", LETTER_TEMPLATE_FILE),
  ].filter(Boolean) as string[];
  for (const file of candidates) {
    try {
      return fs.readFileSync(file);
    } catch {
      // try the next location
    }
  }
  return null;
}

/** Reference number printed on the letter, e.g. MSAP/MEM/2026-27/0142. */
export function letterReferenceOf(membershipId: string, term: string, prefix = "MSAP/MEM"): string {
  // MSAP-F2-0047/2026: the member's number comes before the year.
  const groups = membershipId.replace(/\/\d{4}$/, "").match(/\d+/g) ?? [];
  const last = groups[groups.length - 1] ?? "1";
  return `${prefix ? `${prefix}/` : ""}${term.replace(/[–—]/g, "-")}/${last.padStart(4, "0")}`;
}

export class LetterUnavailableError extends Error {}

/**
 * Fonts for the letter. The template is set in Avenir, and the member's name
 * is in calligraphy (ITC Edwardian Script). Both are licensed fonts, so like
 * the template they are not in git: they live in the git-ignored .data/fonts
 * folder (or LETTER_FONT_DIR). Without them the letter falls back to
 * Helvetica rather than failing.
 */
const LETTER_FONTS = {
  text: "AvenirLTStd-Roman.otf",
  bold: "AvenirLTStd-Heavy.otf",
  script: "ITCEDSCR.TTF",
} as const;
export function letterFontDirs(): string[] {
  return [
    process.env.LETTER_FONT_DIR,
    path.resolve(MODULE_DIR, "..", "..", ".data", "fonts"),
    path.resolve(process.cwd(), ".data", "fonts"),
  ].filter(Boolean) as string[];
}
function registerLetterFonts(doc: PDFKit.PDFDocument): { text: string; bold: string; script: string } {
  const dirs = letterFontDirs();
  const out = { text: "Helvetica", bold: "Helvetica-Bold", script: "Helvetica-Bold" };
  for (const key of Object.keys(LETTER_FONTS) as Array<keyof typeof LETTER_FONTS>) {
    for (const dir of dirs) {
      const file = path.join(dir, LETTER_FONTS[key]);
      if (fs.existsSync(file)) {
        doc.registerFont(`letter-${key}`, file);
        out[key] = `letter-${key}`;
        break;
      }
    }
  }
  return out;
}

/**
 * Fill in the official membership letter for one member: date, reference
 * number, name and credentials, plus a verification QR. Positions are in PDF
 * points on the A4 template (595 x 842).
 */
export async function generateTemplateMembershipLetterPdf(card: MemberCardData): Promise<Buffer> {
  const template = loadLetterTemplate();
  if (!template) throw new LetterUnavailableError("Your membership letter is being prepared by the National Office. Please check back soon.");
  if (card.status !== "Active") {
    throw new LetterUnavailableError("The membership letter is available once membership is active.");
  }

  const A4_W = 595.28, A4_H = 841.89;
  const NAVY = "#1B2F5E", MUTED = "#5F6F86", GREEN = "#0E7A55";
  const doc = new PDFDocument({
    size: [A4_W, A4_H],
    margin: 0,
    info: {
      Title: `Membership Letter - ${card.memberName}`,
      Author: await getOrgFullName(),
      Subject: "Membership Letter",
      CreationDate: new Date(),
    },
  });
  doc.image(template, 0, 0, { width: A4_W, height: A4_H });

  const term = (await getTermDisplayString()).replace(/^TERM\s+/i, "");
  const dated = card.issuedAt ?? new Date();

  const F = registerLetterFonts(doc);

  // Dated / Reference no.: the template's own face and size, on the label's baseline.
  doc.font(F.text).fontSize(11).fillColor(NAVY);
  doc.text(formatDatePdf(dated), 186.5, 263.6, { lineBreak: false, baseline: "alphabetic" });
  doc.text(letterReferenceOf(card.membershipId || "", term), 221.5, 276.8, { lineBreak: false, baseline: "alphabetic" });

  // Member's name in calligraphy, centred on the signature-style line.
  const name = card.memberName || "Member";
  const lineX = 151, lineW = 309, lineY = 346.4;
  let nameSize = F.script === F.bold ? 18 : 28;
  doc.font(F.script);
  while (nameSize > 14 && doc.fontSize(nameSize).widthOfString(name) > lineW - 6) nameSize -= 0.5;
  doc.fontSize(nameSize).fillColor(NAVY).text(name, lineX, lineY - 4, {
    width: lineW, align: "center", lineBreak: false, baseline: "alphabetic",
  });

  // Credentials, in the template's body style: bold labels, regular values,
  // the same size and line spacing as the paragraph above.
  const programme =
    [card.discipline, card.yearOfStudy].filter(Boolean).join(" – ") +
    (card.graduationYear ? ` (graduating ${card.graduationYear})` : "");
  const rows: Array<[string, string]> = [
    ["Membership ID:", card.membershipId || "—"],
    ["Institution:", card.institution || "—"],
    ["Programme:", programme || "—"],
    ["Local council:", card.localCouncil || "—"],
    ["Valid until:", formatDatePdf(card.expiresAt)],
  ];
  const labelX = 151, valueX = 232, valueW = 196, size = 10;
  const fits = (v: string) => {
    doc.font(F.text);
    let z = size;
    while (z > 9 && doc.fontSize(z).widthOfString(v) > valueW) z -= 0.25;
    return doc.fontSize(z).widthOfString(v) <= valueW;
  };
  // Keep clear of the Terms paragraph: tighter spacing when a value wraps.
  const lead = rows.some(([, v]) => !fits(v)) ? 11 : 11.8;
  let base = 413;
  for (const [label, value] of rows) {
    doc.font(F.bold).fontSize(size).fillColor(NAVY).text(label, labelX, base, { lineBreak: false, baseline: "alphabetic" });
    doc.font(F.text);
    let vSize = size;
    while (vSize > 9 && doc.fontSize(vSize).widthOfString(value) > valueW) vSize -= 0.25;
    if (doc.fontSize(vSize).widthOfString(value) <= valueW) {
      doc.text(value, valueX, base, { lineBreak: false, baseline: "alphabetic" });
      base += lead;
    } else {
      // Too long for one line: wrap onto a second line, never cut.
      doc.fontSize(9.5).text(value, valueX, base, { width: valueW, lineGap: -1, baseline: "alphabetic" });
      base += lead + 10;
    }
  }

  // Verification QR beside the credentials.
  if (card.verificationToken && card.membershipId) {
    const verifyUrl = `${portalBaseUrl()}/verify?m=${encodeURIComponent(card.membershipId)}&t=${encodeURIComponent(card.verificationToken)}`;
    const qr = await QRCode.toBuffer(verifyUrl, { width: 360, margin: 0, errorCorrectionLevel: "M", color: { dark: "#0B1E3F", light: "#FFFFFF" } });
    const qS = 52, qX = 440, qY = 400;
    doc.roundedRect(qX - 4, qY - 4, qS + 8, qS + 8, 4).lineWidth(0.6).strokeColor("#C9A23A").stroke();
    doc.image(qr, qX, qY, { width: qS, height: qS });
    doc.font(F.text).fontSize(6.8).fillColor(GREEN).text("Scan to verify", qX - 6, qY + qS + 7, { width: qS + 12, align: "center" });
  }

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
