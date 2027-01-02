import { storagePut } from "../storage";
import { randomBytes } from "node:crypto";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { Readable } from "stream";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { MemberCardData } from "./memberAccountService";
import { cardRosette, GOLD as SEAL_GOLD, GOLD_SEAL, goldSeal, MICROTEXT_ROWS, microtextOf, ownMicrotext, ROSETTE_AT, SEAL, SEAL_LETTER_SIZE, sealLetters, sealRosette } from "@shared/cardSecurity";
import { BACK, BACK_TERMS, CARD_PATHS, DETAILS, EMBLEM_AT, nameSize, PHOTO, programmeOf, QR, SIGN, STATUS, VALID, valueSize } from "@shared/cardLayout";
import { EMBLEM_BOX, EMBLEM_PATHS } from "@shared/letterArt";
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

/** Options of a PDF that opens and prints for anyone, but refuses changes. The password is thrown away. */
export const lockedPdf = () => ({
  pdfVersion: "1.7" as const, ownerPassword: randomBytes(24).toString("hex"),
  permissions: { printing: "highResolution" as const, modifying: false, copying: true, annotating: false, fillingForms: false, contentAccessibility: true, documentAssembly: false },
});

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
    // Editors refuse to change an issued card. Anyone can still open and print it.
    ...(card.issued ? lockedPdf() : {}),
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
  const GOLD = "#D4AF37", INK = "#2A3A52", MUTED = "#5F6F86";
  const name = card.memberName || "Member";
  const logo = loadLogo("logo-horizontal-compact-white.png");
  // The same type as on the screen.
  for (const [key, file, plain] of [["card", "Regular", "Helvetica"], ["cardBold", "Bold", "cardBold"], ["cardHead", "ExtraBold", "cardBold"], ["cardItalic", "Italic", "Helvetica-Oblique"]]) {
    const found = path.join(MSAP_ASSETS_DIR, "letter-fonts", `Montserrat-${file}.ttf`);
    doc.registerFont(key, fs.existsSync(found) ? found : plain);
  }
  const orgName = await getOrgName();

  const text = (
    t: string,
    x: number,
    y: number,
    o: { font?: string; size: number; color: string; opacity?: number; width?: number; align?: "left" | "right" | "center"; spacing?: number; lines?: number }
  ) => {
    doc.font(o.font ?? "card").fontSize(F(o.size)).fillColor(o.color).fillOpacity(o.opacity ?? 1);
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
  const label = (t: string, x: number, y: number, color = MUTED, width?: number, align?: "left" | "right" | "center", size = 5.8, spacing = 1.1) =>
    text(t.toUpperCase(), x, y, { font: "cardBold", size, color, spacing, width, align });
  const shape = (d: string, fill: "navy" | "green") => {
    const g =
      fill === "navy"
        ? doc.linearGradient(0, 0, CR80_W, 0).stop(0, NAVY_DEEP).stop(1, NAVY)
        : doc.linearGradient(F(140), 0, CR80_W, 0).stop(0, GREEN, 0).stop(0.5, GREEN).stop(1, GREEN_LIGHT);
    doc.save().scale(S).path(d).fill(g).restore();
  };
  const own = microtextOf(name, card.membershipId || "");
  /** A line of the member's repeated name and ID, stretched to exactly `width`. */
  const microLine = (x: number, y: number, width: number, size: number, opacity: number) => {
    const t = ownMicrotext(own, width, size);
    doc.font("cardBold").fontSize(F(size)).fillColor(NAVY).fillOpacity(opacity);
    const spacing = (F(width) - doc.widthOfString(t)) / t.length;
    doc.text(t, F(x), F(y), { lineBreak: false, characterSpacing: spacing });
    doc.fillOpacity(1);
  };
  const seal = (color: string, opacity: number, shift = 0) => {
    doc.save().scale(S).translate(shift, shift).strokeColor(color).strokeOpacity(opacity);
    doc.circle(SEAL.x, SEAL.y, SEAL.r).lineWidth(0.4).stroke();
    doc.circle(SEAL.x, SEAL.y, SEAL.r * 0.71).lineWidth(0.25).stroke();
    for (const d of sealRosette()) doc.path(d).lineWidth(0.28).stroke();
    doc.font("cardBold").fontSize(SEAL_LETTER_SIZE).fillColor(color).fillOpacity(opacity);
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
    cardRosette(card.membershipId, ROSETTE_AT.x, ROSETTE_AT.y, ROSETTE_AT.r).forEach((d, i) => doc.save().scale(S).path(d).lineWidth(0.3).strokeColor(i ? GREEN : NAVY).strokeOpacity(0.16).stroke().restore());
    for (const row of MICROTEXT_ROWS) microLine(0, row - 1.6, W, 2.1, 0.1);
    doc.save().scale(S).translate(EMBLEM_AT.x, EMBLEM_AT.y).scale(EMBLEM_AT.w / EMBLEM_BOX.w).translate(-EMBLEM_BOX.x, -EMBLEM_BOX.y).fillOpacity(0.055);
    for (const d of EMBLEM_PATHS) doc.path(d).fill(NAVY);
    doc.restore().fillOpacity(1);
    shape(CARD_PATHS.headerNavy, "navy");
    shape(CARD_PATHS.headerGreen, "green");
    doc.save().scale(S).path(CARD_PATHS.headerNavy)
      .fill(doc.linearGradient(0, 0, W, 44).stop(0, "#FFFFFF", 0).stop(0.5, "#FFFFFF", 0.1).stop(1, "#FFFFFF", 0)).restore();
    doc.save().scale(S).path(CARD_PATHS.headerGold).lineWidth(1.1)
      .strokeColor(doc.linearGradient(0, 0, W, 0).stop(0, "#B8922A").stop(0.5, "#F3D77A").stop(1, GOLD)).stroke().restore();
    if (footer === "band") {
      shape(CARD_PATHS.bandNavy, "navy");
      shape(CARD_PATHS.bandGreen, "green");
    } else {
      shape(CARD_PATHS.edgeNavy, "navy");
      shape(CARD_PATHS.edgeGreen, "green");
    }
    if (logo) doc.image(logo, F(PAD), F(9), { width: F(92) });
    else text(orgName.toUpperCase(), PAD, 14, { font: "cardBold", size: 10, color: "#FFFFFF" });
  };

  // ======================= FRONT =======================
  page("corner");
  // Only a card that isn't issued yet gets a marker; no term on the card.
  if (!card.issued) {
    const pill = "NOT YET ISSUED";
    doc.font("cardBold").fontSize(F(6.5));
    const pillW = doc.widthOfString(pill, { characterSpacing: F(0.6) }) / S + 18;
    doc.roundedRect(F(W - PAD - pillW), F(7), F(pillW), F(13), F(6.5)).fillOpacity(0.35).fill(NAVY_DEEP).fillOpacity(1);
    doc.roundedRect(F(W - PAD - pillW), F(7), F(pillW), F(13), F(6.5)).lineWidth(0.7).strokeColor(GOLD).stroke();
    text(pill, W - PAD - pillW, 9.3, { font: "cardBold", size: 6.5, color: GOLD, width: pillW, align: "center", spacing: 0.6 });
  } else {
    text("MEMBERSHIP CARD", W - PAD - 130, 9.5, { font: "cardBold", size: 7, color: "#FFFFFF", width: 131.3, align: "right", spacing: 1.3 });
  }

  // Photo.
  const { x: pX, y: pY, w: pW, h: pH } = PHOTO;
  const photo = await imageToBuffer(card.photoUrl);
  doc.save().roundedRect(F(pX), F(pY), F(pW), F(pH), F(8)).clip();
  if (photo) {
    doc.image(photo, F(pX), F(pY), { cover: [F(pW), F(pH)], align: "center", valign: "center" });
  } else {
    doc.rect(F(pX), F(pY), F(pW), F(pH)).fill(doc.linearGradient(F(pX), F(pY), F(pX + pW), F(pY + pH)).stop(0, "#E8EDF4").stop(1, "#D6DEE9"));
    text(initialsOf(name), pX, pY + pH / 2 - 11, { font: "cardBold", size: 22, color: NAVY, width: pW, align: "center" });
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
  doc.roundedRect(F(pX), F(STATUS.y), F(pW), F(STATUS.h), F(5)).fill(active ? GREEN : MUTED);
  text(active ? "ACTIVE MEMBER" : String(card.status || "Pending").toUpperCase(), pX, STATUS.y + 1.8, {
    font: "cardBold", size: 5.4, color: "#FFFFFF", width: pW, align: "center", spacing: 0.5,
  });

  // Identity.
  const { x: iX, w: iW } = DETAILS;
  let y = DETAILS.y;
  /** Writes wrapped text and returns its height; the line height is the screen's 1.15. */
  const block = (t: string, x: number, top: number, font: string, size: number, color: string, width: number) => {
    doc.font(font).fontSize(F(size));
    const natural = doc.currentLineHeight(true), lineGap = F(size * 1.15) - natural;
    doc.fillColor(color).fillOpacity(1).text(t, F(x), F(top) + lineGap / 2, { width: F(width), lineGap });
    return doc.heightOfString(t, { width: F(width), lineGap }) / S;
  };
  // A name the screen fits on one line stays on one line here too.
  let size = nameSize(name);
  if (name.length <= 30) while (size > 9 && doc.font("cardHead").fontSize(F(size)).widthOfString(name) > F(iW) - 1) size -= 0.5;
  y += block(name, iX, y, "cardHead", size, NAVY, iW) + 2;
  text(card.membershipId || "—", iX, y, { font: "cardBold", size: 9.5, color: GREEN, spacing: 0.4 });
  y += 9.5 * 1.22 + 5;
  for (const [title, value] of [["Institution", card.institution || "—"], ["Programme", programmeOf(card)], ["Local council", card.localCouncil || "—"]]) {
    microLine(iX, y - 1, iW, 1.9, 0.7);
    y += 0.6 + DETAILS.gap / 2;
    label(title, iX, y + 1.6, MUTED, undefined, undefined, 5.4, 0.6);
    y += block(value, iX + DETAILS.labels, y, "cardBold", valueSize(value), NAVY, iW - DETAILS.labels) + DETAILS.gap / 2;
  }

  // Member's signature, valid until, issuing authority. Both signatures get the same box.
  const signature = async (x: number, title: string, src: string | null) => {
    const image = src ? await imageToBuffer(src) : null;
    if (image) doc.image(image, F(x + (SIGN.w - SIGN.box.w) / 2), F(SIGN.line - SIGN.box.h - 1), { fit: [F(SIGN.box.w), F(SIGN.box.h)], align: "center", valign: "center" });
    // No signature yet: only the line shows, never a typed name.
    microLine(x, SIGN.line, SIGN.w, 2.3, 0.85);
    label(title, x, SIGN.label, NAVY, SIGN.w, "center", 5.8, 0.7);
  };
  await signature(SIGN.left, "Member's signature", card.holderSignature.status === "approved" ? card.holderSignature.dataUrl : null);
  label("Valid until", VALID.x, VALID.y, NAVY, VALID.w, "center");
  text(formatDatePdf(card.expiresAt), VALID.x, VALID.y + 9, { font: "cardHead", size: 10, color: NAVY, width: VALID.w, align: "center" });
  await signature(SIGN.right, "Issuing authority", card.president.signatureUrl);
  doc.restore();

  // ======================= BACK =======================
  page("band");
  doc.rect(F(PAD + 102), F(14), 0.55, F(18)).fillOpacity(0.45).fill("#FFFFFF").fillOpacity(1);
  text("MEMBERSHIP VERIFICATION", PAD + 112, 18.5, { font: "cardBold", size: 8.5, color: "#FFFFFF", spacing: 1 });

  doc.font("card").fontSize(F(7.6)).fillColor(NAVY).text(`The holder is a registered member of ${orgName}, bound by its Constitution and Bylaws.`, F(BACK.x), F(BACK.statement), { width: F(BACK.w), lineGap: F(1) });
  label("Membership ID", BACK.x, BACK.id);
  text(card.membershipId || "—", BACK.x, BACK.id + 8, { font: "cardHead", size: 11, color: NAVY });
  label("Issued", BACK.x, BACK.dates);
  text(card.issued ? formatDatePdf(card.issuedAt) : "Not yet issued", BACK.x, BACK.dates + 8, { font: "cardHead", size: 9, color: NAVY });
  // The gold seal, with the member's ID on its rim.
  const gold = goldSeal(card.membershipId), { x: gX, y: gY, r: gR } = GOLD_SEAL, gK = gold.emblem / EMBLEM_BOX.w;
  doc.save().scale(S);
  doc.path(gold.edge).fill(doc.linearGradient(gX - gR, gY - gR, gX + gR, gY + gR).stop(0, SEAL_GOLD.light).stop(0.35, SEAL_GOLD.mid).stop(0.55, SEAL_GOLD.light).stop(1, SEAL_GOLD.dark));
  doc.lineWidth(0.3).circle(gX, gY, gR * 0.9).fillAndStroke(SEAL_GOLD.paper, SEAL_GOLD.dark);
  doc.circle(gX, gY, gR * 0.64).stroke(SEAL_GOLD.dark);
  doc.path(gold.pattern).lineWidth(0.16).stroke(SEAL_GOLD.mid);
  doc.font("cardBold").fontSize(gold.size).fillColor(SEAL_GOLD.ink);
  for (const l of gold.letters) {
    doc.save().translate(l.x, l.y).rotate(l.turn);
    doc.text(l.ch, -doc.widthOfString(l.ch) / 2, gold.size * 0.35, { lineBreak: false, baseline: "alphabetic" });
    doc.restore();
  }
  doc.translate(gX - gold.emblem / 2, gY - (EMBLEM_BOX.h * gK) / 2).scale(gK).translate(-EMBLEM_BOX.x, -EMBLEM_BOX.y);
  for (const d of EMBLEM_PATHS) doc.path(d).fill(SEAL_GOLD.dark);
  doc.restore();
  label("Valid until", BACK.x + BACK.second, BACK.dates);
  text(formatDatePdf(card.expiresAt), BACK.x + BACK.second, BACK.dates + 8, { font: "cardHead", size: 9, color: NAVY });
  BACK_TERMS.forEach((t, i) => {
    const top = BACK.terms + i * BACK.step;
    doc.circle(F(BACK.x + 1.7), F(top + BACK.step / 2), F(1.7)).fill(GREEN);
    text(t, BACK.x + 8.4, top + 1.7, { size: 6.8, color: INK });
  });

  // The one QR code.
  const qS = QR.size, qX = QR.x, qY = QR.y, quiet = (QR.size - QR.code) / 2;
  doc.roundedRect(F(qX), F(qY), F(qS), F(qS), F(7)).fill("#FFFFFF");
  doc.roundedRect(F(qX), F(qY), F(qS), F(qS), F(7)).lineWidth(0.7).strokeColor(NAVY).stroke();
  // Gold corner marks around the QR frame.
  for (const [cx, cy, dx, dy] of [[qX - 3, qY - 3, 1, 1], [qX + qS + 3, qY - 3, -1, 1], [qX - 3, qY + qS + 3, 1, -1], [qX + qS + 3, qY + qS + 3, -1, -1]]) {
    doc.save().scale(S).moveTo(cx, cy + 10 * dy).lineTo(cx, cy).lineTo(cx + 10 * dx, cy)
      .lineWidth(1.6).strokeColor(GOLD).stroke().restore();
  }
  if (card.verificationToken && card.membershipId) {
    const verifyUrl = `${portalBaseUrl()}/verify?m=${encodeURIComponent(card.membershipId)}&t=${encodeURIComponent(card.verificationToken)}`;
    // Drawn as shapes, so that it stays sharp at any zoom.
    const code = QRCode.create(verifyUrl, { errorCorrectionLevel: "M" }).modules, m = QR.code / code.size;
    for (let r = 0; r < code.size; r++) for (let c = 0; c < code.size; c++) {
      if (!code.get(r, c)) continue;
      const from = c;
      while (c + 1 < code.size && code.get(r, c + 1)) c++;
      doc.rect(F(qX + quiet + from * m), F(qY + quiet + r * m), F((c - from + 1) * m), F(m * 1.02));
    }
    doc.fill(NAVY_DEEP);
    text("Scan to verify", qX, qY + qS + 6, { font: "cardBold", size: 7, color: NAVY, width: qS, align: "center" });
  } else {
    text("QR code appears once the card is issued", qX + 6, qY + qS / 2 - 8, { size: 6, color: MUTED, width: qS - 12, align: "center" });
  }

  text("msapakistan.org", PAD, 198, { font: "cardBold", size: 8, color: "#FFFFFF" });
  text("Medical Students Nationwide", 180, 199, { font: "cardItalic", size: 7, color: "#FFFFFF", opacity: 0.9, width: W - PAD - 180, align: "right" });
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
  const rows: Array<[string, string]> = [
    ["Membership ID:", card.membershipId || "—"],
    ["Institution:", card.institution || "—"],
    ["Programme:", card.discipline || "—"],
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
