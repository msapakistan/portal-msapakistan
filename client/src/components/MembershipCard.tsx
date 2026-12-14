import type { CSSProperties } from "react";
import { MSAPLogo } from "@/components/MSAPLogo";
import { QRCodeCanvas } from "qrcode.react";

// ============================================================================
// MSA Pakistan — National Membership Card
// Two faces at CR80 proportions (85.60 × 53.98 mm → 340 × 214 px,
// scale 3 = 300 DPI). html2canvas-safe: inline styles only.
// Front: deep navy with one gold frame; who the member is. Back: ivory with
// the single verification QR, terms and the member's signature. Mirrors the
// PDF in server/services/documentService.ts. Long names wrap, never cut.
// ============================================================================

export const CARD_W = 340;
export const CARD_H = 214;
export const CARD_RADIUS = 14;

// ---- Palette ----
const NAVY_DEEP = "#0B1730";
const NAVY = "#14284A";
const TEAL_DEEP = "#0F4A40";
const GOLD = "#E4C568";
const GOLD_DARK = "#C9A227";
const IVORY = "#FAF8F3";
const INK = "#1B2B44";
const MUTED = "#5A6B82";
const LINE = "#D5DBE3";

const FONT = "'Montserrat', ui-sans-serif, system-ui, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

const PAD = 18;

// ============================================================================
// Helpers
// ============================================================================

export function initialsOf(name: string | null | undefined): string {
  if (!name) return "M";
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? "").join("");
}

export function formatDate(
  d: string | Date | null | undefined,
  opts?: Intl.DateTimeFormatOptions
): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", opts ?? { day: "2-digit", month: "short", year: "numeric" });
}

export function serialOf(membershipId: string, issuedAt: string | Date | null | undefined): string {
  const digits = (membershipId.match(/\d+/g) ?? []).join("").slice(0, 6);
  const year = issuedAt ? new Date(issuedAt).getFullYear() : new Date().getFullYear();
  return `MSAP-${year}-${(digits || "0001").padStart(4, "0")}`;
}

export type HolderSignature = {
  dataUrl: string | null;
  status: "none" | "pending" | "approved" | "rejected";
  submittedAt: Date | string | null;
  reviewedAt: Date | string | null;
};

export type CardData = {
  memberName: string;
  membershipId: string;
  institution: string;
  discipline: string;
  yearOfStudy: string;
  localCouncil: string;
  graduationYear: number | null;
  photoUrl: string;
  status: string;
  role: string;
  issued: boolean;
  version: number;
  issuedAt: Date | string | null;
  expiresAt: Date | string | null;
  verificationToken: string | null;
  dataChangedSinceIssuance: boolean;
  reissueRequested: boolean;
  holderSignature: HolderSignature;
  president: { name: string; title: string; signatureUrl: string | null };
  /** Term display string, e.g. "2026–27". Resolved server-side from config. */
  termDisplay?: string;
};

// Shared label style
const labelStyle: CSSProperties = {
  fontSize: 5.6,
  letterSpacing: 0.9,
  textTransform: "uppercase",
  fontWeight: 700,
  lineHeight: 1.2,
  opacity: 0.75,
};

/** Two-line clamp: text wraps instead of being cut off mid-word. */
const clamp2: CSSProperties = {
  display: "-webkit-box",
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  lineHeight: 1.15,
};

/** Pick a size so long text still fits in two lines (same steps as the PDF). */
function sizeFor(text: string, steps: Array<[number, number]>, smallest: number): number {
  for (const [maxLen, size] of steps) if (text.length <= maxLen) return size;
  return smallest;
}

function cardShell(background: string): CSSProperties {
  return {
    width: CARD_W,
    height: CARD_H,
    borderRadius: CARD_RADIUS,
    position: "relative",
    overflow: "hidden",
    background,
    boxShadow: "0 14px 34px -12px rgba(11,23,48,.55), 0 2px 6px rgba(11,23,48,.2)",
    fontFamily: FONT,
  };
}

function termOf(card: CardData): string {
  return (card.termDisplay ?? "2026–27").replace(/^TERM\s+/i, "");
}

// ============================================================================
// FRONT — who the member is (no QR: the single QR code is on the back)
// ============================================================================

