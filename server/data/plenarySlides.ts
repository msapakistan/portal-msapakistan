/** The slides of the plenaries, after the 2026 presentation. What the portal knows is filled in; the rest stays in [brackets] for the plenary team. */
import type { Slide } from "@shared/slideDesign";

export type PlenaryFacts = {
  /** National General Assembly 2027 */ assembly: string; /** NGA 2027 */ short: string; year: string; venue: string; term: string; nextTerm: string;
  reports: Array<{ post: string; name: string }>; supco: string[];
  suspensions: Array<{ text: string; by: string }>; changes: Array<{ ref: string; what: string; by: string }>;
  votes: Array<{ post: string; candidates: string[] }>;
};
const NAME = "[Name]", COUNCIL = "[Council]";

export function plenarySlides(f: PlenaryFacts): Slide[] {
  const list: Slide[] = [], look = "plenary" as const;
  let motions = 0, procedural = 0, point = 0;
  const add = (s: Omit<Slide, "notes"> & { notes?: string }) => void list.push({ look, notes: "", ...s });
  const plenary = (no: string) => { add({ title: no === "I" ? `Plenary ${f.year}` : `Plenary ${no} ${f.year}`, lead: [f.assembly, f.venue].filter(Boolean).join("\n\n"), layout: "cover", mark: `Plenary ${no}` }); };
  const agenda = (what: string, mark: string, notes = "") => { point++; add({ title: `Agenda point ${point}`, lead: what, layout: "agenda", notes, mark: `${point}. ${mark}` }); };
  const rollCall = () => add({ title: "Roll call", lead: "[Link to the roll call sheet]", layout: "agenda", notes: "One third of the Permanent and Temporary LCs with voting rights makes a quorum (bylaws 8.1.8 and 8.2.4)." });
  const vote = (title: string, text: string, by: string) => add({ title, lead: text, layout: "motion", cards: [["Proposed by", by], ["Seconded by", COUNCIL], ["Amendment", "[None]"], ["Direct negative", "[None]"], ["Result", "[Result]"], ["In favour", ""], ["Against", ""], ["Abstention", ""]] });
  const motion = (text: string, by = "MSA-Pakistan EB") => vote(`Motion ${++motions}`, text, by);
  const proceduralMotion = (text: string, by: string) => vote(`Procedural motion ${++procedural}`, text, by);
  const pause = (title: string, lead?: string) => add({ title, lead, layout: "agenda" });
  const report = (small: string, title: string, lead: string) => add({ title, lead, layout: "person", cards: [[small, ""]] });

  plenary("I");
  agenda("Roll call\n\n[Link to the roll call sheet]", "Roll call", "One third of the Permanent and Temporary LCs with voting rights makes a quorum (bylaws 8.1.8 and 8.2.4).");
  pause("Opening", f.assembly);
  motion(`To open the ${f.assembly}. [Say here if it is held on site, online or both, and that decisions taken online count the same.]`);
  agenda("Elections of the Plenary Chairperson and Vice Chairperson", "Chairperson and Vice Chairperson", "The Executive Board chairs until the Chairperson is elected (bylaws 8.3.4).");
  motion(`To elect ${NAME} of [College] as Chairperson and ${NAME} of [College] as Vice Chairperson for the ${f.assembly}.`);
  agenda("Appointment of the Plenary Secretaries", "Plenary Secretaries");
  report("Appointments", "Plenary Secretaries", `${NAME} of [College]`);
  agenda("Election of the Plenary Returning Officers", "Returning Officers");
  motion(`To elect ${[NAME, NAME, NAME].join(", ")} and ${NAME} as Returning Officers for the ${f.assembly}.`);
  agenda("Election of the Constitution Credential Committee (CCC)", "Credential Committee (CCC)");
  motion(`To elect ${NAME} of ${COUNCIL}, ${NAME} of ${COUNCIL} and ${NAME} of ${COUNCIL} as members of the CCC for the ${f.assembly}.`);
  agenda(`Adoption of the agenda of the ${f.assembly}`, "Agenda");
  pause("Agenda", "[Link to the agenda]");
  motion(`To adopt the plenary agenda of the ${f.assembly}.`);
  agenda("Adoption of the MSA-Pakistan Constitution and Bylaws", "Constitution and Bylaws");
  motion("To adopt the MSA-Pakistan Constitution and Bylaws as the official bylaws and regulations of the Medical Students' Association of Pakistan (MSA-Pakistan).");
  agenda("Introduction of MSA-Pakistan, its Local Councils and Coordinator Institutes", "MSA-Pakistan and its councils");
  add({ title: "Kinds of councils", layout: "cards", across: 2, cards: [["Permanent LC", "One vote in the plenary and ten votes in elections."], ["Temporary LC", "One vote in the plenary and ten votes in elections."], ["Candidate LC", "One vote in elections, none in the plenary."], ["Coordinator Institute", "One vote in elections, none in the plenary."]] });
  agenda("Introduction of the Executive Board, the Team of Officials and the NGA Organizing Committee", "Officials and OC");

  plenary("II"); rollCall(); point++;
  agenda("Suspension of the Constitution and Bylaws", "Suspension of bylaws", "A suspension is proposed by two Local Councils (bylaws 17.3.1).");
  for (const s of f.suspensions.length ? f.suspensions : [{ text: "To suspend paragraph [number] of the Bylaws, until [when], because [reason].", by: `${COUNCIL} and ${COUNCIL}` }]) proceduralMotion(s.text, s.by);
  pause("Break", "[Back at ...]");
  agenda(`Presentation and adoption of the reports of the Executive Board and Team of Officials ${f.term}`, "Reports of the EB and TO");
  for (const r of f.reports) report("Report presentation", r.post, r.name);
  for (const r of f.reports) motion(`To adopt the report of the ${r.post}, MSA-Pakistan ${f.term}, ${r.name}, written for the ${f.assembly}.`);
  agenda(`Presentation and adoption of the reports of the Supervising Council ${f.term}`, "Reports of the SupCo");
  const supco = f.supco.length ? f.supco : [NAME, NAME, NAME];
  for (const n of supco) report("Report presentation", "Supervising Council", n);
  for (const n of supco) motion(`To adopt the report of the Supervising Council member ${n}, MSA-Pakistan ${f.term}, written for the ${f.assembly}.`);
  agenda("Presentation and adoption of the Financial Report", "Financial Report");
  motion(`To adopt the Financial Report of MSA-Pakistan for the term ${f.term}, written by the Vice-President for Finances for the ${f.assembly}.`);
  agenda("Report of the President on the status of MSA-Pakistan in IFMSA", "Status in IFMSA");
  agenda(`Presentation and adoption of the association budget for the term ${f.nextTerm}`, "Budget");
  motion(`To adopt the budget of MSA-Pakistan for the term ${f.nextTerm}, written by the Vice-President for Finances for the ${f.assembly}.`);
  agenda("Changes to the Constitution and Bylaws\n\nThis point cannot be opened again during the same General Assembly.", "Changes of the bylaws");
  for (const c of f.changes.length ? f.changes : [{ ref: "[Number]", what: "[paragraph]", by: "[Who proposed it]" }]) motion(`To adopt the change proposal ${c.ref} on ${c.what}, and to bring the change into the official text of MSA-Pakistan.`, c.by);
  agenda("Changes to the status (opening and closing) of Standing Committees, Working Groups and Task Forces", "Committees opened or closed");
  agenda("Presentation and adoption of the reports of the Standing Committees, Programs, Working Groups and Task Forces", "Reports of committees");
  agenda("Presentations of the candidates to host the next NGA", "Candidates to host the NGA");
  agenda("Election of the host of the next NGA", "Host of the next NGA");

  plenary("III"); rollCall();
  agenda("Progress of the Executive Board on the Association Strategic Plan", "Strategic Plan: progress");
  agenda("Strategic priorities of the Association Strategic Plan, by the current Executive Board", "Strategic Plan: priorities");
  agenda("Presentation and adoption of the final CCC report", "Final CCC report");
  motion(`To adopt the final report of the Constitution Credential Committee for the ${f.assembly}.`);
  agenda("Any other business\n\nReports of Local Councils, and councils that apply for a change of status", "Any other business");
  motion("To adopt the change of status of [Council] from [Candidate LC] to [Temporary LC].");

  plenary("IV"); rollCall();
  agenda(`Election of the Supervising Council, Executive Board and Team of Officials ${f.nextTerm}`, "Elections");
  for (const v of f.votes.filter((x) => x.candidates.length)) for (let i = 0; i < v.candidates.length; i += 6) add({ title: v.post, lead: "Candidates", layout: "team", look: "white", cards: v.candidates.slice(i, i + 6).map((c) => [c, ""]) });
  pause("Election break", "[Back at ...]");

  plenary("V"); rollCall();
  agenda("Announcement of the results", "Results");
  for (const v of f.votes) { const all = v.candidates.length ? v.candidates : [`${NAME} (${COUNCIL})`]; for (let i = 0; i < all.length; i += 4) add({ title: "Elections", lead: v.post, layout: "results", cards: all.slice(i, i + 4).map((c) => [c, ""]) }); }
  agenda(`Closing of the ${f.assembly}`, "Closing");
  motion(`To close the ${f.assembly} and its plenaries, and to have all decisions documented and carried out.`);

  add({ title: "Speakers list", layout: "list", look: "white", cards: [["[Name]", "[Council]"], ["[Name]", "[Council]"], ["[Name]", "[Council]"]], mark: "Speakers list" });
  add({ title: "Motion maze", lead: "How a motion goes from its proposal to the vote.", layout: "maze", mark: "Motion maze" });
  add({ title: "Majorities", lead: "Bylaws 8.4.5", layout: "cards", look: "white", across: 2, cards: MAJORITY_WORDS, mark: "Majorities" });
  list.splice(1, 0, { title: "Contents", layout: "contents", look: "white", notes: "Click a line to go to its slide." });
  return list;
}
const MAJORITY_WORDS: Array<[string, string]> = [
  ["Simple majority", "More votes in favour than against. Abstentions do not count."],
  ["Absolute majority", "More than 50% of all votes are in favour. Abstentions count."],
  ["Relative majority", "The proposal with the most votes carries. Abstentions do not count. If more votes are against than for any proposal, all fail."],
  ["Two-thirds majority", "At least twice as many votes in favour as against. Abstentions do not count."],
];
