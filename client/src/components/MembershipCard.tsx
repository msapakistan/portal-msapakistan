import type { CSSProperties } from "react";
import { MSAPLogo } from "@/components/MSAPLogo";
import { QRCodeCanvas } from "qrcode.react";

// ============================================================================
// MSA Pakistan — National Membership Card
// Two faces at CR80 proportions (85.60 × 53.98 mm → 340 × 214 px,
// scale 3 = 300 DPI). html2canvas-safe: inline styles only.
// White card with a curved navy header, a green sweep and a gold hairline
// (the approved design). Front: who the member is. Back: the single
// verification QR, terms, issue date and serial. Mirrors the PDF in
// server/services/documentService.ts. Long names wrap, never cut.
// ============================================================================

export const CARD_W = 340;
export const CARD_H = 214;
export const CARD_RADIUS = 14;

// ---- Palette ----
const NAVY_DEEP = "#0B1E3F";
const NAVY = "#13294B";
const GREEN = "#0E8A5F";
const GREEN_LIGHT = "#14A86F";
const GOLD = "#D4AF37";
const INK = "#2A3A52";
const MUTED = "#5F6F86";
const LINE_DARK = "#B8C2D0";

const FONT = "'Montserrat', ui-sans-serif, system-ui, sans-serif";

const PAD = 16;
/** The official motto, shown in the back's footer band. */
export const MOTTO = "Medical Students Nationwide";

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
  fontSize: 5.8,
  letterSpacing: 1.1,
  textTransform: "uppercase",
  fontWeight: 600,
  color: MUTED,
  lineHeight: 1.2,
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

function cardShell(): CSSProperties {
  return {
    width: CARD_W,
    height: CARD_H,
    borderRadius: CARD_RADIUS,
    position: "relative",
    overflow: "hidden",
    background: "#F3F6FA",
    boxShadow: "0 14px 34px -12px rgba(11,23,48,.45), 0 2px 6px rgba(11,23,48,.15)",
    fontFamily: FONT,
    color: NAVY,
  };
}

function termOf(card: CardData): string {
  return (card.termDisplay ?? "2026–27").replace(/^TERM\s+/i, "");
}

/**
 * The curved navy header with a green sweep and a gold hairline. Shapes are
 * shared with the PDF (HEADER_PATHS) so both versions match.
 */
export const HEADER_PATHS = {
  navy: "M0 0 H340 V30 C270 36 170 44 0 42 Z",
  green: "M150 42 C230 41 290 32 340 18 V30 C270 36 210 42 150 42 Z",
  gold: "M0 43.5 C170 45.5 270 37.5 340 31.5",
};
export const FOOTER_PATHS = {
  // Front: a thin crescent at the right edge, above the President's line.
  cornerNavy: "M254 160 C290 157 320 146 340 128 V148 C318 160 288 166 254 160 Z",
  cornerGreen: "M266 156 C298 152 324 141 340 126 V133 C322 148 296 156 266 156 Z",
  // Back: the full-width footer band.
  bandNavy: "M0 188 C120 186 240 182 340 166 V214 H0 Z",
  bandGreen: "M150 186 C230 184 300 176 340 164 V174 C290 184 220 188 150 188 Z",
};

/**
 * Fine interlaced wave lines, like the security print on bank cards and
 * IDs. Same generator as the PDF (guillochePaths in documentService.ts).
 */
export function guillochePaths(top = 46, bottom = 200): string[] {
  const out: string[] = [];
  for (let family = 0; family < 2; family++) {
    for (let y = top; y <= bottom; y += 7) {
      const amp = 2.6;
      const step = 17;
      const shift = family === 0 ? 0 : step / 2;
      let d = `M${-shift} ${y}`;
      let sign = family === 0 ? 1 : -1;
      for (let x = -shift; x < CARD_W + step; x += step) {
        d += ` Q${(x + step / 2).toFixed(1)} ${(y + amp * sign).toFixed(1)} ${(x + step).toFixed(1)} ${y}`;
        sign = -sign;
      }
      out.push(d);
    }
  }
  return out;
}
const GUILLOCHE = guillochePaths();

function SecurityPattern() {
  return (
    <svg
      width={CARD_W}
      height={CARD_H}
      viewBox={`0 0 ${CARD_W} ${CARD_H}`}
      style={{ position: "absolute", inset: 0 }}
      aria-hidden
    >
      <defs>
        <radialGradient id="msap-glow" cx="0.18" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
          <stop offset="1" stopColor="#E9EEF5" stopOpacity="1" />
        </radialGradient>
      </defs>
      <rect width={CARD_W} height={CARD_H} fill="url(#msap-glow)" />
      {GUILLOCHE.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={i % 2 ? "#0E8A5F" : "#13294B"} strokeOpacity={0.07} strokeWidth={0.45} />
      ))}
    </svg>
  );
}

