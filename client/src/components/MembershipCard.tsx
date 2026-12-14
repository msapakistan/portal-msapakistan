import type { CSSProperties, ReactNode } from "react";
import { MSAPLogo } from "@/components/MSAPLogo";
import { QRCodeCanvas } from "qrcode.react";

// ============================================================================
// MSA Pakistan — National Membership Card
// Two faces at CR80 proportions (85.60 × 53.98 mm → 340 × 214 px,
// scale 3 = 300 DPI). html2canvas-safe: inline styles only.
// Layout: one navy header band, a white body and a single gold accent.
// Smallest text is 6 px (about 1.5 mm printed) so every word stays legible.
// ============================================================================

export const CARD_W = 340;
export const CARD_H = 214;
export const CARD_RADIUS = 14;

// ---- Palette ----
const NAVY = "#16284A";
const NAVY_SOFT = "#1B355E";
const TEAL = "#106E5B";
const GOLD = "#C9A227";
const INK = "#1B2B44";
const MUTED = "#6B7A90";
const LINE = "#E3E8EE";
const PAPER = "#FFFFFF";
const PAPER_BACK = "#F7F8FA";

const FONT = "'Montserrat', ui-sans-serif, system-ui, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

const HEADER_H = 42;
const PAD = 16;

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

// Shared label/value styles
const labelStyle: CSSProperties = {
  fontSize: 6,
  letterSpacing: 0.8,
  color: MUTED,
  textTransform: "uppercase",
  fontWeight: 600,
  lineHeight: 1.2,
};

const valueStyle: CSSProperties = {
  fontSize: 8,
  fontWeight: 700,
  color: INK,
  marginTop: 1.5,
  lineHeight: 1.2,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={labelStyle}>{label}</div>
      <div style={{ ...valueStyle, ...(mono ? { fontFamily: MONO, fontSize: 7.5 } : null) }}>{value}</div>
    </div>
  );
}

