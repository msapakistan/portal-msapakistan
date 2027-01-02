/** The slides of the plenaries, after the 2026 presentation. What the portal knows is filled in; the rest stays in [brackets] for the plenary team. */
import type { DeckSlide } from "@shared/plenaryDeck";
import type { Slide } from "@shared/slideDesign";

/** `key` is motion:<id> or ballot:<id>. A vote outside the elections of officials: a motion from CCC Review without a slide, or an announced vote of an election. */
export type LooseVote = { key: string; text: string; point: string | null; item?: number; people?: { title: string; lead: string; cards: Array<[string, string]> } };
export type PlenaryFacts = {
  /** National General Assembly 2027 */ assembly: string; /** NGA 2027 */ short: string; year: string; venue: string; term: string; nextTerm: string;
  reports: Array<{ id: string; post: string; name: string }>; supco: string[];
  suspensions: Array<{ id: string; text: string; by: string }>; changes: Array<{ id: string; ref: string; what: string; by: string }>;
  /** `results` are there once they are announced. */
  votes: Array<{ id: string; post: string; candidates: string[]; results?: { lead: string; cards: Array<[string, string]> } }>;
  agenda: Array<{ id: number; title: string; point?: string }>; loose: LooseVote[];
};
const NAME = "[Name]", COUNCIL = "[Council]";

class Deck {
  readonly list: DeckSlide[] = [];
  private code = "";
  constructor(readonly f: PlenaryFacts) {}
  at(code: string): void { this.code = code; }
  add(key: string, s: Omit<Slide, "notes"> & { notes?: string }): void { this.list.push({ look: "plenary", notes: "", ...s, key: `${this.code}:${key}` }); }
  vote(key: string, title: string, text: string, by: string): void { this.add(key, { title, lead: text, layout: "motion", cards: [["Proposed by", by], ["Seconded by", COUNCIL], ["Amendment", "[None]"], ["Direct negative", "[None]"], ["Result", "[Result]"], ["In favour", ""], ["Against", ""], ["Abstention", ""]] }); }
  motion(key: string, text: string, by = "MSA-Pakistan EB"): void { this.vote(`motion-${key}`, "Motion", text, by); }
  pause(key: string, title: string, lead?: string): void { this.add(key, { title, lead, layout: "agenda" }); }
  report(key: string, small: string, title: string, lead: string): void { this.add(key, { title, lead, layout: "person", cards: [[small, ""]] }); }
}
type Point = { code: string; /** The plenary that starts with it. */ plenary?: string; mark: string; what: (f: PlenaryFacts) => string; notes?: string; block?: (d: Deck, f: PlenaryFacts) => void };
const QUORUM = "One third of the Permanent and Temporary LCs with voting rights makes a quorum (bylaws 8.1.8 and 8.2.4).";

