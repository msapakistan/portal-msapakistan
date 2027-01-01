import { ACCOUNT_TYPES } from "./officialPositions";

type Person = { role?: string | null; officialPosition?: string | null; localCouncil?: string | null; active?: boolean | null; termEnd?: string | Date | null };

const EB = [...ACCOUNT_TYPES.find((t) => t.id === "lc-eb")!.positions, "ci-coordinator"] as string[];

/** A council's Executive Board, or the coordinator of an institute that has none yet, until their term ends. */
export function isCouncilBoard(user: Person | null | undefined): boolean {
  if (user?.role !== "official" || user.active === false || !user.localCouncil?.trim()) return false;
  return EB.includes(user.officialPosition ?? "") && !(user.termEnd && new Date(user.termEnd).getTime() < Date.now());
}

/** Only the council's President or Coordinator starts a change; the rest of the board can look and download. */
export const canStartEdit = (user: Person | null | undefined): boolean =>
  isCouncilBoard(user) && ["lc-president", "ci-coordinator"].includes(user!.officialPosition ?? "");

/** Details a council may ask to have corrected. The sign-in email and membership ID stay with the National Office. */
export const REQUEST_FIELDS = {
  name: "Full name",
  phone: "Phone",
  institution: "Institution",
  localCouncil: "Local council",
  discipline: "Programme",
  yearOfStudy: "Year of study",
  graduationYear: "Graduation year",
} as const;
export type RequestField = keyof typeof REQUEST_FIELDS;
/** Moving a member to another council is the member's own request, with evidence. */
export const COUNCIL_REQUEST_FIELDS = (Object.keys(REQUEST_FIELDS) as RequestField[]).filter((f) => f !== "localCouncil");

export const TRANSFER_REASON = { migration: "Migration to another college", readmission: "Readmission" } as const;
export type TransferReason = keyof typeof TRANSFER_REASON;
export const MAX_EVIDENCE_FILES = 3;
/** Per file, as a data URL: about 1.5 MB. */
export const MAX_EVIDENCE_CHARS = 2_100_000;

/** Waiting for the member, then for the National Office; the rest are final. */
export const REQUEST_STATE = {
  member: "Waiting for the member",
  office: "Waiting for the National Office",
  approved: "Approved",
  declined: "Declined by the member",
  rejected: "Not approved by the National Office",
  withdrawn: "Withdrawn",
} as const;
export type RequestState = keyof typeof REQUEST_STATE;
