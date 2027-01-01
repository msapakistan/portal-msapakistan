/**
 * Elections and votes of an assembly: what can be voted on, by whom, and how a round is decided.
 * Majorities are those of bylaws 8.4.5; who votes is in 8.7.1, 8.7.2 and 11.13.8.
 */
import { z } from "zod";
import type { OfficialPosition } from "./officialPositions";

export const ELECTION_MAJORITY = {
  absolute: "Absolute majority: more than half of all votes, abstentions counted",
  two_thirds: "Two-thirds majority: at least double the votes against",
  simple: "Simple majority: more votes in favour than against",
  relative: "Relative majority: the most votes wins",
} as const;
export type ElectionMajority = keyof typeof ELECTION_MAJORITY;
export const ELECTORATE = {
  election: "Every registered voter (election votes)",
  plenary: "One vote for each Permanent and Temporary LC",
  heads: "Presidents of Permanent and Temporary LCs only",
} as const;
export type Electorate = keyof typeof ELECTORATE;
export const ELECTION_STAGE = { draft: "Being prepared", open: "Open for applications", voting: "Voting", finished: "Finished" } as const;
export type ElectionStage = keyof typeof ELECTION_STAGE;
export const CANDIDATE_STATE = { submitted: "With the CCC", valid: "Valid", invalid: "Invalid", withdrawn: "Withdrawn" } as const;
export type CandidateState = keyof typeof CANDIDATE_STATE;
export const MAX_CANDIDATE_FILES = 4;
/** Voters of one council that gave its plenary vote to another (bylaws 8.7.14: two councils at most, its own included). */
export const MAX_PROXIES = 1;

const text = (max: number) => z.string().trim().max(max);
const day = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose the date");

export const voteItemInput = z.object({
  section: text(120).min(1, "Enter the section"),
  title: text(300).min(2, "Enter what is voted on"),
  kind: z.enum(["people", "motion"]),
  /** The office that candidates stand for, when it is one of the portal's positions. */
  position: text(40),
  seats: z.number().int().min(1).max(20),
  majority: z.enum(["absolute", "two_thirds", "simple", "relative"]),
  electorate: z.enum(["election", "plenary", "heads"]),
  /** Shows how each council voted once the result is announced. Elections of officials are always secret (13.9.1). */
  open: z.boolean(),
  /** A Permanent LC that is absent may let another one vote for it (8.7.14). */
  proxies: z.boolean(),
  /** Members can send their candidature in the portal. */
  candidatures: z.boolean(),
  text: text(20_000),
}).superRefine((i, ctx) => {
  if (i.electorate === "election" && i.open) ctx.addIssue({ code: "custom", message: "Votes of registered voters are secret (bylaws 13.9.1)" });
  if (i.kind === "motion" && (i.seats !== 1 || i.candidatures)) ctx.addIssue({ code: "custom", message: "A motion has no seats or candidates" });
});
export type VoteItemInput = z.infer<typeof voteItemInput>;

export const electionInput = z.object({
  title: text(200).min(3, "Enter the name of the election"),
  term: text(20).min(4, "Enter the term, like 2026-27").transform((t) => t.replace("/", "-")),
  place: text(200),
  on: day,
  candidaturesUntil: day,
  votersUntil: day,
  about: text(5_000),
}).superRefine((e, ctx) => {
  if (e.votersUntil > e.on) ctx.addIssue({ code: "custom", message: "Voters have to be registered by the day of the vote" });
  if (e.candidaturesUntil > e.on) ctx.addIssue({ code: "custom", message: "Candidatures close on the day of the vote at the latest" });
});
export type ElectionInput = z.infer<typeof electionInput>;

export const candidatureInput = z.object({
  motivation: text(8_000).min(30, "Write your motivation letter in a few sentences"),
  plan: text(12_000).min(30, "Write your plan of action in a few sentences"),
});

// ── Counting ─────────────────────────────────────────────────