/** The standard agenda of the plenaries. */
export const PLENARY_POINTS: Point[] = [
  { code: "roll-call", plenary: "I", mark: "Roll call", what: () => "Roll call\n\n[Link to the roll call sheet]", notes: QUORUM, block: (d, f) => { d.pause("opening", "Opening", f.assembly); d.motion("open", `To open the ${f.assembly}. [Say here if it is held on site, online or both, and that decisions taken online count the same.]`); } },
  { code: "chair", mark: "Chairperson and Vice Chairperson", what: () => "Elections of the Plenary Chairperson and Vice Chairperson", notes: "The Executive Board chairs until the Chairperson is elected (bylaws 8.3.4).", block: (d, f) => d.motion("chair", `To elect ${NAME} of [College] as Chairperson and ${NAME} of [College] as Vice Chairperson for the ${f.assembly}.`) },
  { code: "secretaries", mark: "Plenary Secretaries", what: () => "Appointment of the Plenary Secretaries", block: (d) => d.report("names", "Appointments", "Plenary Secretaries", `${NAME} of [College]`) },
  { code: "returning", mark: "Returning Officers", what: () => "Election of the Plenary Returning Officers", block: (d, f) => d.motion("returning", `To elect ${[NAME, NAME, NAME].join(", ")} and ${NAME} as Returning Officers for the ${f.assembly}.`) },
  { code: "ccc", mark: "Credential Committee (CCC)", what: () => "Election of the Constitution Credential Committee (CCC)", block: (d, f) => d.motion("ccc", `To elect ${NAME} of ${COUNCIL}, ${NAME} of ${COUNCIL} and ${NAME} of ${COUNCIL} as members of the CCC for the ${f.assembly}.`) },
  { code: "agenda", mark: "Agenda", what: (f) => `Adoption of the agenda of the ${f.assembly}`, block: (d, f) => { const list = pointsOf(f).map((p) => p.mark); for (let i = 0; i < list.length; i += 14) d.add(`list-${i / 14 + 1}`, { title: "Agenda of the plenaries", layout: "words", look: "white", lead: list.slice(i, i + 14).map((t, n) => `${i + n + 1}. ${t}`).join("\n") }); d.motion("agenda", `To adopt the plenary agenda of the ${f.assembly}.`); } },
  { code: "bylaws", mark: "Constitution and Bylaws", what: () => "Adoption of the MSA-Pakistan Constitution and Bylaws", block: (d) => d.motion("bylaws", "To adopt the MSA-Pakistan Constitution and Bylaws as the official bylaws and regulations of the Medical Students' Association of Pakistan (MSA-Pakistan).") },
  { code: "councils", mark: "MSA-Pakistan and its councils", what: () => "Introduction of MSA-Pakistan, its Local Councils and Coordinator Institutes", block: (d) => d.add("kinds", { title: "Kinds of councils", layout: "cards", across: 2, cards: [["Permanent LC", "One vote in the plenary and ten votes in elections."], ["Temporary LC", "One vote in the plenary and ten votes in elections."], ["Candidate LC", "One vote in elections, none in the plenary."], ["Coordinator Institute", "One vote in elections, none in the plenary."]] }) },
  { code: "officials", mark: "Officials and OC", what: () => "Introduction of the Executive Board, the Team of Officials and the NGA Organizing Committee" },
  { code: "roll-call-2", plenary: "II", mark: "Roll call", what: () => "Roll call\n\n[Link to the roll call sheet]", notes: QUORUM },
  { code: "suspension", mark: "Suspension of bylaws", what: () => "Suspension of the Constitution and Bylaws", notes: "A suspension is proposed by two Local Councils (bylaws 17.3.1).", block: (d, f) => { for (const s of f.suspensions.length ? f.suspensions : [{ id: "open", text: "To suspend paragraph [number] of the Bylaws, until [when], because [reason].", by: `${COUNCIL} and ${COUNCIL}` }]) d.vote(`motion-${s.id}`, "Procedural motion", s.text, s.by); d.pause("break", "Break", "[Back at ...]"); } },
  { code: "reports", mark: "Reports of the EB and TO", what: (f) => `Presentation and adoption of the reports of the Executive Board and Team of Officials ${f.term}`, block: (d, f) => { for (const r of f.reports) d.report(`report-${r.id}`, "Report presentation", r.post, r.name); for (const r of f.reports) d.motion(r.id, `To adopt the report of the ${r.post}, MSA-Pakistan ${f.term}, ${r.name}, written for the ${f.assembly}.`); } },
  { code: "supco", mark: "Reports of the SupCo", what: (f) => `Presentation and adoption of the reports of the Supervising Council ${f.term}`, block: (d, f) => { const all = f.supco.length ? f.supco : [NAME, NAME, NAME]; all.forEach((n, i) => d.report(`report-${i + 1}`, "Report presentation", "Supervising Council", n)); all.forEach((n, i) => d.motion(String(i + 1), `To adopt the report of the Supervising Council member ${n}, MSA-Pakistan ${f.term}, written for the ${f.assembly}.`)); } },
  { code: "finance", mark: "Financial Report", what: () => "Presentation and adoption of the Financial Report", block: (d, f) => d.motion("finance", `To adopt the Financial Report of MSA-Pakistan for the term ${f.term}, written by the Vice-President for Finances for the ${f.assembly}.`) },
  { code: "ifmsa", mark: "Status in IFMSA", what: () => "Report of the President on the status of MSA-Pakistan in IFMSA" },
  { code: "budget", mark: "Budget", what: (f) => `Presentation and adoption of the association budget for the term ${f.nextTerm}`, block: (d, f) => d.motion("budget", `To adopt the budget of MSA-Pakistan for the term ${f.nextTerm}, written by the Vice-President for Finances for the ${f.assembly}.`) },
  { code: "changes", mark: "Changes of the bylaws", what: () => "Changes to the Constitution and Bylaws\n\nThis point cannot be opened again during the same General Assembly.", block: (d, f) => { for (const c of f.changes.length ? f.changes : [{ id: "open", ref: "[Number]", what: "[paragraph]", by: "[Who proposed it]" }]) d.motion(c.id, `To adopt the change proposal ${c.ref} on ${c.what}, and to bring the change into the official text of MSA-Pakistan.`, c.by); } },
  { code: "committees", mark: "Committees opened or closed", what: () => "Changes to the status (opening and closing) of Standing Committees, Working Groups and Task Forces" },
  { code: "committee-reports", mark: "Reports of committees", what: () => "Presentation and adoption of the reports of the Standing Committees, Programs, Working Groups and Task Forces" },
  { code: "hosts", mark: "Candidates to host the NGA", what: () => "Presentations of the candidates to host the next NGA" },
  { code: "host", mark: "Host of the next NGA", what: () => "Election of the host of the next NGA" },
  { code: "plan", plenary: "III", mark: "Strategic Plan: progress", what: () => "Progress of the Executive Board on the Association Strategic Plan" },
  { code: "priorities", mark: "Strategic Plan: priorities", what: () => "Strategic priorities of the Association Strategic Plan, by the current Executive Board" },
  { code: "ccc-report", mark: "Final CCC report", what: () => "Presentation and adoption of the final CCC report", block: (d, f) => d.motion("ccc-report", `To adopt the final report of the Constitution Credential Committee for the ${f.assembly}.`) },
  { code: "other", mark: "Any other business", what: () => "Any other business\n\nReports of Local Councils, and councils that apply for a change of status", block: (d) => d.motion("status", "To adopt the change of status of [Council] from [Candidate LC] to [Temporary LC].") },
  { code: "elections", plenary: "IV", mark: "Elections", what: (f) => `Election of the Supervising Council, Executive Board and Team of Officials ${f.nextTerm}`, block: (d, f) => { for (const v of f.votes.filter((x) => x.candidates.length)) for (let i = 0; i < v.candidates.length; i += 6) d.add(`candidates-${v.id}-${i / 6 + 1}`, { title: v.post, lead: "Candidates", layout: "team", look: "white", cards: v.candidates.slice(i, i + 6).map((c) => [c, ""]) }); d.pause("break", "Election break", "[Back at ...]"); } },
  { code: "results", plenary: "V", mark: "Results", what: () => "Announcement of the results", block: (d, f) => { for (const v of f.votes) { const all: Array<[string, string]> = v.results?.cards ?? (v.candidates.length ? v.candidates : [`${NAME} (${COUNCIL})`]).map((c) => [c, ""]); for (let i = 0; i < all.length; i += 4) d.add(`result-${v.id}-${i / 4 + 1}`, { title: "Elections", lead: v.results?.lead ?? v.post, layout: "results", cards: all.slice(i, i + 4) }); } } },
  { code: "closing", mark: "Closing", what: (f) => `Closing of the ${f.assembly}`, block: (d, f) => d.motion("close", `To close the ${f.assembly} and its plenaries, and to have all decisions documented and carried out.`) },
];
const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const first = (t: string) => t.split("\n")[0];
/** Whether an item of the assembly's agenda is this point of the standard agenda. */
export const isPoint = (p: Point, f: PlenaryFacts, i: { title: string; kind?: string; point?: string }): boolean => (i.point ? i.point === p.code : (p.code === "elections" && i.kind === "election") || same(i.title, p.mark) || same(i.title, first(p.what(f))));