function CardHeader({ title, right }: { title: string; right: ReactNode }) {
  return (
    <div
      style={{
        position: "absolute", top: 0, left: 0, right: 0, height: HEADER_H,
        background: `linear-gradient(120deg, ${NAVY} 0%, ${NAVY_SOFT} 65%, ${TEAL} 130%)`,
        borderBottom: `2px solid ${GOLD}`,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: `0 ${PAD}px`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <MSAPLogo variant="horizontal-compact" tone="white" className="w-[78px]" />
        <div style={{ width: 1, height: 20, background: "rgba(255,255,255,.3)" }} />
        <div style={{ fontSize: 8, fontWeight: 700, letterSpacing: 1.2, color: "#FFFFFF" }}>{title}</div>
      </div>
      {right}
    </div>
  );
}

function cardShell(background: string): CSSProperties {
  return {
    width: CARD_W,
    height: CARD_H,
    borderRadius: CARD_RADIUS,
    position: "relative",
    overflow: "hidden",
    background,
    boxShadow: "0 12px 32px -12px rgba(22,40,74,.45), 0 2px 6px rgba(22,40,74,.15), inset 0 0 0 1px rgba(22,40,74,.08)",
    color: INK,
    fontFamily: FONT,
  };
}

// ============================================================================
// FRONT — who the member is
// ============================================================================

export function MembershipCardFront({
  card,
  verifyUrl,
  signatureFailed,
  onSignatureFailed,
}: {
  card: CardData;
  verifyUrl: string;
  signatureFailed: boolean;
  onSignatureFailed: () => void;
}) {
  const name = card.memberName || "MSAP Member";
  const sig = card.holderSignature;
  const showPresidentSig = Boolean(card.president.signatureUrl) && !signatureFailed;
  const pending = !card.issued;
  const term = card.termDisplay ?? "2026–27";

  return (
    <div style={cardShell(PAPER)}>
      <CardHeader
        title="MEMBERSHIP CARD"
        right={
          <div
            style={{
              fontSize: 7, fontWeight: 700, letterSpacing: 0.8,
              padding: "3px 8px", borderRadius: 999,
              color: pending ? "#7A4B00" : NAVY,
              background: pending ? "#FCE7B5" : GOLD,
            }}
          >
            {pending ? "NOT YET ISSUED" : `TERM ${term}`}
          </div>
        }
      />

      {/* Body */}
      <div
        style={{
          position: "absolute", top: HEADER_H + 12, left: PAD, right: PAD,
          display: "flex", gap: 12, alignItems: "flex-start",
        }}
      >
        {/* Photo */}
        <div
          style={{
            width: 64, height: 80, borderRadius: 8, flexShrink: 0,
            background: "#E9EEF4", border: `1px solid ${LINE}`,
            overflow: "hidden", position: "relative",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >
          {card.photoUrl ? (
            <img src={card.photoUrl} alt="Member" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <span style={{ fontSize: 22, fontWeight: 800, color: NAVY_SOFT }}>{initialsOf(name)}</span>
          )}
        </div>

        {/* Identity */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: name.length > 22 ? 10.5 : 13, fontWeight: 800, color: NAVY, lineHeight: 1.15,
              display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
            }}
          >
            {name}
          </div>
          <div style={{ marginTop: 2, fontFamily: MONO, fontSize: 8.5, fontWeight: 700, color: TEAL, letterSpacing: 0.4 }}>
            {card.membershipId || "—"}
          </div>
          <div style={{ marginTop: 6, display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 10, rowGap: 5 }}>
            <div style={{ gridColumn: "1 / -1", minWidth: 0 }}>
              <div style={labelStyle}>Institution</div>
              <div style={{ ...valueStyle, whiteSpace: "normal", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                {card.institution || "—"}
              </div>
            </div>
            <Field label="Local council" value={card.localCouncil || "—"} />
            <Field
              label="Programme"
              value={[card.discipline, card.graduationYear ? String(card.graduationYear) : card.yearOfStudy].filter(Boolean).join(" · ") || "—"}
            />
          </div>
        </div>

        {/* QR */}
        <div style={{ flexShrink: 0, width: 60, display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
          {verifyUrl ? (
            <div style={{ padding: 3, borderRadius: 6, border: `1px solid ${LINE}`, background: "#FFFFFF" }}>
              <QRCodeCanvas value={verifyUrl} size={52} level="M" bgColor="#ffffff" fgColor={NAVY} />
            </div>
          ) : (
            <div
              style={{
                width: 58, height: 58, borderRadius: 6, border: `1px dashed ${MUTED}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 6, color: MUTED, textAlign: "center", lineHeight: 1.4,
              }}
            >
              QR after<br />issue
            </div>
          )}
          <div style={{ fontSize: 6, fontWeight: 600, color: MUTED, letterSpacing: 0.4 }}>Scan to verify</div>
        </div>
      </div>

      {/* Footer: signatures and validity */}
      <div
        style={{
          position: "absolute", left: PAD, right: PAD, bottom: 10,
          display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "end", columnGap: 12,
        }}
      >
        <div>
          <div style={{ height: 16, borderBottom: `1px solid ${INK}`, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
            {sig?.status === "approved" && sig.dataUrl ? (
              <img src={sig.dataUrl} alt="Holder signature" style={{ maxWidth: 80, maxHeight: 15, objectFit: "contain" }} />
            ) : null}
          </div>
          <div style={{ ...labelStyle, marginTop: 2 }}>Member's signature</div>
        </div>

        <div style={{ textAlign: "center", paddingBottom: 1 }}>
          <div style={labelStyle}>Valid until</div>
          <div style={{ fontSize: 8, fontWeight: 700, color: NAVY, marginTop: 1.5 }}>
            {formatDate(card.expiresAt, { month: "short", year: "numeric" })}
          </div>
        </div>

        <div style={{ textAlign: "right" }}>
          <div style={{ height: 16, borderBottom: `1px solid ${INK}`, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
            {showPresidentSig ? (
              <img
                src={card.president.signatureUrl ?? ""}
                alt="National President signature"
                onError={onSignatureFailed}
                style={{ maxWidth: 80, maxHeight: 15, objectFit: "contain" }}
              />
            ) : null}
          </div>
          <div style={{ ...labelStyle, marginTop: 2 }}>National President</div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// BACK — how to check the card, and the terms
// ============================================================================

export function MembershipCardBack({
  card,
  verifyUrl,
}: {
  card: CardData;
  verifyUrl: string;
}) {
  const serial = serialOf(card.membershipId, card.issuedAt);

  return (
    <div style={cardShell(PAPER_BACK)}>
      <CardHeader
        title="MEMBERSHIP VERIFICATION"
        right={null}
      />

      <div
        style={{
          position: "absolute", top: HEADER_H + 12, left: PAD, right: PAD,
          display: "flex", gap: 14, alignItems: "flex-start",
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 7.5, lineHeight: 1.5, color: INK }}>
            The holder is a registered member of MSA Pakistan, bound by its Constitution and Bylaws.
          </div>
          <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none", fontSize: 6.5, lineHeight: 1.55, color: MUTED }}>
            <li>• Valid only for the named member while membership is active.</li>
            <li>• Property of MSA Pakistan. Return it on request.</li>
            <li>• Lost card? Email vpm@msapakistan.org.</li>
          </ul>
          <div style={{ marginTop: 8, display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 10, rowGap: 4 }}>
            <Field label="Issued" value={formatDate(card.issuedAt)} />
            <Field label="Serial" value={serial} mono />
          </div>
        </div>

        <div style={{ flexShrink: 0, width: 78, display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
          {verifyUrl ? (
            <div style={{ padding: 4, borderRadius: 8, border: `1px solid ${LINE}`, background: "#FFFFFF" }}>
              <QRCodeCanvas value={verifyUrl} size={66} level="M" bgColor="#ffffff" fgColor={NAVY} />
            </div>
          ) : (
            <div
              style={{
                width: 74, height: 74, borderRadius: 8, border: `1px dashed ${MUTED}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 6, color: MUTED, textAlign: "center", lineHeight: 1.4,
              }}
            >
              QR after<br />issue
            </div>
          )}
          <div style={{ fontSize: 6, fontWeight: 600, color: MUTED }}>Scan to verify</div>
        </div>
      </div>

      <div
        style={{
          position: "absolute", left: 0, right: 0, bottom: 0, height: 22,
          borderTop: `1px solid ${LINE}`, background: PAPER,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: `0 ${PAD}px`, fontSize: 7, color: MUTED,
        }}
      >
        <span style={{ fontWeight: 700, color: NAVY }}>msapakistan.org</span>
        <span>Verify at msapakistan.org/verify</span>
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