export function MembershipCardFront({
  card,
  signatureFailed,
  onSignatureFailed,
}: {
  card: CardData;
  verifyUrl?: string;
  signatureFailed: boolean;
  onSignatureFailed: () => void;
}) {
  const name = card.memberName || "MSAP Member";
  const showPresidentSig = Boolean(card.president.signatureUrl) && !signatureFailed;
  const institution = card.institution || "—";
  const programme =
    [card.discipline, card.graduationYear ? String(card.graduationYear) : card.yearOfStudy].filter(Boolean).join(" · ") || "—";
  const nameSize = sizeFor(name, [[18, 15], [24, 13.5], [30, 12], [36, 11]], 10);
  const instSize = sizeFor(institution, [[40, 8], [52, 7.2]], 6.6);

  return (
    <div
      style={{
        ...cardShell(`linear-gradient(135deg, ${NAVY_DEEP} 0%, ${NAVY} 55%, ${TEAL_DEEP} 100%)`),
        color: "#FFFFFF",
      }}
    >
      {/* Faint emblem and a single gold frame */}
      <div style={{ position: "absolute", left: 232, top: 60, width: 110, opacity: 0.05 }}>
        <MSAPLogo variant="vertical" tone="white" className="w-full" />
      </div>
      <div style={{ position: "absolute", inset: 7, borderRadius: 9, border: `0.7px solid ${GOLD}`, opacity: 0.45 }} />

      {/* Header */}
      <div style={{ position: "absolute", left: PAD, top: 14 }}>
        <MSAPLogo variant="horizontal-compact" tone="white" className="w-[84px]" />
      </div>
      <div style={{ position: "absolute", right: PAD, top: 15, textAlign: "right" }}>
        <div style={{ fontSize: 7, fontWeight: 700, letterSpacing: 1.6, color: GOLD }}>MEMBERSHIP CARD</div>
        <div style={{ fontSize: 6.5, marginTop: 2, color: card.issued ? "rgba(255,255,255,.75)" : "#F5C26B" }}>
          {card.issued ? `Term ${termOf(card)}` : "Not yet issued"}
        </div>
      </div>
      <div
        style={{
          position: "absolute", left: PAD, right: PAD, top: 43, height: 0.8,
          background: `linear-gradient(90deg, ${GOLD}, rgba(228,197,104,0))`,
        }}
      />

      {/* Photo */}
      <div
        style={{
          position: "absolute", left: PAD, top: 54, width: 66, height: 84, borderRadius: 6,
          border: `0.8px solid ${GOLD}`, background: "#1F3558", overflow: "hidden",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        {card.photoUrl ? (
          <img src={card.photoUrl} alt="Member" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <span style={{ fontSize: 20, fontWeight: 700, opacity: 0.9 }}>{initialsOf(name)}</span>
        )}
      </div>

      {/* Identity */}
      <div style={{ position: "absolute", left: 96, right: PAD, top: 52 }}>
        <div style={{ ...clamp2, fontSize: nameSize, fontWeight: 700 }}>{name}</div>
        <div style={{ marginTop: 3, fontFamily: MONO, fontSize: 8.5, fontWeight: 700, color: GOLD, letterSpacing: 0.4 }}>
          {card.membershipId || "—"}
        </div>
        <div style={{ marginTop: 6 }}>
          <div style={labelStyle}>Institution</div>
          <div style={{ ...clamp2, marginTop: 1.5, fontSize: instSize, fontWeight: 700 }}>{institution}</div>
        </div>
        <div style={{ marginTop: 5, display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={labelStyle}>Local council</div>
            <div style={{ ...clamp2, marginTop: 1.5, fontSize: 7.2, fontWeight: 700 }}>{card.localCouncil || "—"}</div>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={labelStyle}>Programme</div>
            <div style={{ ...clamp2, marginTop: 1.5, fontSize: 7.2, fontWeight: 700 }}>{programme}</div>
          </div>
        </div>
      </div>

      {/* Validity */}
      <div style={{ position: "absolute", left: PAD, top: 176 }}>
        <div style={labelStyle}>Valid until</div>
        <div style={{ marginTop: 2, fontSize: 10, fontWeight: 700, color: GOLD }}>{formatDate(card.expiresAt)}</div>
      </div>

      {/* National President */}
      <div style={{ position: "absolute", left: 210, right: PAD, top: 164 }}>
        <div style={{ height: 22, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          {showPresidentSig ? (
            <img
              src={card.president.signatureUrl ?? ""}
              alt="National President signature"
              onError={onSignatureFailed}
              style={{ maxWidth: "100%", maxHeight: 20, objectFit: "contain" }}
            />
          ) : (
            <span style={{ fontSize: 8, fontStyle: "italic", opacity: 0.85 }}>{card.president.name}</span>
          )}
        </div>
        <div style={{ height: 0.6, background: GOLD }} />
        <div style={{ marginTop: 2, fontSize: 5.8, textAlign: "right", opacity: 0.75, whiteSpace: "nowrap" }}>
          {showPresidentSig ? `${card.president.name}, ${card.president.title}` : card.president.title}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// BACK — the one verification QR, terms and the member's signature
// ============================================================================

export function MembershipCardBack({
  card,
  verifyUrl,
}: {
  card: CardData;
  verifyUrl: string;
}) {
  const serial = serialOf(card.membershipId, card.issuedAt);
  const sig = card.holderSignature;

  return (
    <div style={{ ...cardShell(IVORY), color: INK }}>
      <div
        style={{
          position: "absolute", left: 0, right: 0, top: 0, height: 30,
          background: `linear-gradient(90deg, ${NAVY_DEEP}, ${NAVY})`, borderBottom: `1px solid ${GOLD_DARK}`,
          display: "flex", alignItems: "center", padding: `0 ${PAD}px`,
          fontSize: 6.8, fontWeight: 700, letterSpacing: 1, color: "#FFFFFF",
        }}
      >
        MEDICAL STUDENTS' ASSOCIATION OF PAKISTAN
      </div>

      <div style={{ position: "absolute", left: PAD, top: 40, width: 200 }}>
        <div style={{ fontSize: 7.4, lineHeight: 1.4 }}>
          The holder is a registered member of MSA Pakistan, bound by its Constitution and Bylaws.
        </div>
        <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none", fontSize: 6.2, lineHeight: 1.45, color: MUTED }}>
          <li>•&nbsp; Valid only for the named member while membership is active.</li>
          <li>•&nbsp; Remains the property of the Association. Return it on request.</li>
          <li>•&nbsp; If lost, email vpm@msapakistan.org for a replacement.</li>
        </ul>
      </div>

      {/* Member's signature */}
      <div style={{ position: "absolute", left: PAD, top: 118, width: 150 }}>
        <div
          style={{
            height: 26, borderRadius: 4, background: "#FFFFFF", border: `0.6px solid ${LINE}`,
            display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
          }}
        >
          {sig?.status === "approved" && sig.dataUrl ? (
            <img src={sig.dataUrl} alt="Member's signature" style={{ maxWidth: 138, maxHeight: 20, objectFit: "contain" }} />
          ) : null}
        </div>
        <div style={{ ...labelStyle, marginTop: 3, color: MUTED, opacity: 1 }}>Member's signature</div>
      </div>

      {/* The one QR code */}
      <div style={{ position: "absolute", right: PAD - 4, top: 38, width: 92, textAlign: "center" }}>
        <div
          style={{
            width: 92, height: 92, borderRadius: 6, background: "#FFFFFF", border: `0.6px solid ${LINE}`,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >
          {verifyUrl ? (
            <QRCodeCanvas value={verifyUrl} size={84} level="M" bgColor="#ffffff" fgColor={NAVY} />
          ) : (
            <span style={{ fontSize: 6.2, color: MUTED, padding: 8, lineHeight: 1.4 }}>QR code appears once the card is issued</span>
          )}
        </div>
        {verifyUrl && <div style={{ marginTop: 4, fontSize: 6.4, fontWeight: 700 }}>Scan to verify</div>}
      </div>

      <div
        style={{
          position: "absolute", left: 0, right: 0, bottom: 0, height: 36, borderTop: `0.5px solid ${LINE}`,
          display: "flex", alignItems: "center", justifyContent: "space-between", padding: `0 ${PAD}px`,
        }}
      >
        <span style={{ fontSize: 6.4, color: MUTED }}>
          {card.issued ? `Issued ${formatDate(card.issuedAt)}  ·  Serial ${serial}` : "Not yet issued"}
        </span>
        <span style={{ fontSize: 7, fontWeight: 700, color: NAVY }}>msapakistan.org</span>
      </div>
    </div>
  );
}

// ============================================================================
// Export helper — 300 DPI PNG
// ============================================================================

export async function exportCardFacePng(
  element: HTMLElement,
  card: CardData,
  face: "front" | "back",
  html2canvas: (el: HTMLElement, opts?: object) => Promise<HTMLCanvasElement>
): Promise<void> {
  const canvas = await html2canvas(element, {
    backgroundColor: null,
    scale: 3,
    useCORS: true,
    width: CARD_W,
    height: CARD_H,
    windowWidth: CARD_W,
    windowHeight: CARD_H,
  });
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `MSAP-Membership-Card-${face === "front" ? "FRONT" : "BACK"}-${card.membershipId || "member"}.png`;
  link.click();
}
