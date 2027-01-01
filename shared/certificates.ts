/** Certificates for the people behind an activity and those who took part, members or not. */
import { z } from "zod";
import { activityDetails, COMMITTEES } from "./activities";

export const CERTIFICATE_ROLES = { coordinator: "Activity coordinator", committee: "Organizing committee", participant: "Participant" } as const;
export type CertificateRole = keyof typeof CERTIFICATE_ROLES;
export const CERTIFICATE_ROLE_IDS = Object.keys(CERTIFICATE_ROLES) as [CertificateRole, ...CertificateRole[]];

/** Registrations made before certificates existed use other words. */
export function certificateRole(role: string | null | undefined): CertificateRole {
  if (role && Object.hasOwn(CERTIFICATE_ROLES, role)) return role as CertificateRole;
  return role === "organizer" ? "committee" : "participant";
}

const text = (max: number) => z.string().trim().max(max);
/** A new picture as a data URL, or the key of one already saved. */
const picture = z.string().max(2_100_000, "Each picture must be under 1.5 MB.").regex(/^(evidence:[0-9a-f-]{36}$|data:image\/(png|jpeg);base64,)/, "Use a PNG or JPEG picture.").nullable();

export const signatorySchema = z.object({
  name: text(120).min(1, "Enter the signatory's name"),
  title: text(200),
  signature: picture,
  stamp: picture,
});
export type Signatory = z.infer<typeof signatorySchema>;
const wordingSchema = z.object({ line: text(60).min(1, "Enter the line under Certificate"), opening: text(200).min(1, "Enter how the sentence starts") });
export type CertificateWording = z.infer<typeof wordingSchema>;

export const CERTIFICATE_STYLES = { committee: "Committee designs, one for each role", classic: "2025-26 design, the same for everyone" } as const;
export type CertificateStyle = keyof typeof CERTIFICATE_STYLES;
/** A term keeps the look it was issued in. */
export const startingStyle = (term: string): CertificateStyle => (/^2025\D(20)?26$/.test(term) ? "classic" : "committee");

export const certificateDesignSchema = z.object({
  /** Missing on designs saved before there was a choice: those are classic. */
  style: z.enum(["committee", "classic"]).optional(),
  signatories: z.array(signatorySchema).min(1, "Add at least one signatory").max(3),
  /** The next term's VPM, who signs certificates of the National General Assembly. */
  nga: signatorySchema.nullable().optional(),
  /** Replaces the drawn page, for a term with its own artwork. */
  background: picture,
  wording: z.object({ coordinator: wordingSchema, committee: wordingSchema, participant: wordingSchema }),
});
export type CertificateDesign = z.infer<typeof certificateDesignSchema>;

/** Who signs an activity's certificates: the President and VPA, or the next VPM for the NGA. Empty until they are saved. */
export const signersOf = (design: CertificateDesign | null, nga: boolean): Signatory[] => (!design ? [] : nga ? (design.nga ? [design.nga] : []) : design.signatories);

export const DEFAULT_WORDING: CertificateDesign["wording"] = {
  coordinator: { line: "of appreciation", opening: "For successfully coordinating" },
  committee: { line: "of appreciation", opening: "For successfully organizing" },
  participant: { line: "of participation", opening: "For participating in" },
};

export type IssuedCertificate = {
  number: string;
  token: string;
  /** As printed; a later change of name doesn't alter it. */
  name: string;
  issuedAt: string;
  issuedBy: string;
  cancelledAt: string | null;
  emailedAt: string | null;
};
/** What a participant row keeps in its metadata column; name and email are for people without an account. */
export type ParticipantDetails = { name?: string; email?: string; institution?: string; certificate?: IssuedCertificate };

const LETTER: Record<CertificateRole, string> = { coordinator: "C", committee: "O", participant: "P" };
/** MSAP-P-RE-00020-26: role, committee, the row's own number, year. Never reused, because the row's number never is. */
export const certificateNumber = (rowId: number, role: CertificateRole, committee: string | null, year: number): string =>
  `MSAP-${LETTER[role]}-${committee ? committee.slice(3) : "GEN"}-${String(rowId).padStart(5, "0")}-${String(year % 100).padStart(2, "0")}`;
export const certificateRowId = (number: string): number | null => {
  const m = /^MSAP-[COP]-[A-Z]{2,5}-(\d{5,10})-\d{2}$/.exec(number.trim().toUpperCase());
  return m ? Number(m[1]) : null;
};

type Activity = { title: string; type: string; activityLevel: string | null; standingCommittee: string | null; startDate: Date | string | null; endDate: Date | string | null; mode: string | null; metadata: unknown };
const day = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function certificateWhen(a: Pick<Activity, "startDate" | "endDate" | "metadata">): string {
  if (!a.startDate) return "";
  if (activityDetails(a.metadata).monthOnly) return ` in ${new Date(a.startDate).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}`;
  const from = day(a.startDate), to = a.endDate ? day(a.endDate) : from;
  return from === to ? ` on ${from}` : ` from ${from} to ${to}`;
}

const KIND: Record<string, string> = { workshop: "workshop", seminar: "seminar", campaign: "campaign", training: "training", conference: "conference", community_service: "community service activity" };
/** The sentence on the certificate, in pieces so the title and councils print bold. */
export function certificateSentence(a: Activity, opening: string): Array<{ t: string; bold: boolean }> {
  const level = (a.activityLevel ?? "local").replace(/^./, (c) => c.toUpperCase());
  const field = a.standingCommittee && Object.hasOwn(COMMITTEES, a.standingCommittee) ? `${COMMITTEES[a.standingCommittee as keyof typeof COMMITTEES]} ` : "";
  const councils = activityDetails(a.metadata).localCouncils;
  const names = councils.map((c) => c.replace(/^MSA-Pakistan (.+) LC$/, "$1"));
  const plain = (t: string) => ({ t, bold: false }), bold = (t: string) => ({ t, bold: true });
  const by = !names.length ? [plain("by "), bold("MSA-Pakistan")]
    : names.length === 1 ? [plain("by "), bold(councils[0])]
      : names.length > 10 ? [plain(`collaboratively by ${names.length} Local Councils of MSA-Pakistan`)]
        : [plain("collaboratively by the Local Councils of "), bold(`${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`)];
  return [
    plain(`${opening} `), bold(`\u201c${a.title.trim()},\u201d`),
    plain(` ${/^[AEIO]/.test(level) ? "an" : "a"} ${level} ${field}${KIND[a.type] ?? "activity"} conducted `), ...by,
    plain(`${certificateWhen(a)}${a.mode === "online" ? ", held online" : ""}.`),
  ];
}
