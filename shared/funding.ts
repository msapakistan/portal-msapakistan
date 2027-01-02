/** Funding requests and declarations of interest (bylaws 15.4 and the finance guidelines 4.6 to 4.10 and 7). Where the two differ, the bylaws count. */
import { z } from "zod";
import { addDays } from "./departures";

export const VPF_LIMIT = 5_000, PRESIDENT_LIMIT = 15_000;
export const LEVELS = { vpf: "Vice President for Finances", president: "National President", eb: "Executive Board, two thirds" } as const;
export type Level = keyof typeof LEVELS;
export const LEVEL_IDS = Object.keys(LEVELS) as Level[];
/** The lowest office that may approve this amount. A request for money already spent is always for the whole board (4.10). */
export const levelFor = (amount: number, retrospective: boolean): Level => (retrospective || amount > PRESIDENT_LIMIT ? "eb" : amount > VPF_LIMIT ? "president" : "vpf");
/** The board looks at requests every two weeks and answers within five days of its meeting. */
export const answerBy = (askedOn: string) => addDays(askedOn, 19);

export const FUNDING_KINDS = { activity: "Activity or event", travel: "Travel", fee: "Registration or conference fee", guest: "Support for a speaker or guest", print: "Printing and promotion", equipment: "Equipment", other: "Something else" } as const;
export type FundingKind = keyof typeof FUNDING_KINDS;
export const FUNDING_STATES = { asked: "Waiting for a decision", approved: "Approved, to be paid", refused: "Not approved", paid: "Paid, receipts needed", done: "Closed with receipts", withdrawn: "Withdrawn" } as const;
export type FundingState = keyof typeof FUNDING_STATES;

const text = (max: number) => z.string().trim().max(max);
const rupees = z.number().int("Write whole rupees").min(0).max(100_000_000);
export const fundingInput = z.object({
  title: text(160).min(5, "Write what the money is for"), kind: z.enum(Object.keys(FUNDING_KINDS) as [FundingKind, ...FundingKind[]]),
  amount: rupees.min(1, "Enter the amount in PKR"), other: rupees,
  purpose: text(5000).min(30, "Describe the purpose and who benefits, in at least 30 characters"), costs: text(3000).min(3, "List what the money will be spent on"),
  neededOn: z.string().regex(/^20\d{2}-\d{2}-\d{2}$/, "Choose the day the money is needed"),
  /** Why a cost that was already paid should still be considered. */
  exception: text(1000),
});
export type FundingInput = z.infer<typeof fundingInput>;
export const pkr = (n: number) => `PKR ${n.toLocaleString("en-US")}`;