type Placed = Point & { item?: number; what: (f: PlenaryFacts) => string };
/** The points in the order of the assembly's agenda. Until it holds the standard agenda, its own items come before the closing. */
function pointsOf(f: PlenaryFacts): Placed[] {
  const own = (i: PlenaryFacts["agenda"][number]): Placed => ({ code: `item-${i.id}`, mark: i.title.slice(0, 50), what: () => i.title, item: i.id });
  const known = (p: Point, i: PlenaryFacts["agenda"][number]): Placed => ({ ...p, item: i.id, ...(same(i.title, first(p.what(f))) ? {} : { mark: same(i.title, p.mark) ? p.mark : i.title.slice(0, 50), what: () => [i.title, ...p.what(f).split("\n\n").slice(1)].join("\n\n") }) });
  const point = (i: PlenaryFacts["agenda"][number]) => PLENARY_POINTS.find((p) => isPoint(p, f, i));
  if (f.agenda.some((i) => i.point)) return f.agenda.map((i) => { const p = PLENARY_POINTS.find((x) => x.code === i.point); return p ? known(p, i) : own(i); });
  const list: Placed[] = PLENARY_POINTS.map((p) => { const i = f.agenda.find((x) => point(x) === p); return i ? { ...p, item: i.id } : p; });
  list.splice(-1, 0, ...f.agenda.filter((i) => !point(i)).map(own));
  return list;
}