export const ABSTAIN = "abstain", NONE = "none";
/** One ballot as it is counted: "for", "against", "none", "abstain", or candidate ids joined by "+". */
export const ballotOf = (ids: number[]) => Array.from(new Set(ids)).sort((a, b) => a - b).join("+");

export type Count = {
  cast: number;
  abstained: number;
  against: number;
  rows: Array<{ id: number; votes: number; elected: boolean }>;
  /** For motions. */
  inFavour: number;
  passed: boolean | null;
  /** More candidates with equal votes than seats left. */
  tie: boolean;
};

export function countRound(item: Pick<VoteItemInput, "kind" | "seats" | "majority">, candidates: number[], tally: Record<string, number>): Count {
  const entries = Object.entries(tally), cast = entries.reduce((n, [, v]) => n + v, 0), abstained = tally[ABSTAIN] ?? 0;
  if (item.kind === "motion") {
    const inFavour = tally.for ?? 0, against = tally.against ?? 0;
    const passed = item.majority === "absolute" ? inFavour * 2 > cast : item.majority === "two_thirds" ? inFavour > 0 && inFavour >= 2 * against : inFavour > against;
    return { cast, abstained, against, rows: [], inFavour, passed, tie: false };
  }
  const against = tally[NONE] ?? 0;
  const votes = new Map(candidates.map((id) => [id, 0]));
  for (const [choice, n] of entries) for (const id of choice.split("+").map(Number)) if (votes.has(id)) votes.set(id, votes.get(id)! + n);
  const enough = (v: number) => v > 0 && (item.majority === "absolute" ? v * 2 > cast : item.majority === "two_thirds" ? v >= 2 * (cast - abstained - v) : v > against);
  const ranked = Array.from(votes, ([id, v]) => ({ id, votes: v })).sort((a, b) => b.votes - a.votes || a.id - b.id);
  const fit = ranked.filter((r) => enough(r.votes));
  const last = fit[item.seats - 1], next = fit[item.seats];
  // Equal votes at the last seat: nobody with that number is elected yet.
  const tie = Boolean(last && next && last.votes === next.votes);
  const elected = new Set((tie ? fit.filter((r) => r.votes > last.votes) : fit.slice(0, item.seats)).map((r) => r.id));
  return { cast, abstained, against, rows: ranked.map((r) => ({ ...r, elected: elected.has(r.id) })), inFavour: 0, passed: null, tie };
}

/** What is said when the result is announced (bylaws, Annex 3.2.2). */
export const announcement = (name: string, office: string, majority: ElectionMajority, term: string) =>
  `After counting of the votes, ${name} has been elected with ${{ absolute: "an absolute", two_thirds: "a two-thirds", simple: "a simple", relative: "a relative" }[majority]} majority to officially serve MSA-Pakistan as ${office} for the term ${term} on a voluntary basis.`;
export const OATH = "I, (name), solemnly declare to abide by the constitution & bylaws of MSA-Pakistan and the laws of the Islamic Republic of Pakistan. I pledge not to engage in or promote actions that could harm or undermine MSA-Pakistan, nor to allow others to use my position or name against the organization or the country. I will refrain from participating in any political or lobbying activities that conflict with the values and interests of MSA-Pakistan.";

// ── Templates ────────────────────────────────────────────────

const base: VoteItemInput = { section: "", title: "", kind: "motion", position: "", seats: 1, majority: "simple", electorate: "plenary", open: true, proxies: false, candidatures: false, text: "" };
const motion = (section: string, title: string, more: Partial<VoteItemInput> = {}): VoteItemInput => ({ ...base, section, title, ...more });
const team = (title: string, seats: number, text = ""): VoteItemInput => ({ ...base, section: "Plenary team and committees", kind: "people", title, seats, majority: "relative", text });
const office = (section: string, position: OfficialPosition, title: string): VoteItemInput => ({ ...base, section, kind: "people", position, title, majority: "absolute", electorate: "election", open: false, candidatures: true });

