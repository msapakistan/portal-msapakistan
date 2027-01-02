import { useMemo, type CSSProperties } from "react";
import { MSAPLogo } from "@/components/MSAPLogo";
import { QRCodeSVG } from "qrcode.react";
import { cardRosette, GOLD as SEAL_GOLD, GOLD_SEAL, goldSeal, MICROTEXT_ROWS, microtextOf, ownMicrotext, ROSETTE_AT, SEAL, SEAL_LETTER_SIZE, sealLetters, sealRosette } from "@shared/cardSecurity";
import { BACK, BACK_TERMS, CARD_PATHS, DETAILS, EMBLEM_AT, nameSize, PHOTO, programmeOf, QR, SIGN, STATUS, VALID, valueSize } from "@shared/cardLayout";
import { EMBLEM_BOX, EMBLEM_PATHS } from "@shared/letterArt";

// ============================================================================
// MSA Pakistan — National Membership Card
// Two faces at CR80 proportions (85.60 × 53.98 mm → 340 × 214 px,
// scale 3 = 300 DPI). Inline styles only, so captured images match the screen.
// White card with a curved navy header, a green sweep and a gold hairline
// (the approved design). Front: who the member is. Back: the single
// verification QR, terms, issue date and membership ID. Mirrors the PDF in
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
    // Set here, not inherited, so the page, the download and any browser agree.
    lineHeight: 1.22,
    textAlign: "left",
    color: NAVY,
  };
}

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

/** A line made of the member's repeated name and ID, readable only up close. */
function MicroText({ own, x, y, width, size, color, opacity }: { own: string; x: number; y: number; width: number; size: number; color: string; opacity: number }) {
  return (
    <text x={x} y={y} textLength={width} lengthAdjust="spacingAndGlyphs" fontSize={size} fontWeight={700} fontFamily={FONT} fill={color} fillOpacity={opacity}>
      {ownMicrotext(own, width, size)}
    </text>
  );
}

/** A rule on the card: under a signature, or between two details. */
function MicroLine({ own, width, size = 2.3, opacity = 0.85 }: { own: string; width: number; size?: number; opacity?: number }) {
  return (
    <svg width={width} height={3} viewBox={`0 0 ${width} 3`} style={{ display: "block" }} aria-hidden>
      <MicroText own={own} x={0} y={2.3} width={width} size={size} color={NAVY} opacity={opacity} />
    </svg>
  );
}

const ROSETTE = sealRosette();
const RIM = sealLetters();

/**
 * Seal across the photo's edge, half on the photo and half on the card, plus
 * faint waves over the photo. Drawn once in navy for the card and once in
 * white for the photo, each cut to its own side.
 */