function Swoosh({ paths }: { paths: { d: string; fill: string }[] }) {
  return (
    <svg
      width={CARD_W}
      height={CARD_H}
      viewBox={`0 0 ${CARD_W} ${CARD_H}`}
      style={{ position: "absolute", inset: 0 }}
      aria-hidden
    >
      <defs>
        <linearGradient id="msap-navy" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={NAVY_DEEP} />
          <stop offset="1" stopColor={NAVY} />
        </linearGradient>
        <linearGradient id="msap-gold" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#B8922A" />
          <stop offset="0.5" stopColor="#F3D77A" />
          <stop offset="1" stopColor={GOLD} />
        </linearGradient>
        <linearGradient id="msap-sheen" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.10" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="msap-green" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={GREEN} stopOpacity="0" />
          <stop offset="0.5" stopColor={GREEN} />
          <stop offset="1" stopColor={GREEN_LIGHT} />
        </linearGradient>
      </defs>
      {paths.map((p, i) =>
        p.fill === "gold" ? (
          <path key={i} d={p.d} fill="none" stroke="url(#msap-gold)" strokeWidth={1.1} />
        ) : (
          <path key={i} d={p.d} fill={p.fill} />
        )
      )}
      <path d={HEADER_PATHS.navy} fill="url(#msap-sheen)" />
    </svg>
  );
}

function Watermark() {
  return (
    <div style={{ position: "absolute", left: 190, top: 52, width: 120, opacity: 0.06, filter: "grayscale(1)" }}>
      <MSAPLogo variant="vertical" tone="brand" className="w-full" />
    </div>
  );
}

function Divider({ left, top, height }: { left: number; top: number; height: number }) {
  return <div style={{ position: "absolute", left, top, width: 0.8, height, background: LINE_DARK }} />;
}

