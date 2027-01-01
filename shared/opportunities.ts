/** Positions and other opportunities members can apply for. */
import { z } from "zod";

export const OPPORTUNITY_TYPES = {
  position: "Position in MSA-Pakistan",
  internship: "Internship or elective",
  exchange: "Exchange",
  research: "Research",
  scholarship: "Scholarship",
  volunteer: "Volunteering",
  conference: "Conference or workshop",
  other: "Other",
} as const;
export type OpportunityType = keyof typeof OPPORTUNITY_TYPES;
export const OPPORTUNITY_STATUS = { draft: "Draft", open: "Open", closed: "Closed" } as const;
export type OpportunityStatus = keyof typeof OPPORTUNITY_STATUS;
export const APPLICATION_STATUS = { submitted: "Sent", review: "Under review", accepted: "Accepted", rejected: "Not selected", withdrawn: "Withdrawn" } as const;
export type ApplicationStatus = keyof typeof APPLICATION_STATUS;

const text = (max: number) => z.string().trim().max(max);
export const opportunityInput = z.object({
  title: text(200).min(3, "Enter a title"),
  type: z.enum(Object.keys(OPPORTUNITY_TYPES) as [OpportunityType, ...OpportunityType[]]),
  description: text(5000).min(10, "Describe the opportunity"),
  /** Who can apply, one point per line. */
  requirements: text(3000),
  /** The council whose members may apply, or null for all members. */
  council: text(255).nullable(),
  places: z.number().int().min(1).max(999).nullable(),
  /** The last day to apply, in Pakistan. */
  deadline: z.string().regex(/^20\d{2}-\d{2}-\d{2}$/, "Choose the last day").nullable(),
  link: z.string().trim().max(500).regex(/^https?:\/\/\S+$/i, "A link starts with https://").nullable(),
  cvNeeded: z.boolean(),
  status: z.enum(["draft", "open", "closed"]),
});
export type OpportunityInput = z.infer<typeof opportunityInput>;
export type Opportunity = OpportunityInput & { id: number; createdAt: string; createdBy: string };
export const applicationInput = z.object({ opportunityId: z.number().int().positive(), text: text(3000).min(20, "Write at least a sentence about why you are applying"), cvId: z.number().int().positive().nullable() });
export type Application = {
  id: number; opportunityId: number; userId: number; text: string; cvId: number | null;
  status: ApplicationStatus; note: string; appliedAt: string; decidedAt: string | null; decidedBy: string | null;
};
/** Open, and the last day has not passed. `today` is the day in Pakistan. */
export const acceptsApplications = (o: Pick<Opportunity, "status" | "deadline">, today: string): boolean => o.status === "open" && (!o.deadline || o.deadline >= today);
