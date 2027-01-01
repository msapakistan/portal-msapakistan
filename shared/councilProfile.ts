/** A local council's standing, key dates, history and officials. */
import { z } from "zod";
import { accountTypeOf } from "./officialPositions";

export const COUNCIL_STATUS = {
  permanent: "Permanent LC",
  temporary: "Temporary LC",
  candidate: "Candidate LC",
  coordinator: "Coordinator Institute",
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
  })).max(1000),
});
export type CouncilProfile = z.infer<typeof councilProfileSchema>;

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