function PhotoSecurity() {
  const seal = (color: string, opacity: number) => (
    <g opacity={opacity} fill="none" stroke={color}>
      <circle cx={SEAL.x} cy={SEAL.y} r={SEAL.r} strokeWidth={0.4} />
      <circle cx={SEAL.x} cy={SEAL.y} r={SEAL.r * 0.71} strokeWidth={0.25} />
      {ROSETTE.map((d) => <path key={d.slice(0, 24)} d={d} strokeWidth={0.28} />)}
      {RIM.map((l, i) => (
        <text key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.turn})`} textAnchor="middle" y={SEAL_LETTER_SIZE * 0.35}
          fontSize={SEAL_LETTER_SIZE} fontWeight={700} fontFamily={FONT} fill={color} stroke="none">{l.ch}</text>
      ))}
    </g>
  );
  return (
    <svg width={CARD_W} height={CARD_H} viewBox={`0 0 ${CARD_W} ${CARD_H}`} style={{ position: "absolute", inset: 0 }} data-capture="over" aria-hidden>
      <defs>
        <clipPath id="msap-photo"><rect x={PHOTO.x} y={PHOTO.y} width={PHOTO.w} height={PHOTO.h} rx={PHOTO.r} /></clipPath>
        <clipPath id="msap-beside"><rect x={PHOTO.x + PHOTO.w + 2} y={0} width={40} height={CARD_H} /></clipPath>
      </defs>
      <g clipPath="url(#msap-photo)">
        {GUILLOCHE.map((d, i) => <path key={i} d={d} fill="none" stroke="#FFFFFF" strokeOpacity={0.16} strokeWidth={0.45} />)}
        {seal(NAVY_DEEP, 0.3)}
        <g transform="translate(0.25 0.25)">{seal("#FFFFFF", 0.55)}</g>
      </g>
      <g clipPath="url(#msap-beside)">{seal(NAVY, 0.4)}</g>
    </svg>
  );
}

function SecurityPattern({ id, own }: { id: string; own: string }) {
  const rosette = useMemo(() => cardRosette(id, ROSETTE_AT.x, ROSETTE_AT.y, ROSETTE_AT.r), [id]);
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
      {rosette.map((d, i) => <path key={d.slice(0, 24)} d={d} fill="none" stroke={i ? GREEN : NAVY} strokeOpacity={0.16} strokeWidth={0.3} />)}
      {MICROTEXT_ROWS.map((y) => (
        <MicroText key={y} own={own} x={0} y={y} width={CARD_W} size={2.1} color={NAVY} opacity={0.1} />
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
      <path d={CARD_PATHS.headerNavy} fill="url(#msap-sheen)" />
    </svg>
  );
}

/** The faint emblem behind the details. */
function Watermark() {
  const k = EMBLEM_AT.w / EMBLEM_BOX.w;
  return (
    <svg width={CARD_W} height={CARD_H} viewBox={`0 0 ${CARD_W} ${CARD_H}`} style={{ position: "absolute", inset: 0 }} aria-hidden>
      <g transform={`translate(${EMBLEM_AT.x} ${EMBLEM_AT.y}) scale(${k}) translate(${-EMBLEM_BOX.x} ${-EMBLEM_BOX.y})`} fill={NAVY} fillOpacity={0.055}>{EMBLEM_PATHS.map((d, i) => <path key={i} d={d} />)}</g>
    </svg>
  );
}

/** The gold seal on the back, with the member's ID on its rim. */
function GoldSeal({ id }: { id: string }) {
  const seal = useMemo(() => goldSeal(id), [id]), { x, y, r } = GOLD_SEAL, k = seal.emblem / EMBLEM_BOX.w;
  return (
    <svg width={CARD_W} height={CARD_H} viewBox={`0 0 ${CARD_W} ${CARD_H}`} style={{ position: "absolute", inset: 0 }} aria-hidden>
      <defs>
        <linearGradient id="msap-seal" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor={SEAL_GOLD.light} /><stop offset="0.35" stopColor={SEAL_GOLD.mid} /><stop offset="0.55" stopColor={SEAL_GOLD.light} /><stop offset="1" stopColor={SEAL_GOLD.dark} />
        </linearGradient>
      </defs>
      <path d={seal.edge} fill="url(#msap-seal)" />
      <circle cx={x} cy={y} r={r * 0.9} fill={SEAL_GOLD.paper} stroke={SEAL_GOLD.dark} strokeWidth={0.3} />
      <circle cx={x} cy={y} r={r * 0.64} fill="none" stroke={SEAL_GOLD.dark} strokeWidth={0.3} />
      <path d={seal.pattern} fill="none" stroke={SEAL_GOLD.mid} strokeWidth={0.16} />
      {seal.letters.map((l, i) => (
        <text key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.turn})`} textAnchor="middle" y={seal.size * 0.35} fontSize={seal.size} fontWeight={700} fontFamily={FONT} fill={SEAL_GOLD.ink}>{l.ch}</text>
      ))}
      <g transform={`translate(${x - seal.emblem / 2} ${y - (EMBLEM_BOX.h * k) / 2}) scale(${k}) translate(${-EMBLEM_BOX.x} ${-EMBLEM_BOX.y})`} fill={SEAL_GOLD.dark}>{EMBLEM_PATHS.map((d, i) => <path key={i} d={d} />)}</g>
    </svg>
  );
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
  const own = microtextOf(name, card.membershipId || "");
  const holder = card.holderSignature?.status === "approved" ? card.holderSignature.dataUrl : null;
  const president = signatureFailed ? null : card.president.signatureUrl;
  const details: Array<[string, string]> = [["Institution", card.institution || "—"], ["Programme", programmeOf(card)], ["Local council", card.localCouncil || "—"]];
  // Both signatures get the same box, so neither outgrows the card.
  const signature = (left: number, title: string, src: string | null, alt: string, onError?: () => void) => (
    <div style={{ position: "absolute", left, top: SIGN.line - SIGN.box.h - 1, width: SIGN.w }}>
      <div style={{ height: SIGN.box.h + 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {/* No signature yet: only the line shows. A typed name is not a signature. */}
        {src && <img src={src} alt={alt} onError={onError} style={{ width: SIGN.box.w, height: SIGN.box.h, objectFit: "contain" }} />}
      </div>
      <MicroLine own={own} width={SIGN.w} />
      <div style={{ ...labelStyle, marginTop: 1.5, color: NAVY, textAlign: "center", whiteSpace: "nowrap", letterSpacing: 0.7 }}>{title}</div>
    </div>
  );

  return (
    <div style={cardShell()}>
      <SecurityPattern id={card.membershipId} own={own} />
      <Watermark />
      <Swoosh
        paths={[
          { d: CARD_PATHS.headerNavy, fill: "url(#msap-navy)" },
          { d: CARD_PATHS.headerGreen, fill: "url(#msap-green)" },
          { d: CARD_PATHS.headerGold, fill: "gold" },
          { d: CARD_PATHS.edgeNavy, fill: "url(#msap-navy)" },
          { d: CARD_PATHS.edgeGreen, fill: "url(#msap-green)" },
        ]}
      />

      {/* Header */}
      <div style={{ position: "absolute", left: PAD, top: 9 }}>
        <MSAPLogo variant="horizontal-compact" tone="white" className="w-[92px]" />
      </div>
      {/* Only a card that isn't issued yet gets a marker; no term on the card. */}
      {card.issued ? (
        <div style={{ position: "absolute", right: PAD, top: 9.5, fontSize: 7, fontWeight: 700, letterSpacing: 1.3, color: "#FFFFFF" }}>MEMBERSHIP CARD</div>
      ) : (
        <div
          style={{
            position: "absolute", right: PAD, top: 7, padding: "2.5px 9px", borderRadius: 999,
            border: `1px solid ${GOLD}`, color: GOLD, fontSize: 6.5, fontWeight: 700, letterSpacing: 0.6,
            background: "rgba(11,23,48,.35)",
          }}
        >
          NOT YET ISSUED
        </div>
      )}

      {/* Photo */}
      <div
        style={{
          position: "absolute", left: PHOTO.x, top: PHOTO.y, width: PHOTO.w, height: PHOTO.h, borderRadius: PHOTO.r,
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

      <PhotoSecurity />

      {/* Membership status under the photo */}
      <div
        style={{
          position: "absolute", left: PHOTO.x, top: STATUS.y, width: PHOTO.w, height: STATUS.h, display: "flex", alignItems: "center", justifyContent: "center",
          borderRadius: 999, fontSize: 5.4, fontWeight: 800, letterSpacing: 0.5, whiteSpace: "nowrap",
          color: "#FFFFFF", background: card.status === "Active" ? GREEN : MUTED,
        }}
      >
        {card.status === "Active" ? "ACTIVE MEMBER" : String(card.status || "PENDING").toUpperCase()}
      </div>

      {/* Identity */}
      <div style={{ position: "absolute", left: DETAILS.x, width: DETAILS.w, top: DETAILS.y }}>
        <div style={{ fontSize: nameSize(name), fontWeight: 800, color: NAVY, lineHeight: 1.15, overflowWrap: "anywhere" }}>{name}</div>
        <div style={{ marginTop: 2, fontSize: 9.5, fontWeight: 700, color: GREEN, letterSpacing: 0.4 }}>{card.membershipId || "—"}</div>
        <div style={{ marginTop: 5 }}>
          {details.map(([label, value]) => (
            <div key={label} style={{ position: "relative", display: "flex", paddingTop: DETAILS.gap / 2 + 0.6, paddingBottom: DETAILS.gap / 2 }}>
              <div style={{ position: "absolute", left: 0, top: -1.3 }}><MicroLine own={own} width={DETAILS.w} size={1.9} opacity={0.7} /></div>
              <div style={{ ...labelStyle, width: DETAILS.labels, flexShrink: 0, paddingTop: 1.6, fontSize: 5.4, letterSpacing: 0.6 }}>{label}</div>
              <div style={{ flex: 1, minWidth: 0, fontSize: valueSize(value), fontWeight: 700, lineHeight: 1.15, overflowWrap: "anywhere" }}>{value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Member's signature, valid until, issuing authority */}
      {signature(SIGN.left, "Member's signature", holder, "Member's signature")}
      <div style={{ position: "absolute", left: VALID.x, width: VALID.w, top: VALID.y, textAlign: "center" }}>
        <div style={{ ...labelStyle, color: NAVY }}>Valid until</div>
        <div style={{ marginTop: 2, fontSize: 10, fontWeight: 800, color: NAVY }}>{formatDate(card.expiresAt)}</div>
      </div>
      {signature(SIGN.right, "Issuing authority", president, "Issuing authority's signature", onSignatureFailed)}
    </div>
  );
}

// ============================================================================
// BACK — the one verification QR code, terms, issue date and membership ID
// ============================================================================

export function MembershipCardBack({
  card,
  verifyUrl,
}: {
  card: CardData;
  verifyUrl: string;
}) {
  const own = microtextOf(card.memberName || "MSAP Member", card.membershipId || "");
  return (
    <div style={cardShell()}>
      <SecurityPattern id={card.membershipId} own={own} />
      <Watermark />
      <Swoosh
        paths={[
          { d: CARD_PATHS.headerNavy, fill: "url(#msap-navy)" },
          { d: CARD_PATHS.headerGreen, fill: "url(#msap-green)" },
          { d: CARD_PATHS.headerGold, fill: "gold" },
          { d: CARD_PATHS.bandNavy, fill: "url(#msap-navy)" },
          { d: CARD_PATHS.bandGreen, fill: "url(#msap-green)" },
        ]}
      />

      <div style={{ position: "absolute", left: PAD, top: 9, display: "flex", alignItems: "center", gap: 10 }}>
        <MSAPLogo variant="horizontal-compact" tone="white" className="w-[92px]" />
        <div style={{ width: 0.8, height: 18, background: "rgba(255,255,255,.45)" }} />
        <div style={{ fontSize: 8.5, fontWeight: 700, letterSpacing: 1, color: "#FFFFFF" }}>MEMBERSHIP VERIFICATION</div>
      </div>

      <div style={{ position: "absolute", left: BACK.x, top: BACK.statement, width: BACK.w, fontSize: 7.6, lineHeight: 1.35, color: NAVY }}>
        The holder is a registered member of MSA Pakistan, bound by its Constitution and Bylaws.
      </div>
      {([["Membership ID", card.membershipId || "—", BACK.x, BACK.id, 11], ["Issued", card.issued ? formatDate(card.issuedAt) : "Not yet issued", BACK.x, BACK.dates, 9], ["Valid until", formatDate(card.expiresAt), BACK.x + BACK.second, BACK.dates, 9]] as const).map(([label, value, left, top, size]) => (
        <div key={label} style={{ position: "absolute", left, top }}>
          <div style={labelStyle}>{label}</div>
          <div style={{ marginTop: 1.5, fontSize: size, fontWeight: 800, color: NAVY, whiteSpace: "nowrap" }}>{value}</div>
        </div>
      ))}
      <GoldSeal id={card.membershipId} />
      <div style={{ position: "absolute", left: BACK.x, top: BACK.terms, width: BACK.w }}>
        {BACK_TERMS.map((t) => (
          <div key={t} style={{ display: "flex", alignItems: "center", gap: 5, height: BACK.step, fontSize: 6.8, color: INK, whiteSpace: "nowrap" }}>
            <span style={{ width: 3.4, height: 3.4, borderRadius: 999, background: GREEN, flexShrink: 0 }} />
            {t}
          </div>
        ))}
      </div>

      {/* The one QR code */}
      <div style={{ position: "absolute", left: QR.x, top: QR.y, width: QR.size, textAlign: "center" }}>
        <div
          style={{
            width: QR.size, height: QR.size, borderRadius: 7, background: "#FFFFFF", border: `1px solid ${NAVY}`,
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
            <QRCodeSVG data-capture="over" value={verifyUrl} size={QR.code} level="M" bgColor="#ffffff" fgColor={NAVY_DEEP} />
          ) : (
            <span style={{ fontSize: 6, color: MUTED, padding: 6, lineHeight: 1.4 }}>QR code appears once the card is issued</span>
          )}
        </div>
        {verifyUrl && <div style={{ marginTop: 6, fontSize: 7, fontWeight: 700, color: NAVY }}>Scan to verify</div>}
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
// Export helper — PNG at about 1500 DPI
// ============================================================================

// ── Capturing a face as an image ───────────────────────────────────────
// html2canvas misplaces this card's text (names and institutions came out
// clipped), so the card is captured the way the browser draws it: the face is
// copied into an SVG snapshot with its font embedded, then painted onto a
// canvas. Pictures and the QR code are left out of the snapshot and drawn
// straight onto the canvas: Safari and iPhones paint a snapshot before the
// pictures inside it are ready, which left the photo and signature blank.

let fontCssCache: Promise<string> | null = null;

async function toDataUrl(url: string): Promise<string> {
  if (url.startsWith("data:")) return url;
  const sameSite = new URL(url, window.location.href).origin === window.location.origin;
  const res = await fetch(url, { credentials: sameSite ? "include" : "omit" });
  if (!res.ok) throw new Error(`Couldn't load ${url}`);
  const blob = await res.blob();
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

/** Montserrat (latin) as embedded @font-face rules, fetched once. */
function embeddedFontCss(): Promise<string> {
  if (!fontCssCache) {
    fontCssCache = (async () => {
      const link = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).find((l) =>
        l.href.includes("fonts.googleapis.com") && l.href.includes("Montserrat")
      );
      if (!link) return "";
      const css = await (await fetch(link.href)).text();
      // Keep only the latin blocks; the card has no other scripts.
      const blocks = css.split("/* ").filter((b) => b.startsWith("latin */")).map((b) => b.slice("latin */".length));
      const out: string[] = [];
      for (const block of blocks) {
        const m = block.match(/url\((https:[^)]+)\)/);
        out.push(m ? block.replace(m[1], await toDataUrl(m[1])) : block);
      }
      return out.join("\n");
    })().catch(() => "");
  }
  return fontCssCache;
}

/** The page's style rules that the cloned card's classes use (e.g. the logo's width). */
function pageCssFor(root: HTMLElement): string {
  const classes = new Set<string>();
  root.querySelectorAll<HTMLElement>("[class]").forEach((n) => {
    String(n.getAttribute("class") || "").split(/\s+/).forEach((c) => c && classes.add(c));
  });
  const parts: string[] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        const sel = rule.selectorText;
        const used = Array.from(classes).some((c) => sel.includes("." + CSS.escape(c)));
        if (used) parts.push(rule.cssText);
      } else if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) {
        visit((rule as CSSGroupingRule).cssRules);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules);
    } catch {
      // Cross-origin sheets (the font CSS) can't be read; the font is embedded separately.
    }
  }
  return parts.join("\n");
}

async function loadPicture(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("A picture on the card could not be drawn"));
    image.src = src;
  });
  return image;
}

const svgUrl = (svg: string) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

/** Same picture in greys, for the watermark (Safari has no canvas filter). */
function toGrey(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < px.data.length; i += 4) {
    const v = 0.2126 * px.data[i] + 0.7152 * px.data[i + 1] + 0.0722 * px.data[i + 2];
    px.data[i] = px.data[i + 1] = px.data[i + 2] = v;
  }
  ctx.putImageData(px, 0, 0);
  return canvas;
}

