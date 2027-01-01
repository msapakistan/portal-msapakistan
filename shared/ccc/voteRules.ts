/**
 * CCC voting rules (ported from the CCC Base44 app's vote-rules.js).
 *
 * A one-third plenary quorum and the four majority formulas of Bylaws 8.4.5
 * are fixed here; if those clauses change, this file must change with them.
 * Election votes per kind of council (Bylaws 8.7.1, 8.7.2) are only the
 * starting values: the National Office changes them under Councils and links.
 */

export const LC_TYPES = [
  "Permanent LC",
  "Temporary LC",
  "Candidate LC",
  "Coordinator Institute",
] as const;
export type LcType = (typeof LC_TYPES)[number];

export const MAJORITIES = [
  { value: "simple", label: "Simple majority", clause: "Bylaws 8.4.5(a)" },
  { value: "absolute", label: "Absolute majority", clause: "Bylaws 8.4.5(b)" },
  { value: "relative", label: "Relative majority", clause: "Bylaws 8.4.5(c)" },
  { value: "two_thirds", label: "Two-thirds majority", clause: "Bylaws 8.4.5(d)" },
] as const;
export type MajorityType = (typeof MAJORITIES)[number]["value"];

export type CheckStatus = "pass" | "fail" | "unclear";
export type RuleCheck = {
  clause: string;
  requirement: string;
  status: CheckStatus;
  finding: string;
};

export type VoteOutcome =
  | "elected"
  | "no_absolute_majority"
  | "passed"
  | "failed"
  | "no_quorum"
  | "invalid";

export const OUTCOME_LABEL: Record<VoteOutcome, string> = {
  elected: "Elected",
  no_absolute_majority: "No absolute majority",
  passed: "Carried",
  failed: "Not carried",
  no_quorum: "No quorum",
  invalid: "Invalid",
};

const num = (v: unknown): number =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

export const ELECTION_VOTES: Record<LcType, number> = { "Permanent LC": 10, "Temporary LC": 10, "Candidate LC": 1, "Coordinator Institute": 1 };
const mostVotes = (type: string, limits: Record<LcType, number>) => limits[type as LcType] ?? limits["Permanent LC"];
const perDelegate = (type: string) => type !== "Candidate LC" && type !== "Coordinator Institute";

/** Election votes a council casts (Bylaws 8.7.1, 8.7.2, 8.7.4). */
export function lcWeight(type: string, delegates: unknown, limits = ELECTION_VOTES): number {
  return Math.min(Math.max(num(delegates), perDelegate(type) ? 0 : 1), mostVotes(type, limits));
}

export type PanelRow = { name: string; type: string; delegates: number };
export type CandidateRow = { name: string; votes: number };

export function electionCheck({
  panel = [],
  candidates = [],
  limits = ELECTION_VOTES,
}: {
  panel?: PanelRow[];
  candidates?: CandidateRow[];
  limits?: Record<LcType, number>;
}) {
  const rows = panel.map((p) => ({ ...p, weight: lcWeight(p.type, p.delegates, limits) }));
  const total = rows.reduce((s, r) => s + r.weight, 0);
  const ranked = candidates
    .map((c) => ({ ...c, votes: num(c.votes) }))
    .sort((a, b) => b.votes - a.votes);
  const cast = ranked.reduce((s, c) => s + c.votes, 0);
  const leader = ranked[0];
  const needed = Math.floor(total / 2) + 1;
  const capped = rows.filter(
    (r) =>
      perDelegate(r.type) &&
      num(r.delegates) < mostVotes(r.type, limits) &&
      num(r.delegates) > 0
  );
  const overcast = cast > total;
  const tie =
    ranked.length > 1 && !!leader && leader.votes > 0 && leader.votes === ranked[1].votes;
  const absolute = !!leader && leader.votes > total / 2;

  const checks: RuleCheck[] = [
    {
      clause: "Bylaws 8.7.1, 8.7.2",
      requirement:
        `Votes in elections: ${LC_TYPES.map((t) => `${t} ${limits[t]}`).join(", ")}.`,
      status: "pass",
      finding: `${rows.length} council(s) in the panel = ${total} eligible votes.`,
    },
    {
      clause: "Bylaws 8.7.4",
      requirement:
        "A delegation below its council's limit casts votes equal to its number of delegates.",
      status: "pass",
      finding: capped.length
        ? capped.map((r) => `${r.name || "Unnamed LC"} casts ${r.weight}`).join("; ")
        : "Every delegation is complete.",
    },
    {
      clause: "Bylaws 13.9.5, 8.4.5(b)",
      requirement:
        "Election requires an absolute majority: more than half of all eligible votes, abstentions included.",
      status: absolute && !tie ? "pass" : "fail",
      finding: leader
        ? `${leader.name || "Unnamed candidate"}: ${leader.votes} vote(s); ${needed} needed of ${total}.`
        : "No candidate recorded.",
    },
    {
      clause: "Bylaws 13.9.1",
      requirement:
        "Votes are cast by secret ballot or online and counted by the Supervising Council.",
      status: overcast ? "fail" : "pass",
      finding: `${cast} vote(s) cast against ${total} eligible.`,
    },
  ];

  if (tie) {
    checks.push({
      clause: "Bylaws 8.4.5(b)",
      requirement: "No candidate reaches an absolute majority when the vote is tied.",
      status: "unclear",
      finding: "Tied result — a further round is required.",
    });
  }

  const outcome: VoteOutcome =
    overcast || !leader ? "invalid" : absolute && !tie ? "elected" : "no_absolute_majority";
  const summary = !leader
    ? "No candidates entered, so no election result can be declared."
    : overcast
      ? `Votes cast (${cast}) exceed the ${total} eligible votes — the result cannot stand.`
      : absolute && !tie
        ? `${leader.name} is elected with ${leader.votes} of ${total} eligible votes (absolute majority, ${needed} needed).`
        : `${leader.name} leads with ${leader.votes} of ${total} eligible votes but falls short of the ${needed} needed for an absolute majority; a further round is required.`;

  return { rows, total, cast, needed, leader, outcome, summary, checks };
}