const EB = "Executive Board", TO = "Team of Officials", SUPCO = "Supervising Council", REPORTS = "Agenda and reports", STATUS = "Status of councils", TEXTS = "Constitution and bylaws";
const board: VoteItemInput[] = [
  office(EB, "president", "President"),
  office(EB, "vpi", "Vice President for Internal Affairs"),
  office(EB, "vpe", "Vice President for External Affairs"),
  office(EB, "vpa", "Vice President for Activities"),
  office(EB, "vpcb", "Vice President for Capacity Building"),
  office(EB, "vpm", "Vice President for Members (Secretary General)"),
  office(EB, "vpf", "Vice President for Finances"),
  office(EB, "vpprc", "Vice President for Public Relations and Communication"),
];
const officers: VoteItemInput[] = [
  office(TO, "npo", "National Public Health Officer (SCOPH)"),
  office(TO, "nora", "National Officer for Sexual and Reproductive Health and Rights, including HIV and AIDS (SCORA)"),
  office(TO, "norp", "National Officer on Human Rights and Peace (SCORP)"),
  office(TO, "nome", "National Officer on Medical Education (SCOME)"),
  office(TO, "neo", "National Exchange Officer (SCOPE)"),
  office(TO, "nore", "National Officer on Research Exchange (SCORE)"),
  office(TO, "nowa", "National Officer for Social Welfare and Advocacy (SCOWA)"),
];
const supco: VoteItemInput = { ...office(SUPCO, "supco", "Supervising Council members"), seats: 3 };
const plenaryTeam = [
  team("Chairperson of the plenary", 1, "Must have attended at least one earlier NGA (8.3.2). The Executive Board chairs until the Chairperson is elected (8.3.4)."),
  team("Vice Chairperson of the plenary", 1, "Must have attended at least one earlier NGA (8.3.2)."),
  team("Returning Officers", 4, "Preferably observers (8.3.8)."),
  team("Constitution Credential Committee", 3),
  team("Financial Committee", 3),
];
const upgrade = (from: string, to: string) => motion(STATUS, `(Council) from ${from} to ${to}`, { majority: "two_thirds", text: "Name the council in the title, and give the CCC's recommendation here." });
const change = motion(TEXTS, "Change proposal 1", { majority: "two_thirds", proxies: true, text: "Clause:\n\nPresent text:\n\nProposed text:\n\nReason:" });
const host: VoteItemInput = { ...base, section: "Next NGA", kind: "people", title: "Host of the next National General Assembly", majority: "relative", text: "Only councils whose business plan the Executive Board approved (Annex 6)." };
const confidence = motion("Vote of no confidence", "Vote of no confidence against (name, position)", { majority: "two_thirds", electorate: "heads", open: false, text: "Started together by three LC Presidents, with their explanation (11.13). In favour means the official is removed at once." });

/** One vote of each kind, for the "Add a vote" list. */
export const ITEM_PRESETS: Array<{ label: string; item: VoteItemInput }> = [
  { label: "Motion, simple majority", item: motion("Motions", "Motion to ") },
  { label: "Change of the constitution or bylaws", item: change },
  { label: "Upgrade: Candidate LC to Temporary LC", item: upgrade("Candidate LC", "Temporary LC") },
  { label: "Upgrade: Temporary LC to Permanent LC", item: upgrade("Temporary LC", "Permanent LC") },
  { label: "Host of the next NGA", item: host },
  { label: "Vote of no confidence", item: confidence },
  { label: "Supervising Council", item: supco },
  ...[...board, ...officers].map((item) => ({ label: item.title, item })),
  ...plenaryTeam.map((item) => ({ label: item.title, item })),
  { label: "Other election of people", item: { ...base, kind: "people", section: "Elections", majority: "absolute", electorate: "election", open: false, candidatures: true, title: "Position" } },
];