/** Draw one of the card's <img> elements where the page shows it. */
async function drawPicture(ctx: CanvasRenderingContext2D, img: HTMLImageElement, face: DOMRect, root: HTMLElement) {
  const picture = await loadPicture(await toDataUrl(img.currentSrc || img.src));
  const box = img.getBoundingClientRect();
  const style = getComputedStyle(img);
  let opacity = Number(style.opacity);
  let grey = style.filter.includes("grayscale");
  ctx.save();
  for (let el = img.parentElement; el && el !== root.parentElement; el = el.parentElement) {
    const s = getComputedStyle(el);
    opacity *= Number(s.opacity);
    grey ||= s.filter.includes("grayscale");
    if (s.overflow !== "hidden") continue;
    // Stay inside the frame's border, with its rounded corners.
    const b = el.getBoundingClientRect();
    const edge = parseFloat(s.borderLeftWidth) || 0;
    const x = b.left - face.left + edge, y = b.top - face.top + edge;
    const w = b.width - edge * 2, h = b.height - edge * 2;
    const rad = Math.max(0, (parseFloat(s.borderTopLeftRadius) || 0) - edge);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    ctx.clip();
  }
  let w = box.width, h = box.height;
  if (style.objectFit === "cover" || style.objectFit === "contain") {
    const fit = style.objectFit === "cover" ? Math.max : Math.min;
    const k = fit(box.width / picture.naturalWidth, box.height / picture.naturalHeight);
    w = picture.naturalWidth * k;
    h = picture.naturalHeight * k;
  }
  ctx.globalAlpha = opacity;
  ctx.drawImage(grey ? toGrey(picture) : picture, box.left - face.left + (box.width - w) / 2, box.top - face.top + (box.height - h) / 2, w, h);
  ctx.restore();
}

