/** Resignations, removals and votes of no confidence, and who holds which seat now. */
import { councilPostOf, COUNCIL_POSTS } from "@shared/councilPosts";
import { personKey } from "@shared/councilProfile";
import type { Departure, Seat } from "@shared/departures";
import { OFFICIAL_POSITION_LABELS, type OfficialPosition } from "@shared/officialPositions";
import { NATIONAL_GROUPS, type NationalGroup } from "@shared/nationalOfficials";
import { currentTerm, holdersOf } from "./councilVacancyService";
import { councilFor, councilName, councilTest, listCouncils, membersByName } from "./localCouncilService";
import { councilOfficialAccounts, membersWithCouncil, nationalOfficialAccounts } from "./memberAccountService";
import { listNationalOfficials } from "./nationalOfficialService";
import { registerSnapshotStore } from "./snapshotStore";

type State = { nextId: number; cases: Departure[] };
const initial = (): State => ({ nextId: 1, cases: [] });
let state = initial();
const save = registerSnapshotStore("departures", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });
export function resetDeparturesForTests(): void { state = initial(); }

export const listDepartures = (): Departure[] => [...state.cases].reverse();
export const findDeparture = (id: number) => state.cases.find((c) => c.id === id);
export function addDeparture(c: Omit<Departure, "id">): Departure {
  const row = { ...c, id: state.nextId };
  state = { nextId: state.nextId + 1, cases: [...state.cases, row] };
  save();
  return row;
}
export function updateDeparture(id: number, change: Partial<Departure>): Departure {
  state = { ...state, cases: state.cases.map((c) => (c.id === id ? { ...c, ...change } : c)) };
  save();
  return findDeparture(id)!;
}

/** Everyone in office this term, from the lists and the portal's accounts. */
export function seats(): Seat[] {
  const term = currentTerm(), members = membersWithCouncil(), local = councilOfficialAccounts(), found: Seat[] = [];
  for (const c of listCouncils()) {
    const holders = holdersOf(c, term);
    if (!holders.size) continue;
    const ours = councilTest(c.institute), here = membersByName(members.filter((m) => ours(m.localCouncil))), accounts = local.filter((a) => ours(a.localCouncil));
    for (const [post, name] of Array.from(holders)) {
      const who = personKey(name), member = here[who];
      found.push({
        key: `c:${c.institute}:${post}`, scope: post === "president" ? "head" : "council", institute: c.institute, council: councilName(c), post, officialId: null, group: null,
        title: post === "president" && accounts.some((a) => personKey(a.name) === who && /coordinator/i.test(a.position)) ? "Coordinator" : COUNCIL_POSTS[post], name, term,
        userIds: [...accounts.filter((a) => personKey(a.name) === who && councilPostOf(a.position) === post).map((a) => a.id), ...(member ? [member] : [])],
      });
    }
  }
  const office = nationalOfficialAccounts(), everyone = membersByName(members), used = new Set<number>();
  for (const o of listNationalOfficials()) if (o.term === term && !o.until) {
    const who = personKey(o.name), council = councilFor(o.council), post = councilPostOf(o.position);
    const mine = office.filter((a) => personKey(a.name) === who && a.group === o.group && (o.group !== "Executive Board" || councilPostOf(a.position) === post)).map((a) => a.id);
    mine.forEach((i) => used.add(i));
    const member = council ? membersByName(members.filter((m) => councilTest(council.institute)(m.localCouncil)))[who] : everyone[who];
    found.push({ key: `n:${o.id}`, scope: "national", institute: null, council: "", post: null, officialId: o.id, group: o.group, title: o.position, name: o.name, term, userIds: [...mine, ...(member ? [member] : [])] });
  }
  for (const a of office) if (!used.has(a.id) && a.name.trim()) {
    const member = everyone[personKey(a.name)];
    found.push({ key: `a:${a.id}`, scope: "national", institute: null, council: "", post: null, officialId: null, group: a.group, title: a.position, name: a.name, term, userIds: [a.id, ...(member ? [member] : [])] });
  }
  return found;
}
export const groupOf = (s: Seat): NationalGroup => (NATIONAL_GROUPS as readonly string[]).includes(s.group ?? "") ? (s.group as NationalGroup) : "Other";

const TEAM: Partial<Record<string, OfficialPosition>> = { lpo: "npo", lorp: "norp", lora: "nora", lome: "nome", lore: "nore", leo: "neo", lowa: "nowa" };
/** The portal's own name for a seat, when it has one. */
export function positionOfSeat(s: Seat): OfficialPosition | null {
  if (s.scope !== "national") return s.title === "Coordinator" ? "ci-coordinator" : (`lc-${s.post}` as OfficialPosition);
  if (s.group === "Supervising Council") return "supco";
  if (s.group === "Other") return "national-team";
  const post = councilPostOf(s.title);
  return post ? (s.group === "Team of Officials" ? TEAM[post] ?? null : TEAM[post] ? null : (post as OfficialPosition)) : null;
}
export type Office = { position: OfficialPosition | null; label: string; userIds: number[] };
/** The office each account's person holds by the lists. A national office comes before one in a council. */
export function offices(): Map<number, Office> {
  const map = new Map<number, Office>();
  for (const s of seats().sort((a, b) => Number(b.scope === "national") - Number(a.scope === "national"))) {
    const position = positionOfSeat(s), title = s.scope === "national" && s.group !== "Other" && position ? OFFICIAL_POSITION_LABELS[position] : s.title;
    for (const id of s.userIds) if (!map.has(id)) map.set(id, { position, label: `${title}, ${s.council || "MSA-Pakistan"}`, userIds: s.userIds });
  }
  return map;
}