export const ELECTION_TEMPLATES = {
  nga: {
    label: "Complete National General Assembly",
    hint: "Plenary team, agenda and reports, changes of the bylaws, Supervising Council, Executive Board, Team of Officials and the next host.",
    title: "National General Assembly",
    items: [
      ...plenaryTeam,
      motion(REPORTS, "Adoption of the agenda"),
      motion(REPORTS, "Adoption of the minutes of the previous NGA"),
      motion(REPORTS, "Adoption of the annual reports of the Executive Board and Team of Officials"),
      motion(REPORTS, "Adoption of the report of the Supervising Council"),
      motion(REPORTS, "Adoption of the financial report"),
      motion(REPORTS, "Adoption of the final report of the CCC", { text: "Until it is adopted, councils vote as in the preliminary report (8.7.7)." }),
      change, supco, ...board, ...officers, host,
    ],
  },
  ebto: { label: "Executive Board and Team of Officials", hint: "The eight board positions and seven national officers.", title: "Elections of the Executive Board and Team of Officials", items: [...board, ...officers] },
  supco: { label: "Supervising Council", hint: "Two or three members, elected together.", title: "Election of the Supervising Council", items: [supco] },
  special: { label: "Special election for a vacant position", hint: "At a Special General Assembly (11.14). The winner serves the rest of the term.", title: "Special election", items: [{ ...office(EB, "president", "Vacant position"), position: "" }] },
  bylaws: { label: "Changes of the constitution and bylaws", hint: "Each proposal is its own vote, two-thirds majority, with proxies for absent Permanent LCs.", title: "Change proposals", items: [change] },
  status: { label: "Upgrades of councils", hint: "Two-thirds majority for each council.", title: "Council upgrades", items: [upgrade("Candidate LC", "Temporary LC"), upgrade("Temporary LC", "Permanent LC")] },
  confidence: { label: "Vote of no confidence", hint: "Only Presidents of Permanent and Temporary LCs vote (11.13.8).", title: "Vote of no confidence", items: [confidence] },
  online: { label: "Urgent online vote between assemblies", hint: "Called by the Executive Board (8.7.15). One vote for each council with voting rights.", title: "Online vote", items: [motion("Motions", "Motion to ")] },
  empty: { label: "Empty", hint: "Add each vote yourself.", title: "Election", items: [] },
} satisfies Record<string, { label: string; hint: string; title: string; items: VoteItemInput[] }>;
export type ElectionTemplate = keyof typeof ELECTION_TEMPLATES;
/** What each kind of assembly usually votes on, most complete first. */
export const TEMPLATES_FOR: Record<"nga" | "sga" | "none", ElectionTemplate[]> = {
  nga: ["nga", "ebto", "supco", "bylaws", "status", "confidence", "empty"],
  sga: ["special", "ebto", "supco", "bylaws", "status", "confidence", "empty"],
  none: ["online"],
};
export const TEMPLATE_IDS = Object.keys(ELECTION_TEMPLATES) as [ElectionTemplate, ...ElectionTemplate[]];

/** Annex 1: candidatures close three weeks before the NGA. Voters are registered before the second plenary (8.7.5). */
export function startingDates(on: string): { candidaturesUntil: string; votersUntil: string } {
  const before = (days: number) => new Date(Date.parse(on) - days * 86_400_000).toISOString().slice(0, 10);
  return { candidaturesUntil: before(21), votersUntil: before(1) };
}

export const NGA_STEPS: Array<{ when: string; what: string }> = [
  { when: "4 weeks before", what: "Open the call for candidates and for voters." },
  { when: "3 weeks before", what: "Candidatures close. Change proposals have to be in." },
  { when: "2 weeks before", what: "The CCC checks every candidature and releases its preliminary report. Councils need their annual report in, and no debt over PKR 2,000, to vote." },
  { when: "First plenary", what: "Elect the Chairperson, Vice Chairperson, Returning Officers and committees with an open vote." },
  { when: "Before the second plenary", what: "Each council's voters are final. The CCC releases its final report, and its valid candidates contest the elections." },
  { when: "Second day", what: "Candidates present themselves." },
  { when: "Third day", what: "Debate of the candidates, then the secret ballots." },
  { when: "Last plenary", what: "Announce the results. The elected accept their position and take the oath." },
  { when: "For six months", what: "Keep the results (13.9.4). The portal doesn't let anyone delete them before that." },
];