/** 3 is 300 DPI for CR80. 15 is 5100 x 3210 pixels, just under the largest picture an iPhone draws (16.7 million), and keeps the small print, the fine lines and the QR code sharp when someone zooms in. */
export const EXPORT_SCALE = 15;
/** For a device that has no memory left for the large picture. */
const SMALL_SCALE = 8;

/** Draw one card face onto a canvas at the given scale. */
export async function captureCardFace(root: HTMLElement, scale = EXPORT_SCALE): Promise<HTMLCanvasElement> {
  const face = root.getBoundingClientRect();
  const imgs = Array.from(root.querySelectorAll("img"));
  const overlays = Array.from(root.querySelectorAll<SVGSVGElement>('svg[data-capture="over"]'));
  await Promise.all(imgs.map((img) => (img.complete ? null : img.decode().catch(() => null))));

  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("source").forEach((n) => n.remove());
  clone.querySelectorAll("img").forEach((img, i) => {
    // Keep the space so nothing around it moves.
    const box = imgs[i].getBoundingClientRect();
    img.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    img.removeAttribute("srcset");
    Object.assign(img.style, { width: `${box.width}px`, height: `${box.height}px`, maxWidth: "none", maxHeight: "none", visibility: "hidden" });
  });
  clone.querySelectorAll<SVGSVGElement>('svg[data-capture="over"]').forEach((n) => (n.style.visibility = "hidden"));
  // Soft shadows are for the screen: some browsers draw them as hard grey boxes
  // in the snapshot. Solid rings (no blur), like the photo's frame, stay.
  [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("*"))].forEach((n) => {
    if (!n.style?.boxShadow) return;
    n.style.boxShadow = n.style.boxShadow
      .split(/,(?![^(]*\))/)
      .filter((shadow) => (shadow.match(/-?[\d.]+px/g) ?? [])[2] === "0px")
      .join(",") || "none";
  });
  const font = `<style><![CDATA[${(await embeddedFontCss()).replace(/]]>/g, "")}]]></style>`;
  const snapshot = await loadPicture(svgUrl(
    // At its full size: some browsers paint a snapshot at its own size first and stretch it afterwards, which blurs it.
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W * scale}" height="${CARD_H * scale}" viewBox="0 0 ${CARD_W} ${CARD_H}">${font}` +
    `<style><![CDATA[*{box-sizing:border-box}\n${pageCssFor(clone).replace(/]]>/g, "")}]]></style>` +
    `<foreignObject x="0" y="0" width="${CARD_W}" height="${CARD_H}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${CARD_W}px;height:${CARD_H}px">${new XMLSerializer().serializeToString(clone)}</div>` +
    `</foreignObject></svg>`
  ));
  const marks = await Promise.all(overlays.map(async (svg) => {
    const box = svg.getBoundingClientRect();
    const copy = svg.cloneNode(true) as SVGSVGElement;
    if (!copy.getAttribute("viewBox")) copy.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    copy.setAttribute("width", String(box.width * scale));
    copy.setAttribute("height", String(box.height * scale));
    copy.removeAttribute("style");
    const markup = new XMLSerializer().serializeToString(copy).replace(/^(<svg[^>]*>)/, (open) => open + font);
    return { box, image: await loadPicture(svgUrl(markup)) };
  }));

  const canvas = document.createElement("canvas");
  canvas.width = CARD_W * scale;
  canvas.height = CARD_H * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  // The first paint makes the browser load the embedded font; the second has it.
  const drawMarks = () => marks.forEach((m) => ctx.drawImage(m.image, m.box.left - face.left, m.box.top - face.top, m.box.width, m.box.height));
  ctx.drawImage(snapshot, 0, 0, CARD_W, CARD_H);
  drawMarks();
  await new Promise((resolve) => setTimeout(resolve, 200));
  ctx.clearRect(0, 0, CARD_W, CARD_H);
  ctx.drawImage(snapshot, 0, 0, CARD_W, CARD_H);
  for (const img of imgs) await drawPicture(ctx, img, face, root);
  drawMarks();
  return canvas;
}

