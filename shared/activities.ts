/** What the Activities page and the bulk import keep about an activity. */
import { z } from "zod";

export const ACTIVITY_TYPES = {
  activity: "General activity",
  workshop: "Workshop",
  seminar: "Seminar",
  community_service: "Community service",
  campaign: "Campaign",
  training: "Training",
  conference: "Conference",
} as const;
export const ACTIVITY_LEVELS = ["local", "national", "regional", "international"] as const;
export const ACTIVITY_MODES = ["in_person", "online", "hybrid"] as const;
export const ACTIVITY_STATUSES = ["draft", "submitted", "under_review", "approved", "rejected", "preparation", "registration_open", "registration_closed", "in_progress", "reporting", "evaluation", "completed", "cancelled"] as const;
export const COMMITTEES = {
  SCOPH: "Public Health",
  SCORA: "Sexual & Reproductive Health",
  SCOME: "Medical Education",
  SCORP: "Human Rights & Peace",
  SCOPE: "Professional Exchange",
  SCORE: "Research Exchange",
  SCOWA: "Social Welfare & Advocacy",
} as const;
export const COMMITTEE_IDS = Object.keys(COMMITTEES) as [keyof typeof COMMITTEES, ...Array<keyof typeof COMMITTEES>];

const text = (max: number) => z.string().trim().max(max);
const day = z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose the date again").nullable();
const whole = z.number().int().min(0).max(2_000_000_000).nullable();

export const activityInput = z.object({
  title: text(255).min(1, "Enter a title"),
  description: text(20_000),
  type: text(50).min(1),
  status: z.enum(ACTIVITY_STATUSES),
  activityLevel: z.enum(ACTIVITY_LEVELS),
  standingCommittee: z.enum(COMMITTEE_IDS).nullable(),
  startDate: day,
  endDate: day,
  /** Only the month of the start date is known. */
  monthOnly: z.boolean(),
  venue: text(500),
  city: text(100),
  mode: z.enum(ACTIVITY_MODES),
  maxParticipants: whole,
  budget: whole,
  localCouncils: z.array(text(255).min(1)).max(80),
  sdgs: z.array(z.number().int().min(1).max(17)).max(17),
  /** Part of the National General Assembly: the next term's VPM signs its certificates. */
  nga: z.boolean().default(false),
}).refine((a) => !a.startDate || !a.endDate || a.endDate >= a.startDate, "The end date is before the start date");
export type ActivityInput = z.infer<typeof activityInput>;

/** The parts of an activity kept in its metadata column. */
export type ActivityDetails = { localCouncils: string[]; sdgs: number[]; monthOnly: boolean; nga: boolean };
export function activityDetails(metadata: unknown): ActivityDetails {
  const m = (metadata && typeof metadata === "object" ? metadata : {}) as Partial<ActivityDetails> & { localCouncil?: unknown };
  // The first imports kept one council under localCouncil.
  const councils = Array.isArray(m.localCouncils) ? m.localCouncils : typeof m.localCouncil === "string" ? [m.localCouncil] : [];
  return { localCouncils: councils.map(String), sdgs: Array.isArray(m.sdgs) ? m.sdgs.map(Number) : [], monthOnly: m.monthOnly === true, nga: m.nga === true };
}