// ── Who may stand (bylaws 13) ─────────────────────────────────

const GENERAL = [
  "Knows the structure and working of MSA-Pakistan",
  "Has coordinated at least one MSA-Pakistan activity",
  "Can work with social media and has regular access to the internet and email",
  "Writes and speaks English well",
  "Is available for online and physical meetings",
  "Has taken an active part in activities and trainings",
  "Has had no disciplinary action by the college or MSA-Pakistan",
  "Has served at least one term in the Executive Board or Team of Officials of a local council",
];
const year = "Member for at least 1 year, and a student or within 12 months of graduation";
const plans = "Should plan to attend an international General Assembly during the term";
export function criteriaFor(position: string): string[] {
  const one = [year, ...GENERAL, "Has attended at least one earlier NGA", plans];
  switch (position) {
    case "president": return ["Member for at least 2 years, and an MBBS student or within 1 year of graduation", ...GENERAL, "Has attended at least two earlier NGAs", "Is part of the MSA-Pakistan Executive Board", "Should plan to attend both international General Assemblies during the term"];
    case "vpf": return [...one, "Is good at finances and bookkeeping", "Has an active Pakistani bank account with online banking"];
    case "vpcb": return [...one, "Has attended an international training certified by MSA-Pakistan", "Is a trainer in the MSA-Pakistan Trainers' Pool"];
    case "supco": return ["Has served at least one term in the national Executive Board or Team of Officials (9.3.6)"];
    case "vpi": case "vpe": case "vpa": case "vpm": case "vpprc": return one;
    case "npo": case "nora": case "norp": case "nome": case "neo": case "nore": case "nowa": return one.filter((c) => !c.startsWith("Writes")).map((c) => (c.startsWith("Has coordinated") ? "Has coordinated at least one activity of this standing committee" : c));
    default: return [];
  }
}
export const CANDIDATURE_FILES = "CV of at most two pages, proof of enrolment, and proof of your positions and activities. Show your CNIC or passport to the Secretary General; don't upload it here.";

// ── Report of the Constitution Credential Committee ───────────

export const REPORT_KIND = { preliminary: "Preliminary report", final: "Final report" } as const;
export type ReportKind = keyof typeof REPORT_KIND;
export const cccReportInput = z.object({
  committee: z.array(z.object({ userId: z.number().int().positive().nullable(), name: text(255).min(2, "Enter the member's name"), role: text(120) })).max(10),
  foreword: text(5_000), observations: text(10_000), interpretations: text(10_000), conclusion: text(5_000),
  /** What the committee says about a motion, such as a change proposal or the upgrade of a council. */
  motions: z.array(z.object({ itemId: z.number().int().positive(), state: z.enum(["", "valid", "invalid"]), remarks: text(2_000) })).max(300),
});
export type CccReportInput = z.infer<typeof cccReportInput>;
export const startingReport = (assembly: string): CccReportInput => ({
  committee: [], observations: "", interpretations: "", motions: [],
  foreword: `The Constitution Credential Committee (CCC) is the advisory and reference body on the interpretation of the Constitution and Bylaws of MSA-Pakistan. This report presents its findings and decisions for ${assembly}. Candidatures and proposals were checked against the bylaws in force, in the same way for everyone.`,
  conclusion: "The CCC has reviewed all candidatures, applications and proposals under the Constitution and Bylaws of MSA-Pakistan. Only the candidates found valid in this report can contest the elections.",
});