export function plenarySlides(f: PlenaryFacts): DeckSlide[] {
  const d = new Deck(f), points = pointsOf(f), left = new Set(f.loose);
  const loose = (v: LooseVote) => { const [group, key] = v.key.split(":"); left.delete(v); d.at(group); if (v.people) d.add(key, { title: v.people.title, lead: v.people.lead, layout: "results", cards: v.people.cards }); else d.vote(key, "Motion", v.text, "[Who proposed it]"); };
  const home = points.some((p) => p.code === "other") ? "other" : points.at(-1)?.code;
  for (const p of points) {
    d.at(p.code);
    if (p.plenary) {
      d.add("cover", { title: p.plenary === "I" ? `Plenary ${f.year}` : `Plenary ${p.plenary} ${f.year}`, lead: [f.assembly, f.venue].filter(Boolean).join("\n\n"), layout: "cover", mark: `Plenary ${p.plenary}` });
      if (!p.code.startsWith("roll-call")) d.add("roll-call", { title: "Roll call", lead: "[Link to the roll call sheet]", layout: "agenda", notes: QUORUM });
    }
    d.add("point", { title: "Agenda point", lead: p.what(f), layout: "agenda", notes: p.notes ?? "", mark: p.mark });
    p.block?.(d, f);
    for (const v of f.loose) if (left.has(v) && (v.point === p.code || (v.item !== undefined && v.item === p.item) || (p.code === home && !points.some((x) => x.code === v.point || (v.item !== undefined && v.item === x.item))))) loose(v);
  }
  d.at("end");
  d.add("speakers", { title: "Speakers list", layout: "list", look: "white", cards: [["[Name]", "[Council]"], ["[Name]", "[Council]"], ["[Name]", "[Council]"]], mark: "Speakers list" });
  d.add("maze", { title: "Motion maze", lead: "How a motion goes from its proposal to the vote.", layout: "maze", mark: "Motion maze" });
  d.add("majorities", { title: "Majorities", lead: "Bylaws 8.4.5", layout: "cards", look: "white", across: 2, cards: MAJORITY_WORDS, mark: "Majorities" });
  d.list.splice(1, 0, { key: "contents", title: "Contents", layout: "contents", look: "white", notes: "Click a line to go to its slide." });
  return d.list;
}
const MAJORITY_WORDS: Array<[string, string]> = [
  ["Simple majority", "More votes in favour than against. Abstentions do not count."],
  ["Absolute majority", "More than 50% of all votes are in favour. Abstentions count."],
  ["Relative majority", "The proposal with the most votes carries. Abstentions do not count. If more votes are against than for any proposal, all fail."],
  ["Two-thirds majority", "At least twice as many votes in favour as against. Abstentions do not count."],
];
