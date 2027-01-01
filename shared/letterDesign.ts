/**
 * The membership letter's design: everything on the page that is not the
 * member's own data. Officials edit it under Membership Letter each term.
 *
 * Pictures and fonts are stored once and referred to by id ("asset"), so a
 * design itself stays small enough to send on every preview.
 */
import { z } from "zod";

const asset = z.string().regex(/^[a-f0-9]{32}$/).nullable();
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1B355E");
const line = (max: number) => z.string().trim().max(max);

export const LETTER_FIELDS = {
  membershipId: "Membership ID",
  institution: "Institution",
  programme: "Programme and year",
  localCouncil: "Local council",
  validUntil: "Valid until",
  issued: "Date of issue",
  name: "Full name",
} as const;
export type LetterField = keyof typeof LETTER_FIELDS;

export const LETTER_COLOURS = {
  text: "Main text",
  accent: "Green text",
  paper: "Paper",
  frame: "Outer frame",
  side: "Side band",
  gold: "Gold lines",
  ribbon: "Ribbon",
} as const;

export const LETTER_PARTS = {
  logo: "Logo",
  bismillah: "Bismillah",
  ribbon: "Ribbon and medal",
  watermark: "Large emblem behind the text",
  lines: "Gold lines",
  nameLine: "Line under the member's name",
  seal: "Seal at the bottom right",
  qr: "QR code to verify the member",
} as const;

export const LETTER_FONTS = {
  text: "Text",
  italic: "Italic",
  bold: "Bold",
  heading: "Heading",
  script: "Member's name",
} as const;
export type LetterFont = keyof typeof LETTER_FONTS;

const each = <K extends string, V extends z.ZodType>(keys: Record<K, unknown>, value: V) =>
  z.object(Object.fromEntries(Object.keys(keys).map((k) => [k, value])) as Record<K, V>);

export const letterDesignSchema = z.object({
  term: line(20).min(1, "Enter the term"),
  heading: line(80).min(1, "Enter a heading"),
  dateLabel: line(40),
  referenceLabel: line(40),
  referencePrefix: line(30),
  opening: line(160),
  statement: line(900).min(1, "Enter the statement under the member's name"),
  credentialsHeading: line(60),
  rows: z.array(z.object({ label: line(40), field: z.enum(Object.keys(LETTER_FIELDS) as [LetterField, ...LetterField[]]) })).max(7),
  terms: z.array(z.object({ title: line(80), body: line(900) })).max(8),
  footer: line(240),
  sideText: line(60),
  qrCaption: line(40),
  officials: z
    .array(
      z.object({
        name: line(80).min(1, "Every official needs a name"),
        title: line(100),
        email: line(120),
        signature: asset,
        stamp: asset,
        /** Per cent of the normal size: signatures are drawn very differently. */
        signatureSize: z.number().int().min(50).max(170),
      })
    )
    .min(1, "Add at least one official")
    .max(3),
  colours: each(LETTER_COLOURS, colour),
  parts: each(LETTER_PARTS, z.boolean()),
  fonts: each(LETTER_FONTS, asset),
  /** The seal at the bottom right: a faint mark in the paper, or golden. */
  sealStyle: z.enum(["gold", "faint"]).default("faint"),
  /** Your own picture instead of the golden seal (on the ribbon, and at the bottom when golden). */
  sealImage: asset.default(null),
  /** A full-page picture that replaces the drawn page, ribbon and lines. */
  background: asset,
});
export type LetterDesign = z.infer<typeof letterDesignSchema>;

/** Every picture and font a design uses. */
export function letterAssetIds(d: LetterDesign): string[] {
  return [d.background, d.sealImage, ...Object.values(d.fonts), ...d.officials.flatMap((o) => [o.signature, o.stamp])].filter(
    (id): id is string => Boolean(id)
  );
}

/** The 2026-27 design. Signatures and stamps are added in the portal, never in the code. */
export const DEFAULT_LETTER_DESIGN: LetterDesign = {
  term: "2026-27",
  heading: "MEMBERSHIP\nLETTER",
  dateLabel: "Dated:",
  referenceLabel: "Reference no:",
  referencePrefix: "MSAP/MEM",
  opening: "This letter is to certify that",
  statement:
    "is a registered member of the **Medical Students’ Association of** [[Pakistan]] (MSA-Pakistan) in accordance with the established criteria and procedures outlined in the organization’s constitution & bylaws.",
  credentialsHeading: "Credentials",
  rows: [
    { label: "Membership ID:", field: "membershipId" },
    { label: "Institution:", field: "institution" },
    { label: "Programme:", field: "programme" },
    { label: "Local council:", field: "localCouncil" },
    { label: "Valid until:", field: "validUntil" },
  ],
  terms: [
    {
      title: "Terms of Membership:",
      body: "This membership is granted subject to the rules, regulations, and obligations outlined in the MSA-Pakistan’s Constitution & Bylaws. The member is expected to uphold the values and objectives of the organization and actively participate in its activities.",
    },
    {
      title: "Rights and Privileges:",
      body: "The member is entitled to all rights and privileges afforded to members of Medical Students’ Association of Pakistan, including but not limited to voting rights, access to resources, participation in events, and representation in decision-making processes.",
    },
    {
      title: "Duration and Renewal:",
      body: "This membership is valid until 12 months after the date of graduation, and its continuation is contingent upon compliance with the organization’s rules and regulations.",
    },
    {
      title: "Revocation/Termination:",
      body: "The organization reserves the right to revoke or terminate this membership for reasons described in Constitution & Bylaws.",
    },
  ],
  footer: "",
  sideText: "Term {term}",
  qrCaption: "Scan to verify",
  officials: [
    { name: "Name of the President", title: "President {term}", email: "president@msapakistan.org", signature: null, stamp: null, signatureSize: 100 },
    { name: "Name of the Vice President", title: "Vice President for Members {term}", email: "vpm@msapakistan.org", signature: null, stamp: null, signatureSize: 100 },
  ],
  colours: {
    text: "#1B355E",
    accent: "#0E5A4B",
    paper: "#F8F3E8",
    frame: "#282E35",
    side: "#142947",
    gold: "#CFAA52",
    ribbon: "#105548",
  },
  parts: { logo: true, bismillah: true, ribbon: true, watermark: true, lines: true, nameLine: false, seal: true, qr: true },
  fonts: { text: null, italic: null, bold: null, heading: null, script: null },
  sealStyle: "faint",
  sealImage: null,
  background: null,
};

/** File that carries a design with its pictures between portals or as a backup. */
export const LETTER_FILE_FORMAT = "msap-letter-design/1";
export const letterFileSchema = z.object({
  format: z.literal(LETTER_FILE_FORMAT),
  design: letterDesignSchema,
  assets: z.record(z.string(), z.string().max(4_000_000)),
});
