/** Official letters and MOUs: who may issue which kind, who signs it, and what the register keeps. */
import { z } from "zod";
import { accountTypeOf, hasFullAccess, type OfficialPosition } from "./officialPositions";

/**
 * own: the official who issues it. chair: the Chairperson of the Plenary.
 * vpm: the sitting VPM.
 * mou: the National President and the VPE, both needed.
 */
export type SignRule = "own" | "chair" | "vpm" | "mou";
export const DOCUMENT_TYPES = {
  appreciation: { label: "Letter of appreciation", code: "LOA", signs: "own" },
  thanks: { label: "Letter of thanks", code: "LOT", signs: "own" },
  proposal: { label: "Proposal", code: "PROP", signs: "own" },
  circular: { label: "Circular or notification", code: "NOTI", signs: "own" },
  letter: { label: "Other official letter", code: "LTR", signs: "own" },
  elected: { label: "Appointment letter, elected officials", code: "APPT", signs: "chair" },
  appointment: { label: "Appointment letter, selected officials", code: "APPT", signs: "vpm" },
  completion: { label: "Term completion letter", code: "TCL", signs: "vpm" },
  mou: { label: "Memorandum of understanding", code: "MOU", signs: "mou" },
} as const satisfies Record<string, { label: string; code: string; signs: SignRule }>;
export type DocumentType = keyof typeof DOCUMENT_TYPES;
export const DOCUMENT_TYPE_IDS = Object.keys(DOCUMENT_TYPES) as [DocumentType, ...DocumentType[]];
export const documentType = z.enum(DOCUMENT_TYPE_IDS);
export const SIGNED_BY: Record<SignRule, string> = {
  own: "The official who issues it", chair: "Chairperson of the Plenary", vpm: "Current Vice President for Members", mou: "National President and Vice President for External Affairs, both needed",
};
/** Letters about a person's service, which can be made from the lists of officials. */
export const SERVICE_TYPES: DocumentType[] = ["elected", "appointment", "completion"];
/** 2026-27 gives 2025-26. */
export const termBefore = (t: string): string => { const y = Number(t.slice(0, 4)); return `${y - 1}-${String(y % 100).padStart(2, "0")}`; };
/** A term ends on 30 September. From 1 October the new VPM issues the completion letters of the officials who have just left. */
export const completionProblem = (wanted: string, current: string): string | null =>
  wanted === termBefore(current) ? null : wanted >= current ? `The term ${wanted} ends on 30 September. Its completion letters can be issued from 1 October.` : `Completion letters are issued to the officials of the last term, ${termBefore(current)}. Add an older letter that is already signed as a PDF.`;
export const isService = (t: DocumentType): boolean => SERVICE_TYPES.includes(t);

/** Positions the permission table has a row for. */
export const ISSUER_POSITIONS: OfficialPosition[] = ["president", "vpi", "vpe", "vpa", "vpcb", "vpm", "vpf", "vpprc", "npo", "norp", "nora", "nome", "nore", "neo", "nowa", "supco", "national-team", "ci-coordinator", "lc-president", "lc-vpi", "lc-vpe", "lc-vpa", "lc-vpcb", "lc-vpm", "lc-vpf", "lc-vpprc", "lc-lpo", "lc-lorp", "lc-lora", "lc-lome", "lc-lore", "lc-leo", "lc-lowa"];
const LETTERS: DocumentType[] = ["appreciation", "thanks", "proposal", "circular", "letter"];
/** Until the President or super admin changes the table. */
export function startingTypes(position: string): DocumentType[] {
  if (position === "president") return DOCUMENT_TYPE_IDS.slice();
  if (position === "vpe") return [...LETTERS, "mou"];
  if (position === "vpm") return [...LETTERS, "elected", "appointment", "completion"];
  const group = accountTypeOf(position)?.id;
  if (group === "national-eb") return LETTERS;
  return group === "national-to" || group === "supco" ? ["appreciation", "thanks", "letter"] : [];
}
export type IssuerTable = Partial<Record<string, DocumentType[]>>;
type Person = { role?: string | null; officialPosition?: string | null; active?: boolean | null; termEnd?: string | Date | null } | null | undefined;
export const inOffice = (u: Person): boolean => Boolean(u && u.active !== false && (u.role === "official" || u.role === "admin") && !(u.termEnd && new Date(u.termEnd).getTime() < Date.now()));
export function typesFor(user: Person, table: IssuerTable): DocumentType[] {
  if (hasFullAccess(user)) return DOCUMENT_TYPE_IDS.slice();
  if (!inOffice(user) || !user!.officialPosition) return [];
  return table[user!.officialPosition] ?? startingTypes(user!.officialPosition);
}
/** The President, the Supervising Council and the VPM (Secretary General) see the whole register. */
export const seesAll = (user: Person): boolean => hasFullAccess(user) || (inOffice(user) && (user!.officialPosition === "supco" || user!.officialPosition === "vpm"));