// ============================================================================
// FRONT — who the member is (the single QR code is on the back)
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
  const sig = card.holderSignature;
  const showPresidentSig = Boolean(card.president.signatureUrl) && !signatureFailed;
  const institution = card.institution || "—";
  const programme =
    [card.discipline, card.graduationYear ? String(card.graduationYear) : card.yearOfStudy].filter(Boolean).join(" – ") || "—";
  const nameSize = sizeFor(name, [[18, 16], [24, 14], [30, 12.5], [36, 11]], 10);
  const instSize = sizeFor(institution, [[34, 8], [48, 7.2]], 6.6);

  return (
    <div style={cardShell()}>
      <SecurityPattern />
      <Watermark />
      <Swoosh
        paths={[
          { d: HEADER_PATHS.navy, fill: "url(#msap-navy)" },
          { d: HEADER_PATHS.green, fill: "url(#msap-green)" },
          { d: HEADER_PATHS.gold, fill: "gold" },
          { d: FOOTER_PATHS.cornerNavy, fill: "url(#msap-navy)" },
          { d: FOOTER_PATHS.cornerGreen, fill: "url(#msap-green)" },
        ]}
      />

      {/* Header */}
      <div style={{ position: "absolute", left: PAD, top: 9 }}>
        <MSAPLogo variant="horizontal-compact" tone="white" className="w-[92px]" />
      </div>
      <div
        style={{
          position: "absolute", right: PAD, top: 10, padding: "3px 9px", borderRadius: 999,
          border: `1px solid ${GOLD}`, color: GOLD, fontSize: 7, fontWeight: 700, letterSpacing: 0.6,
          background: "rgba(11,23,48,.35)",
        }}
      >
        {card.issued ? `TERM ${termOf(card)}` : "NOT YET ISSUED"}
      </div>

      {/* Photo */}
      <div
        style={{
          position: "absolute", left: PAD, top: 54, width: 62, height: 78, borderRadius: 8,
          background: "linear-gradient(160deg, #E8EDF4, #D6DEE9)", border: `1.2px solid ${GOLD}`, overflow: "hidden",
          boxShadow: "0 0 0 2px #FFFFFF, 0 4px 10px -4px rgba(11,23,48,.45)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        {card.photoUrl ? (
          <img src={card.photoUrl} alt="Member" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <span style={{ fontSize: 22, fontWeight: 800, color: NAVY }}>{initialsOf(name)}</span>
        )}
      </div>

      {/* Membership status under the photo */}
      <div
        style={{
          position: "absolute", left: PAD, top: 138, width: 62, textAlign: "center", padding: "2px 0",
          borderRadius: 999, fontSize: 5.4, fontWeight: 800, letterSpacing: 0.4, whiteSpace: "nowrap",
          color: "#FFFFFF", background: card.status === "Active" ? GREEN : MUTED,
        }}
      >
        {card.status === "Active" ? "ACTIVE MEMBER" : String(card.status || "PENDING").toUpperCase()}
      </div>

      {/* Identity */}
      <div style={{ position: "absolute", left: 92, right: PAD, top: 52 }}>
        <div style={{ ...clamp2, fontSize: nameSize, fontWeight: 800, color: NAVY }}>{name}</div>
        <div style={{ marginTop: 2, fontSize: 8.5, fontWeight: 700, color: GREEN, letterSpacing: 0.3 }}>
          {card.membershipId || "—"}
        </div>
        <div style={{ marginTop: 6, display: "grid", gridTemplateColumns: "1.5fr 1fr", columnGap: 12 }}>
          <div style={{ minWidth: 0, paddingRight: 10, borderRight: `0.8px solid ${LINE_DARK}` }}>
            <div style={labelStyle}>Institution</div>
            <div style={{ ...clamp2, marginTop: 1.5, fontSize: instSize, fontWeight: 700 }}>{institution}</div>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={labelStyle}>Programme</div>
            <div style={{ ...clamp2, marginTop: 1.5, fontSize: 8, fontWeight: 700 }}>{programme}</div>
          </div>
        </div>
        <div style={{ marginTop: 5 }}>
          <div style={labelStyle}>Local council</div>
          <div style={{ ...clamp2, marginTop: 1.5, fontSize: 8, fontWeight: 700 }}>{card.localCouncil || "—"}</div>
        </div>
      </div>

      {/* Footer: member's signature · valid until · National President */}
      <div style={{ position: "absolute", left: PAD, top: 168, width: 112 }}>
        <div style={{ height: 18, display: "flex", alignItems: "flex-end", justifyContent: "flex-start" }}>
          {sig?.status === "approved" && sig.dataUrl ? (
            <img src={sig.dataUrl} alt="Member's signature" style={{ maxWidth: 108, maxHeight: 17, objectFit: "contain" }} />
          ) : null}
        </div>
        <div style={{ height: 0.7, background: NAVY, opacity: 0.6 }} />
        <div style={{ ...labelStyle, marginTop: 3, color: NAVY }}>Member's signature</div>
      </div>
      <Divider left={140} top={172} height={22} />
      <div style={{ position: "absolute", left: 141, width: 72, top: 172, textAlign: "center" }}>
        <div style={{ ...labelStyle, color: NAVY }}>Valid until</div>
        <div style={{ marginTop: 2, fontSize: 9.5, fontWeight: 800, color: NAVY }}>{formatDate(card.expiresAt)}</div>
      </div>
      <Divider left={214} top={172} height={22} />
      <div style={{ position: "absolute", left: 226, right: PAD + 4, top: 168 }}>
        <div style={{ height: 18, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          {showPresidentSig ? (
            <img
              src={card.president.signatureUrl ?? ""}
              alt="National President signature"
              onError={onSignatureFailed}
              style={{ maxWidth: "100%", maxHeight: 17, objectFit: "contain" }}
            />
          ) : (
            <span style={{ fontSize: 7.5, fontStyle: "italic", color: NAVY, opacity: 0.85 }}>{card.president.name}</span>
          )}
        </div>
        <div style={{ height: 0.7, background: NAVY, opacity: 0.6 }} />
        <div style={{ ...labelStyle, marginTop: 3, color: NAVY, textAlign: "right" }}>National President</div>
      </div>
    </div>
  );
}

// ============================================================================
// BACK — the one verification QR code, terms, issue date and serial
// ============================================================================

const BACK_TERMS = [
  "Valid only for the named member while membership is active.",
  "Property of MSA Pakistan. Return it on request.",
  "If lost, email vpm@msapakistan.org for a replacement.",
];

export function MembershipCardBack({
  card,
  verifyUrl,
}: {
  card: CardData;
  verifyUrl: string;
}) {
  const serial = serialOf(card.membershipId, card.issuedAt);

  return (
    <div style={cardShell()}>
      <SecurityPattern />
      <Watermark />
      <Swoosh
        paths={[
          { d: HEADER_PATHS.navy, fill: "url(#msap-navy)" },
          { d: HEADER_PATHS.green, fill: "url(#msap-green)" },
          { d: HEADER_PATHS.gold, fill: "gold" },
          { d: FOOTER_PATHS.bandNavy, fill: "url(#msap-navy)" },
          { d: FOOTER_PATHS.bandGreen, fill: "url(#msap-green)" },
        ]}
      />

      <div style={{ position: "absolute", left: PAD, top: 9, display: "flex", alignItems: "center", gap: 10 }}>
        <MSAPLogo variant="horizontal-compact" tone="white" className="w-[92px]" />
        <div style={{ width: 0.8, height: 18, background: "rgba(255,255,255,.45)" }} />
        <div style={{ fontSize: 8.5, fontWeight: 700, letterSpacing: 1, color: "#FFFFFF" }}>MEMBERSHIP VERIFICATION</div>
      </div>

      <div style={{ position: "absolute", left: PAD, top: 54, width: 210 }}>
        <div style={{ fontSize: 8, lineHeight: 1.35, color: NAVY }}>
          The holder is a registered member of MSA Pakistan, bound by its Constitution and Bylaws.
        </div>
        <div style={{ marginTop: 5, width: 30, height: 1, background: GREEN }} />
        <div style={{ marginTop: 6 }}>
          {BACK_TERMS.map((t) => (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 3.5, fontSize: 6.6, color: INK }}>
              <span
                style={{
                  width: 8, height: 8, borderRadius: 999, background: GREEN, color: "#FFFFFF", flexShrink: 0,
                  display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 5.5, fontWeight: 800,
                }}
              >
                ✓
              </span>
              {t}
            </div>
          ))}
        </div>
      </div>

      {/* Issued · Serial */}
      <div style={{ position: "absolute", left: PAD, top: 138 }}>
        <div style={{ ...labelStyle, color: NAVY }}>Issued</div>
        <div style={{ marginTop: 2, fontSize: 9, fontWeight: 800 }}>{card.issued ? formatDate(card.issuedAt) : "Not yet issued"}</div>
      </div>
      <Divider left={100} top={139} height={20} />
      <div style={{ position: "absolute", left: 112, top: 138 }}>
        <div style={{ ...labelStyle, color: NAVY }}>Serial</div>
        <div style={{ marginTop: 2, fontSize: 9, fontWeight: 800 }}>{card.issued ? serial : "—"}</div>
      </div>

      {/* The one QR code */}
      <div style={{ position: "absolute", right: PAD, top: 52, width: 76, textAlign: "center" }}>
        <div
          style={{
            width: 76, height: 76, borderRadius: 6, background: "#FFFFFF", border: `1px solid ${NAVY}`,
            display: "flex", alignItems: "center", justifyContent: "center", position: "relative",
            boxShadow: "0 4px 10px -5px rgba(11,23,48,.4)",
          }}
        >
          {[
            { top: -3, left: -3, borderTop: `1.6px solid ${GOLD}`, borderLeft: `1.6px solid ${GOLD}` },
            { top: -3, right: -3, borderTop: `1.6px solid ${GOLD}`, borderRight: `1.6px solid ${GOLD}` },
            { bottom: -3, left: -3, borderBottom: `1.6px solid ${GOLD}`, borderLeft: `1.6px solid ${GOLD}` },
            { bottom: -3, right: -3, borderBottom: `1.6px solid ${GOLD}`, borderRight: `1.6px solid ${GOLD}` },
          ].map((c, k) => (
            <span key={k} style={{ position: "absolute", width: 10, height: 10, ...c }} />
          ))}
          {verifyUrl ? (
            <QRCodeCanvas value={verifyUrl} size={66} level="M" bgColor="#ffffff" fgColor={NAVY_DEEP} />
          ) : (
            <span style={{ fontSize: 6, color: MUTED, padding: 6, lineHeight: 1.4 }}>QR code appears once the card is issued</span>
          )}
        </div>
        {verifyUrl && <div style={{ marginTop: 4, fontSize: 6.6, color: NAVY }}>Scan to verify</div>}
      </div>

      {/* Footer band text */}
      <div
        style={{
          position: "absolute", left: PAD, right: PAD, bottom: 7,
          display: "flex", alignItems: "center", justifyContent: "space-between", color: "#FFFFFF",
        }}
      >
        <span style={{ fontSize: 8, fontWeight: 600 }}>msapakistan.org</span>
        <span style={{ fontSize: 7, fontStyle: "italic", opacity: 0.9 }}>{MOTTO}</span>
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