export function plenaryCheck({
  totalRights = 0,
  present = 0,
  votesFor = 0,
  votesAgainst = 0,
  abstentions = 0,
  majority = "simple",
}: {
  totalRights?: number;
  present?: number;
  votesFor?: number;
  votesAgainst?: number;
  abstentions?: number;
  majority?: string;
}) {
  const total = num(totalRights);
  const inRoom = num(present);
  const forV = num(votesFor);
  const againstV = num(votesAgainst);
  const abstainV = num(abstentions);
  const cast = forV + againstV + abstainV;
  const quorumNeeded = Math.ceil(total / 3);
  const quorumMet = inRoom >= quorumNeeded && total > 0;

  let majorityMet = false;
  let rule = "";
  if (majority === "absolute") {
    majorityMet = forV > cast / 2;
    rule = "more than 50% of all votes cast, abstentions included";
  } else if (majority === "two_thirds") {
    majorityMet = forV > 0 && forV >= 2 * againstV;
    rule = "at least double the votes against, abstentions not counted";
  } else if (majority === "relative") {
    majorityMet = forV > againstV;
    rule = "the proposal with the most votes carries; abstentions not counted";
  } else {
    majorityMet = forV > againstV;
    rule = "more votes in favour than against, abstentions not counted";
  }

  const majorityInfo = MAJORITIES.find((m) => m.value === majority);
  const checks: RuleCheck[] = [
    {
      clause: "Bylaws 8.1.8, 8.2.4",
      requirement:
        "One-third of all Permanent and Temporary LCs with voting rights forms a quorum.",
      status: quorumMet ? "pass" : "fail",
      finding: `${inRoom} of ${total} council(s) present; ${quorumNeeded} needed.`,
    },
    {
      clause: "Bylaws 8.7.1",
      requirement: "Each Permanent or Temporary LC with voting rights casts 1 vote in plenary.",
      status: cast <= inRoom && total > 0 ? "pass" : "fail",
      finding: `${cast} vote(s) recorded from ${inRoom} council(s) present.`,
    },
    {
      clause: majorityInfo?.clause || "Bylaws 8.4.5",
      requirement: `Majority applied: ${rule}.`,
      status: majorityMet ? "pass" : "fail",
      finding: `For ${forV}, against ${againstV}, abstaining ${abstainV}.`,
    },
  ];

  const outcome: VoteOutcome = !quorumMet ? "no_quorum" : majorityMet ? "passed" : "failed";
  const summary = !quorumMet
    ? `Quorum not met: ${inRoom} of ${total} councils present, ${quorumNeeded} required — no decision can be taken.`
    : majorityMet
      ? `Carried on a ${majorityInfo?.label.toLowerCase() || majority}: ${forV} for, ${againstV} against, ${abstainV} abstaining.`
      : `Not carried: ${forV} for, ${againstV} against, ${abstainV} abstaining.`;

  return { cast, quorumNeeded, quorumMet, majorityMet, outcome, summary, checks };
}

/** Group a voter roster into election panel rows (one per council). */
export function groupRoster(
  roster: { lcName: string; lcType?: string | null }[] = []
): PanelRow[] {
  const groups = new Map<string, PanelRow>();
  for (const row of roster) {
    const g = groups.get(row.lcName) || {
      name: row.lcName,
      type: row.lcType || "Permanent LC",
      delegates: 0,
    };
    g.delegates += 1;
    groups.set(row.lcName, g);
  }
  return Array.from(groups.values());
}