const text = (max: number) => z.string().trim().max(max);
const day = z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose the date");
const id = z.number().int().positive();
export const term = z.string().trim().regex(/^20\d{2}(-\d{2})?$/, "Write the term like 2026-27");
export const GROUPS = { eb: "National Executive Board and Team of Officials", team: "National Team", council: "Local council" } as const;
export type ServiceGroup = keyof typeof GROUPS;

const fields = {
  type: documentType,
  /** The date printed on it. */
  on: day,
  term,
  /** Subject line; for an MOU, what it is about. */
  title: text(200).min(3, "Enter a subject"),
  recipient: z.object({ name: text(190).min(1, "Enter who it is for"), detail: text(300), userId: id.nullable(), email: z.union([z.literal(""), z.email("The email address is not complete")]).optional() }),
  /** Email the signed PDF as soon as everyone has signed. */
  mail: z.boolean().optional(),
  /** Signatures only, without the stamps of the offices. */
  noStamp: z.boolean().optional(),
  position: text(150),
  council: text(120),
  group: z.enum(["eb", "team", "council"]).nullable(),
  partnerId: id.nullable(),
  /** MOU: the first and last day it is in force. */
  from: day.nullable(),
  until: day.nullable(),
  /** The MOU that this one renews. */
  renews: id.nullable().optional(),
};
type Base = { type: DocumentType; position: string; group: ServiceGroup | null; partnerId: number | null; from: string | null; until: string | null };
const checks = <T extends z.ZodType<Base>>(s: T) => s
  .refine((d) => !isService(d.type) || (d.position && d.group), { message: "Enter the position and the kind of official", path: ["position"] })
  .refine((d) => d.type !== "mou" || d.partnerId, { message: "Choose the partner", path: ["partnerId"] })
  .refine((d) => d.type !== "mou" || d.from, { message: "Enter the day the MOU starts", path: ["from"] })
  .refine((d) => !d.from || !d.until || d.until >= d.from, { message: "The MOU ends before it starts", path: ["until"] });
export const documentInput = checks(z.object({ ...fields,
  body: text(30_000).min(10, "Write the text"),
  /** The person who signs, where the portal can't tell: another issuer, the Chairperson, or a VPM who has just been elected. */
  signerId: id.nullable(),
  /** Chosen by the super admin in the test period, in place of the people the rule names. */
  signerIds: z.array(id).max(6, "Choose up to six people").optional(),
}));
export type DocumentInput = z.infer<typeof documentInput>;
export const pdfFile = z.object({ name: text(120).min(1), data: z.string().max(5_600_000, "The PDF must be under 4 MB.").regex(/^data:application\/pdf;base64,JVBERi/, "Choose a PDF file.") });
/** A letter or MOU that was signed on paper or before the portal. */
export const signedInput = checks(z.object({ ...fields, number: text(64), signers: z.array(z.object({ name: text(120).min(1, "Enter who signed"), position: text(200) })).min(1, "Enter who signed").max(10) }));
export type SignedInput = z.infer<typeof signedInput>;

