/** A local council's standing, key dates, history and officials. */
import { z } from "zod";
import { accountTypeOf } from "./officialPositions";

export const COUNCIL_STATUS = {
  permanent: "Permanent LC",
  temporary: "Temporary LC",
  candidate: "Candidate LC",
  coordinator: "Coordinator Institute",
  /** No MBBS or BDS degree: takes part in activities, has no vote (bylaws 5.33). */
  observer: "Observer Institute",
  suspended: "Suspended",
  closed: "Closed",
} as const;
export type CouncilStatus = keyof typeof COUNCIL_STATUS;

/** The first four happen once per council; a new date replaces the old one. */
export const COUNCIL_EVENTS = {
  established: "Established",
  candidate: "Became Candidate LC",
  temporary: "Became Temporary LC",
  permanent: "Became Permanent LC",
  noc: "NOC from the college",
  support: "Letter of support",
  recognised: "Recognised by the college",
  activity: "First activity",
  other: "Other",
} as const;
export type CouncilEvent = keyof typeof COUNCIL_EVENTS;
export const ONCE: CouncilEvent[] = ["established", "candidate", "temporary", "permanent"];
export const UPGRADES: CouncilEvent[] = ["candidate", "temporary", "permanent"];

/** 2023-05-12, or 2023-05 when only the month is known. */
export const partialDate = z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/, "Write the date like 2023-05-12, or 2023-05 for a month");

const text = (max: number) => z.string().trim().max(max);
export const councilProfileSchema = z.object({
  status: z.enum(Object.keys(COUNCIL_STATUS) as [CouncilStatus, ...CouncilStatus[]]).nullable(),
  city: text(100),
  province: text(100),
  firstMember: z.object({ on: partialDate, name: text(255) }).nullable(),
  history: z.array(z.object({
    event: z.enum(Object.keys(COUNCIL_EVENTS) as [CouncilEvent, ...CouncilEvent[]]),
    on: partialDate.nullable(),
    note: text(500),
  })).max(200),
  officials: z.array(z.object({
    term: text(20).min(1, "Enter the official's term"),
    name: text(255).min(1, "Enter the official's name"),
    position: text(150).min(1, "Enter the official's position"),
    /** The last day in office, when that came before the end of the term. */
    until: partialDate.optional(),
  })).max(1000),
});
export type CouncilProfile = z.infer<typeof councilProfileSchema>;

/** Councils that are not Coordinator Institutes, by short name (msapakistan.org and the President, Jan 2 2027). */
export const STARTING_STATUS: Record<string, CouncilStatus> = Object.fromEntries((Object.entries({
  permanent: ["AFMDC", "CKMC", "CMC", "FMU", "RIHS", "RLMC", "RMU", "SCM", "SMC", "SMDC", "SZMC"],
  temporary: ["AJKMC", "DGKMC", "KIMS"],
  candidate: ["ADMC", "BUHSC", "IIDC", "MIMC"],
  observer: ["LCWU"],
}) as Array<[CouncilStatus, string[]]>).flatMap(([status, list]) => list.map((short) => [short, status])));

export const EMPTY_PROFILE: CouncilProfile = { status: null, city: "", province: "", firstMember: null, history: [], officials: [] };

export function showPartialDate(on: string | null | undefined): string {
  if (!on) return "Date not known";
  const full = on.length > 7;
  return new Date(full ? on : `${on}-01`).toLocaleDateString("en-GB", { ...(full && { day: "numeric" }), month: "long", year: "numeric", timeZone: "UTC" });
}

/** Council histories are for the national team, not for other councils' officials. */
export function isNationalOfficial(user: { role?: string | null; officialPosition?: string | null } | null | undefined): boolean {
  if (user?.role === "superadmin" || user?.role === "admin") return true;
  if (user?.role !== "official" || user.officialPosition === "ci-coordinator") return false;
  return ["national-team", "national-eb", "national-to", "supco"].includes(accountTypeOf(user.officialPosition)?.id ?? "");
}

/** Papers from the college, each with its date and version. */
export const COUNCIL_DOCUMENTS = { noc: COUNCIL_EVENTS.noc, support: COUNCIL_EVENTS.support, recognised: COUNCIL_EVENTS.recognised, appreciation: "Letter of appreciation", permission: "Permission or approval", other: "Other letter or document" } as const;
export type CouncilDocumentType = keyof typeof COUNCIL_DOCUMENTS;

/** A web address people can open; never javascript: or file:. */
export const webLink = z.string().trim().max(1000).regex(/^https?:\/\/[^\s/]+\.[^\s]+$/i, "Paste the full link, starting with https://");

export const councilDocumentInput = z.object({
  type: z.enum(Object.keys(COUNCIL_DOCUMENTS) as [CouncilDocumentType, ...CouncilDocumentType[]]),
  title: text(200),
  /** The letter's own number. */
  reference: text(100),
  on: partialDate.nullable(),
  /** Empty gives the next number for this type. */
  version: z.number().int().min(1).max(999).nullable(),
  link: webLink.nullable(),
});
export type CouncilDocumentInput = z.infer<typeof councilDocumentInput>;
export type CouncilDocument = Omit<CouncilDocumentInput, "version"> & {
  id: number;
  version: number;
  file: { key: string; name: string } | null;
  addedBy: string;
  addedAt: string;
  /** Uploaded by the council itself, whose President or Coordinator may change it. */
  byCouncil?: boolean;
};
export const MAX_PAPER_MB = 4, MAX_PAPERS = 100;

/** Two spellings of one person's name: no titles, dots, capitals or extra spaces. */
export const personKey = (name: string | null | undefined): string =>
  (name ?? "").toLowerCase().replace(/[^a-z0-9\u00c0-\uffff ]/g, " ").replace(/^\s*(dr|mr|ms|mrs|miss)\s+/, "").replace(/\s+/g, " ").trim();
