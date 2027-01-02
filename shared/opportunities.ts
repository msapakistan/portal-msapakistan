/** Positions and other opportunities members can apply for. */
import { z } from "zod";
import { councilPost, COUNCIL_POST_IDS, type CouncilPost } from "./councilPosts";
import type { OfficialPosition } from "./officialPositions";

export const OPPORTUNITY_TYPES = {
  position: "Position in MSA-Pakistan",
  council: "Local council positions",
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
export const APPLICATION_STATUS = { submitted: "Sent", review: "Under review", clarify: "Clarification needed", interview: "Interview", noshow: "Missed the interview", withheld: "Decision withheld", accepted: "Accepted", rejected: "Not selected", withdrawn: "Withdrawn" } as const;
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
  /** Local council positions only: the term the officials will serve. */
  term: z.string().trim().regex(/^20\d{2}-\d{2}$/, "Write the term like 2026-27").nullable().default(null),
}).refine((o) => o.type !== "council" || o.term, { message: "Write the term like 2026-27", path: ["term"] });
export type OpportunityInput = z.infer<typeof opportunityInput>;
export type Opportunity = OpportunityInput & { id: number; createdAt: string; createdBy: string };
/** Someone who knows the applicant and agreed to be asked. */
export const referenceInput = z.object({ name: text(120).min(2, "Write the name of your reference"), email: z.string().trim().max(200).email("Write the email address of your reference"), relation: text(200).min(2, "Say how this person knows you") });
export type Reference = z.infer<typeof referenceInput> & { askedAt?: string | null; answer?: { recommends: boolean; note: string; by: string; at: string } | null };
export const applicationInput = z.object({ opportunityId: z.number().int().positive(), text: text(3000).min(20, "Write at least a sentence about why you are applying"), cvId: z.number().int().positive().nullable(),
  /** Local council positions only: first choice, then second. */
  posts: z.array(councilPost).max(2).refine((p) => new Set(p).size === p.length, "Choose two different positions").default([]),
  reference: referenceInput.nullable().default(null) });
/** The member's answer when a clarification was asked for. */
export const replyInput = z.object({ id: z.number().int().positive(), text: text(3000).min(5, "Write your answer") });

export const ENDORSEMENT = { yes: "Endorsed", reservations: "Endorsed with reservations", no: "Not endorsed" } as const;
export const endorsementInput = z.object({ id: z.number().int().positive(), answer: z.enum(["yes", "reservations", "no"]), note: text(1000) })
  .refine((e) => e.answer === "yes" || e.note.length >= 5, { message: "Please explain your answer in the comment", path: ["note"] });
export type Endorsement = { answer: keyof typeof ENDORSEMENT; note: string; by: string; at: string };
export const interviewInput = z.object({
  on: z.string().regex(/^20\d{2}-\d{2}-\d{2}$/, "Choose the day of the interview"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose the time of the interview"),
  link: z.string().trim().max(500).regex(/^https?:\/\/\S+$/i, "A link starts with https://").nullable(),
});
export type Interview = z.infer<typeof interviewInput>;

/** What an interviewer scores from 1 to 5, as on the association's interview feedback form. */
export const CRITERIA = { communication: "Communication", knowledge: "Knowledge of the position", leadership: "Leadership", motivation: "Motivation", professionalism: "Professionalism" } as const;
export type Criterion = keyof typeof CRITERIA;
export const CRITERION_IDS = Object.keys(CRITERIA) as Criterion[];
export const RECOMMENDATION = { yes: "Select", maybe: "Select with reservations", no: "Do not select" } as const;
const mark = z.number().int().min(1, "Give every point a score from 1 to 5").max(5);
export const scoreInput = z.object({
  id: z.number().int().positive(), marks: z.object({ communication: mark, knowledge: mark, leadership: mark, motivation: mark, professionalism: mark }),
  recommendation: z.enum(["yes", "maybe", "no"]), strengths: text(1000), improve: text(1000), note: text(1000),
});
export type Score = Omit<z.infer<typeof scoreInput>, "id"> & { userId: number; by: string; at: string };
export const averageOf = (scores: Score[]): number | null => {
  const all = scores.flatMap((s) => CRITERION_IDS.map((c) => s.marks[c]));
  return all.length ? Math.round((all.reduce((a, b) => a + b, 0) / all.length) * 10) / 10 : null;
};
/** The national official who works with each council post, and so interviews for it. */
export const INTERVIEWER: Record<CouncilPost, OfficialPosition> = {
  president: "president", vpi: "vpi", vpe: "vpe", vpa: "vpa", vpcb: "vpcb", vpm: "vpm", vpf: "vpf", vpprc: "vpprc",
  lpo: "npo", lora: "nora", lome: "nome", lorp: "norp", leo: "neo", lore: "nore", lowa: "nowa",
};

/** What the portal sends by itself, and the links new officials get. */
export const AUTOMATIC = {
  welcome: "Welcome messages to new council officials: on the day, after 3 days and after a week",
  interview: "A reminder the day before an interview, to the applicant and the interviewer",
  endorsement: "A weekly reminder to LC Presidents and Coordinators with applicants to endorse",
  vacancy: "A reminder every Monday to councils with free positions, while applications are open",
} as const;
export type Automatic = keyof typeof AUTOMATIC;
const webLink = z.string().trim().max(500).regex(/^(https:\/\/\S+)?$/i, "A link starts with https://").default("");
const perPost = z.partialRecord(z.enum(COUNCIL_POST_IDS), webLink).default({});
export const recruitmentSettings = z.object({
  on: z.object({ welcome: z.boolean(), interview: z.boolean(), endorsement: z.boolean(), vacancy: z.boolean() }),
  groups: perPost, toolkits: perPost,
});
export type RecruitmentSettings = z.infer<typeof recruitmentSettings>;
export const START_SETTINGS: RecruitmentSettings = { on: { welcome: true, interview: true, endorsement: true, vacancy: true }, groups: {}, toolkits: {} };

export type Application = {
  id: number; opportunityId: number; userId: number; text: string; cvId: number | null;
  status: ApplicationStatus; note: string; appliedAt: string; decidedAt: string | null; decidedBy: string | null;
  /** Local council positions: the council applied in, the choices, and the one given. Missing on other applications. */
  council?: string; posts?: CouncilPost[]; post?: CouncilPost | null; endorsement?: Endorsement | null; interview?: Interview | null;
  /** The account of the official who interviews. */
  interviewerId?: number | null; scores?: Score[]; reference?: Reference | null; reply?: { text: string; at: string } | null;
  /** Automatic messages already sent, so that none goes out twice. */
  sent?: string[];
};
/** Still waiting for a final answer. */
export const isWaiting = (status: ApplicationStatus): boolean => ["submitted", "review", "clarify", "interview", "withheld"].includes(status);
/** New, or the member answered a question since the last decision. */
export const needsReading = (a: Pick<Application, "status" | "reply" | "decidedAt">): boolean => a.status === "submitted" || (a.status === "review" && Boolean(a.reply && a.reply.at > (a.decidedAt ?? "")));
/** Open, and the last day has not passed. `today` is the day in Pakistan. */
export const acceptsApplications = (o: Pick<Opportunity, "status" | "deadline">, today: string): boolean => o.status === "open" && (!o.deadline || o.deadline >= today);