export const SIGNER_ROLES = { signer: "Signatory", invited: "Invited signatory", contact: "Contact person" } as const;
export type SignerRole = keyof typeof SIGNER_ROLES;
export type Signer = { userId: number | null; name: string; position: string; as: SignerRole; signature: string | null; stamp: string | null; at: string | null; /** The super admin who signed in this person's place, during the test period. */ behalf?: { id: number; name: string } | null; /** Printed under the signature. */ contact?: SignerContact };
/** How to reach an official, as printed under their signature. Empty is not printed. */
export const signerContact = z.object({
  email: z.union([z.literal(""), z.email("The email address is not complete").max(190)]),
  phone: z.string().trim().max(30).regex(/^(\+?[\d\s()-]{7,30})?$/, "Write the number with digits, such as +92 300 0000000"),
});
export type SignerContact = z.infer<typeof signerContact>;
export const behalfLine = (s: Pick<Signer, "name" | "behalf">): string => `Signed by the Super Admin on behalf of ${s.name}`;
export const DOCUMENT_STATUS = { draft: "Draft", signing: "Waiting for signatures", final: "Signed", cancelled: "Cancelled" } as const;
export type DocumentStatus = keyof typeof DOCUMENT_STATUS;
export type OfficialDocument = Omit<DocumentInput, "signerId"> & {
  id: number; number: string | null; token: string; status: DocumentStatus; signerId: number | null; signers: Signer[];
  /** The signed PDF. */
  file: { key: string; name: string } | null;
  /** An MOU with the partner's signature as well. */
  copy: { key: string; name: string } | null;
  uploaded: boolean; createdBy: { id: number; name: string; position: string }; createdAt: string; finalAt: string | null;
  log: Array<{ at: string; by: string; what: string }>;
  mails?: Array<{ at: string; to: string; from: string | null; by: string; why: string | null }>;
};

export const PARTNER_KINDS = { national: "National organization", international: "International organization", university: "University or college", hospital: "Hospital", government: "Government body", company: "Company", other: "Other" } as const;
export type PartnerKind = keyof typeof PARTNER_KINDS;
export const partnerInput = z.object({
  name: text(190).min(2, "Enter the partner's name"), kind: z.enum(Object.keys(PARTNER_KINDS) as [PartnerKind, ...PartnerKind[]]),
  website: z.string().trim().max(300).regex(/^https?:\/\/\S+$/i, "A link starts with https://").nullable(), contact: text(300), notes: text(3000),
  /** Where emails to the partner go. */
  email: z.union([z.literal(""), z.email("The partner's email address is not complete").max(320)]).optional(),
  history: z.array(z.object({ on: day, text: text(500).min(1, "Write what happened") })).max(200),
});
export type PartnerInput = z.infer<typeof partnerInput>;
export const PAPER_KINDS = { letter: "Official letter", email: "Email", mou: "Agreement or annex", report: "Report", other: "Other document" } as const;
export const PAPER_FROM = { us: "From MSA-Pakistan", them: "From the partner" } as const;
/** A letter, email or other paper kept with a partner, as a PDF or a picture. */
export const paperInput = z.object({ kind: z.enum(["letter", "email", "mou", "report", "other"]), title: text(200).min(3, "Enter what it is about"), on: day, from: z.enum(["us", "them"]) });
export type Paper = z.infer<typeof paperInput> & { id: number; key: string; name: string; by: string; at: string };
/** An email to the partner about renewing an MOU, in the name of the official who sends it. */
export const renewalMail = z.object({ to: z.email("Enter the partner's email address").max(320), subject: text(200).min(3, "Enter the subject"), body: text(6000).min(20, "Write the email"), attach: z.boolean() });
export function renewalText(m: { title: string; from: string | null; until: string | null }, partner: string, today: string, me: { name: string; position: string }): { subject: string; body: string } {
  const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const end = !m.until ? "" : m.until < today ? ` ended on ${day(m.until)}` : ` ends on ${day(m.until)}`;
  return {
    subject: `Renewal of our MOU: ${m.title}`.slice(0, 200),
    body: [
      `Dear ${partner} team,`, "Greetings from the Medical Students' Association of Pakistan (MSA-Pakistan).",
      `Our Memorandum of Understanding "${m.title}"${m.from ? `, in force since ${day(m.from)},` : ""}${end || " is open for review"}. We thank you for your support and would like to renew it for another term.`,
      "Please let us know whether you agree to the renewal and whether you would like to change anything in the text. We will then prepare the renewed MOU for both parties to sign.",
      "We look forward to your reply.", ["Kind regards,", me.name, me.position].filter(Boolean).join("\n"),
    ].join("\n\n"),
  };
}
/** What we did together, taken from the portal's own lists. */
export const PROGRAM_KINDS = { activity: "Activity", event: "Event", project: "Project", training: "Training" } as const;
export const programRef = z.object({ kind: z.enum(["activity", "event", "project", "training"]), id });
export type ProgramRef = z.infer<typeof programRef>;
export const programKey = (p: ProgramRef) => `${p.kind}:${p.id}`;
export type Program = ProgramRef & { title: string; on: string | null };
export type Partner = PartnerInput & { id: number; papers?: Paper[]; programs?: Program[]; /** Programs that only look like ours. */ notOurs?: string[] };

