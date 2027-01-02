/** Who registers for an NGA or SGA: members through their council, everyone else with the observer form (bylaws 8.1.14 to 8.1.25). */
import { z } from "zod";

/** 8.1.19, and staff of an institute (8.1.17 d). "both": the Organizing Committee and the Executive Board approve (8.1.20); the rest the Board alone (8.1.16). */
export const OBSERVER_KINDS = {
  student: { label: "Medical or health student who is not in MSA-Pakistan", both: true },
  guest: { label: "Invited guest", both: false },
  partner: { label: "Delegate of an organization in official relations with MSA-Pakistan", both: false },
  advisor: { label: "External advisor", both: false },
  faculty: { label: "Staff or faculty of a Local Council's institute", both: false },
} as const;
export type ObserverKind = keyof typeof OBSERVER_KINDS;
export const REGISTRATION_STATE = { waiting: "Waiting", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn" } as const;
export type RegistrationState = keyof typeof REGISTRATION_STATE;
export const OC_POSITION = "nga-oc";
export const OC_ROLES = ["Chairperson", "Member"] as const;

/** A decision, who took it, and whether the super admin stood in during the test period. */
export type Say = { by: string; at: string; standIn?: true };
export type Registration = {
  id: number; ref: string; sessionId: number; who: "member" | "observer"; userId: number | null;
  /** The institute of the council that decides; null when the national office does. */
  council: string | null; kind: ObserverKind | "member" | "official";
  name: string; email: string; phone: string; institution: string; programme: string;
  wantsVote: boolean; reason: string; needs: string;
  state: RegistrationState; oc: Say | null; eb: Say | null; note: string;
  paid: boolean; arrived: boolean; at: string; log: Array<{ at: string; by: string; what: string }>;
};
export const boardsNeeded = (r: Pick<Registration, "who" | "kind">): Array<"oc" | "eb"> => (r.who !== "observer" ? [] : OBSERVER_KINDS[r.kind as ObserverKind].both ? ["oc", "eb"] : ["eb"]);

const day = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose a date");
export const callInput = z.object({
  sessionId: z.number().int().positive(), opensOn: day, closesOn: day, observers: z.boolean(),
  /** What people read above the form: programme, place to stay, how to pay. */
  about: z.string().trim().max(4_000), fees: z.string().trim().max(1_000), places: z.number().int().min(1).max(5_000).nullable(),
  tell: z.boolean().default(false),
}).refine((c) => c.closesOn >= c.opensOn, { path: ["closesOn"], message: "The last day can't be before the first" });
export type CallInput = z.infer<typeof callInput>;
export type Call = Omit<CallInput, "tell">;

const reason = z.string().trim().min(10, "Write at least a sentence on why you want to take part").max(2_000), needs = z.string().trim().max(500).default("");
export const memberInput = z.object({ wantsVote: z.boolean(), phone: z.string().trim().max(40).default(""), reason, needs });
export const observerInput = z.object({
  kind: z.enum(Object.keys(OBSERVER_KINDS) as [ObserverKind, ...ObserverKind[]], "Choose what fits you"),
  name: z.string().trim().min(2, "Write your full name").max(150), email: z.string().trim().toLowerCase().email("Write a valid email address").max(255),
  phone: z.string().trim().min(7, "Write a phone number").max(40), institution: z.string().trim().min(2, "Write your institute or organization").max(255),
  programme: z.string().trim().max(200).default(""), reason, needs,
  notMember: z.literal(true, "This form is only for people who are not members of MSA-Pakistan"), agreed: z.literal(true, "Please agree to the use of your details"),
});
export const committeeInput = z.object({
  sessionId: z.number().int().positive(), name: z.string().trim().min(2, "Write the name").max(150), email: z.string().trim().toLowerCase().email("Write a valid email address").max(255),
  role: z.enum(OC_ROLES), chosenOn: day,
});
export const isOpen = (c: Pick<Call, "opensOn" | "closesOn"> | null, today: string) => Boolean(c && c.opensOn <= today && today <= c.closesOn);
