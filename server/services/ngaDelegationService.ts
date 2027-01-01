/**
 * Each council's voting delegates for the coming or running assembly, sent in
 * by its President. Being named gives a person the delegate's access to the
 * portal until the assembly ends (see modulePermissionService).
 */
import { COUNCIL_STATUS } from "@shared/councilProfile";
import { LC_TYPES, type LcType } from "@shared/ccc/voteRules";
import { pakistanDay } from "@shared/letterTerms";
import { NGA_DELEGATE, PLENARY_VOTER } from "@shared/moduleAccess";
import { DEFAULT_LIMITS, type CouncilLimits, type DelegationInput, type DelegationRules } from "@shared/ngaDelegation";
import * as ccc from "../config/cccEngine";
import * as accounts from "./memberAccountService";
import { councilFor, councilName, councilProfile, councilTest, listCouncils } from "./localCouncilService";
import { registerSnapshotStore } from "./snapshotStore";

export type Delegation = DelegationInput & { sessionId: number; council: string; sentAt: string; sentBy: string };
type Council = ReturnType<typeof listCouncils>[number];

const initial = () => ({ limits: structuredClone(DEFAULT_LIMITS) as CouncilLimits, closesOn: null as string | null, delegations: [] as Delegation[] });
let state = initial();
const save = registerSnapshotStore("nga-delegations", () => state, (saved: Partial<typeof state>) => {
  state = { ...initial(), ...saved, limits: { ...initial().limits, ...saved.limits } };
});

export function resetDelegationsForTests(): void {
  state = initial();
}

export const delegationRules = (): DelegationRules => ({ limits: state.limits, closesOn: state.closesOn });
export function saveDelegationRules(rules: DelegationRules): void {
  state = { ...state, ...structuredClone(rules) };
  save();
}
/** Election votes by kind of council, for the vote rules. */
export const electionLimits = () => Object.fromEntries(LC_TYPES.map((t) => [t, state.limits[t].delegates])) as Record<LcType, number>;

/** The assembly that delegations belong to: running, or still to come. */
export function openAssembly() {
  const session = ccc.currentSession();
  return session && session.status !== "concluded" ? session : null;
}

/** The kind of council, or null when it is suspended, closed or not recorded yet. */
export function councilType(council: Council): LcType | null {
  const status = councilProfile(council.institute).status;
  const label = status ? COUNCIL_STATUS[status] : null;
  return (LC_TYPES as readonly string[]).includes(label ?? "") ? (label as LcType) : null;
}
export const closedForChanges = () => Boolean(state.closesOn && pakistanDay(new Date()) > state.closesOn);

/** Active members of the council and its sitting officials. */
export function possibleDelegates(council: Council) {
  const ours = councilTest(council.institute);
  const members = accounts.listMembersForBulkEdit().filter((m) => m.membershipStatus === "Active" && ours(m.localCouncil ?? m.institution)).map((m) => m.id);
  const officials = accounts.councilOfficialAccounts().filter((u) => ours(u.localCouncil)).map((u) => u.id);
  return Array.from(new Set([...officials, ...members])).map((id) => accounts.findUserById(id)!).filter((u) => u.active !== false && !(u.termEnd && new Date(u.termEnd) < new Date() && u.role === "official"));
}

export const delegationOf = (council: string, sessionId: number | undefined = openAssembly()?.id): Delegation | null =>
  state.delegations.find((d) => d.council === council && d.sessionId === sessionId) ?? null;

/** The council's voting link, however the CCC typed its name. */
export const councilLink = (institute: string, sessionId: number) =>
  ccc.listAccess(sessionId).find((a) => a.status !== "revoked" && councilFor(a.lcName)?.institute === institute) ?? null;

export function saveDelegation(council: Council, type: LcType, input: DelegationInput, sentBy: string): Delegation {
  const session = openAssembly()!;
  const before = delegationOf(council.institute);
  const row: Delegation = { ...input, sessionId: session.id, council: council.institute, sentAt: new Date().toISOString(), sentBy };
  state.delegations = [...state.delegations.filter((d) => d !== before), row];
  save();
  const people = row.userIds.map((id) => accounts.findUserById(id)).filter((u) => u !== undefined);
  ccc.replaceRoster(session.id, councilName(council), type, (name) => councilFor(name)?.institute === council.institute,
    people.map((u) => ({ memberName: u.name ?? "", memberEmail: u.email ?? "", memberPhone: u.phone ?? "", designation: u.id === row.plenaryUserId ? "Casts the plenary vote" : "Voting delegate" })));
  // Whoever held the old link must not be able to vote for the council any more.
  const link = before && before.plenaryUserId !== row.plenaryUserId && councilLink(council.institute, session.id);
  if (link) ccc.renewAccess(link.id, accounts.findUserById(row.plenaryUserId ?? 0)?.email ?? "");
  return row;
}

/** Delegates beyond a limit that was lowered later don't count. */
export function countedDelegates(d: Delegation, type: LcType): { delegates: number[]; plenary: number | null } {
  const rule = state.limits[type];
  const delegates = d.userIds.slice(0, rule.delegates);
  return { delegates, plenary: rule.plenary && d.plenaryUserId !== null && delegates.includes(d.plenaryUserId) ? d.plenaryUserId : null };
}

/** The seat a person holds in the coming or running assembly. */
export function seatOf(userId: number): { council: Council; delegation: Delegation; plenary: boolean } | null {
  const session = openAssembly();
  if (!session) return null;
  const delegation = state.delegations.find((d) => d.sessionId === session.id && d.userIds.includes(userId));
  const council = delegation && listCouncils().find((c) => c.institute === delegation.council);
  const type = council && councilType(council);
  if (!delegation || !council || !type) return null;
  const counted = countedDelegates(delegation, type);
  const user = accounts.findUserById(userId);
  if (!counted.delegates.includes(userId) || !user || user.active === false || !councilTest(council.institute)(user.localCouncil ?? user.institution)) return null;
  if ((user.role ?? "user") === "user" && user.membershipStatus !== "Active") return null;
  return { council, delegation, plenary: counted.plenary === userId };
}

/** The kinds of access that a seat gives. */
export function seatAccess(userId: number): string[] {
  const seat = seatOf(userId);
  return seat ? [NGA_DELEGATE, ...(seat.plenary ? [PLENARY_VOTER] : [])] : [];
}
export const allDelegations = (): Delegation[] => state.delegations.filter((d) => d.sessionId === openAssembly()?.id);