export type Standing = "coming" | "active" | "ending" | "ended";
export const STANDING: Record<Standing, string> = { coming: "Not started", active: "In force", ending: "Ends within 60 days", ended: "Ended" };
/** Days as 2026-10-31. */
export function mouStanding(d: { from: string | null; until: string | null }, today: string): Standing {
  if (d.from && d.from > today) return "coming";
  if (!d.until) return "active";
  if (d.until < today) return "ended";
  return (Date.parse(d.until) - Date.parse(today)) / 86_400_000 <= 60 ? "ending" : "active";
}

/** {name}, {position}, {council} and {term} are filled in for each person. */
export const fillText = (t: string, v: { name: string; position: string; council: string; term: string }): string =>
  t.replace(/\{(name|position|council|term)\}/g, (_, k: keyof typeof v) => v[k]).replace(/ of (?=[,.]| for)/g, " ");
export const STARTING_TEXT: Record<DocumentType, { title: string; body: string }> = {
  appreciation: { title: "Letter of appreciation", body: "On behalf of the Medical Students' Association of Pakistan, I would like to express our sincere appreciation to **{name}** for " },
  thanks: { title: "Letter of thanks", body: "On behalf of the Medical Students' Association of Pakistan, I thank **{name}** for " },
  proposal: { title: "", body: "" }, circular: { title: "", body: "" }, letter: { title: "", body: "" },
  elected: { title: "Appointment as {position}", body: "This is to confirm that **{name}** was elected by the Plenary of the National General Assembly as **{position}** of the Medical Students' Association of Pakistan for the term {term}.\n\nThe duties and powers of this position are those in the Constitution and Bylaws of MSA-Pakistan.\n\nWe congratulate you and wish you a successful term." },
  appointment: { title: "Appointment as {position}", body: "We are pleased to appoint **{name}** as **{position}** of {council} for the term {term}.\n\nThe duties of this position are those in the Constitution and Bylaws of MSA-Pakistan. The appointment ends with the term, or earlier by resignation or by a decision under the bylaws.\n\nWe congratulate you and look forward to working with you." },
  completion: { title: "Completion of term {term}", body: "This is to certify that **{name}** served as **{position}** of {council} for the term {term} and has completed the term.\n\nWe thank you for your service to the Medical Students' Association of Pakistan and wish you every success." },
  mou: { title: "", body: "**1. Purpose**\n\n\n**2. What MSA-Pakistan will do**\n\n\n**3. What the partner will do**\n\n\n**4. Duration and ending**\n\n" },
};

/** The line at the top of a letter: the office of the official who signs it. Members have none. */
export function officeLine(position: string | null | undefined): string | null {
  const p = position?.trim().replace(/, MSA-Pakistan$/, "");
  if (!p || /^Member\b/.test(p) || p === "Official") return null;
  if (/^Supervising Council/.test(p)) return "Office of the Supervising Council";
  if (/^National Office|^National Team/.test(p)) return "National Office";
  return `Office of the ${p.replace(/^National President/, "President")}`;
}
