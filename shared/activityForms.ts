/**
 * The two forms of an activity (bylaws 16). The NEF proposes it; once approved and held, the NRF reports it.
 * They are separate modules, joined by the activity: an NRF always belongs to one approved NEF or activity.
 */
import { z } from "zod";
import { ACTIVITY_LEVELS, ACTIVITY_MODES, COMMITTEE_IDS } from "./activities";

export const MAX_COORDINATORS = 3;
/** §16.1: proposed at least this many days before the start. §11.5.15: answered within as many. */
export const NEF_DAYS = 14;

const text = (max: number) => z.string().trim().max(max);
const day = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose the dates of the activity");
const whole = z.number().int().min(0).max(2_000_000_000).nullable();

export const nefInput = z.object({
  title: text(255).min(3, "Enter the name of the activity"),
  description: text(20_000).min(20, "Describe the activity in a few sentences"),
  objectives: text(5_000),
  activityLevel: z.enum(ACTIVITY_LEVELS),
  standingCommittee: z.enum(COMMITTEE_IDS).nullable(),
  localCouncils: z.array(text(255).min(1)).max(80),
  coordinators: z.array(z.object({ name: text(255).min(2, "Enter each coordinator's name"), contact: text(320) })).min(1, "Add at least one activity coordinator").max(MAX_COORDINATORS, `The bylaws allow at most ${MAX_COORDINATORS} activity coordinators`),
  startDate: day,
  endDate: day,
  venue: text(500),
  city: text(100),
  mode: z.enum(ACTIVITY_MODES),
  maxParticipants: whole,
  /** Asked from the national treasury; 0 or null when none is needed. */
  budget: whole,
  budgetUse: text(3_000),
  sdgs: z.array(z.number().int().min(1).max(17)).max(17),
}).superRefine((a, ctx) => {
  if (a.endDate < a.startDate) ctx.addIssue({ code: "custom", message: "The end date is before the start date" });
  if (a.activityLevel === "local" && a.localCouncils.length > 2) ctx.addIssue({ code: "custom", message: "An activity of three or more councils is a national activity (bylaws 16.7)" });
  if (a.budget && !a.budgetUse) ctx.addIssue({ code: "custom", message: "Write what the budget is for" });
});
export type NefInput = z.infer<typeof nefInput>;

export type Approval = { by: string; at: string };
/** What an activity keeps of its NEF besides its own columns. */
export type NefDetails = { objectives: string; coordinators: NefInput["coordinators"]; budgetUse: string; vpf: Approval | null; president: Approval | null; decidedBy: string | null; /** The ID in the forms used before the portal. */ reference?: string };
export function nefDetails(metadata: unknown): NefDetails | null {
  const nef = (metadata as { nef?: Partial<NefDetails> } | null)?.nef;
  return nef ? { objectives: nef.objectives ?? "", coordinators: nef.coordinators ?? [], budgetUse: nef.budgetUse ?? "", vpf: nef.vpf ?? null, president: nef.president ?? null, decidedBy: nef.decidedBy ?? null, reference: nef.reference } : null;
}

export const NEF_STAGE = { submitted: "Waiting for the decision", changes: "Changes asked", approved: "Approved", rejected: "Not approved", withdrawn: "Withdrawn" } as const;
export type NefStage = keyof typeof NEF_STAGE;
export const nefStage = (status: string): NefStage =>
  status === "submitted" ? "submitted" : status === "under_review" || status === "draft" ? "changes" : status === "rejected" ? "rejected" : status === "cancelled" ? "withdrawn" : "approved";

export const MAX_REPORT_FILES = 4;
export const nrfInput = z.object({
  summary: text(10_000).min(20, "Write what took place in a few sentences"),
  participants: whole.refine((n): boolean => n !== null, "Enter the number of participants"),
  outcomes: text(5_000),
  impact: text(5_000),
  feedback: text(5_000),
  challenges: text(5_000),
  recommendations: text(5_000),
  budgetActual: whole,
  /** Files that stay from the report as it was. */
  keep: z.array(z.string().max(80)).max(MAX_REPORT_FILES),
});
export type NrfInput = z.infer<typeof nrfInput>;

export const NRF_STAGE = { due: "Report due", submitted: "Waiting for the review", changes: "Changes asked", approved: "Approved" } as const;
export type NrfStage = keyof typeof NRF_STAGE;
export const nrfStage = (status: string): NrfStage => (status === "approved" ? "approved" : status === "submitted" ? "submitted" : "changes");

/** Statuses in which an approved activity can be reported. */
export const REPORTABLE = ["approved", "preparation", "registration_open", "registration_closed", "in_progress", "reporting"] as const;