/** Writes the card's real size into the PNG, so that it prints at 85.6 mm and not as a poster. */
export async function withPrintSize(png: Blob, scale: number): Promise<Blob> {
  const data = new Uint8Array(await png.arrayBuffer()), perMetre = Math.round((CARD_W * scale) / 0.0856);
  const chunk = new Uint8Array(21), view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
  view.setUint32(8, perMetre);
  view.setUint32(12, perMetre);
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (let i = 4; i < 17; i++) { crc ^= chunk[i]; for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; }
  view.setUint32(17, (crc ^ 0xffffffff) >>> 0);
  // Right after the header, which is 8 + 25 bytes.
  return new Blob([data.slice(0, 33), chunk, data.slice(33)], { type: "image/png" });
}

/** Save one card face as a PNG file. */
export async function exportCardFacePng(
  element: HTMLElement,
  membershipId: string,
  face: "front" | "back"
): Promise<void> {
  const draw = async (scale: number) => {
    const canvas = await captureCardFace(element, scale);
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The browser returned an empty image"))), "image/png"));
    // Gives the memory back at once.
    canvas.width = canvas.height = 0;
    return withPrintSize(png, scale);
  };
  const blob = await draw(EXPORT_SCALE).catch(() => draw(SMALL_SCALE));
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `MSAP-Card-${face.toUpperCase()}-${membershipId || "member"}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
