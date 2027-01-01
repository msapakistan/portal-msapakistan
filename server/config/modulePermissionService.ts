/**
 * Which modules are open, and what each position or person may do in them.
 *
 * A level comes from the first of these that says something:
 *   1. super admin and National President: always edit
 *   2. an official whose term has ended: no official pages
 *   3. an exception for that person
 *   4. a module ticked for that official on the Officials page
 *   5. the level set for the position
 *   6. the level set for the kind of account, such as every LC Executive Board
 *   7. the standard: what the bylaws give the position; for members, View in what
 *      is meant for them and nothing in the rest
 *
 * On the member side, a seat in the coming or running assembly (NGA delegate,
 * plenary vote) comes after an exception and before the level of members. A
 * member who is pending, inactive, expired or an alumnus has what active
 * members have, unless that status was given its own level.
 */
import * as fs from "fs";
import * as path from "path";
import {
  ACCESS_AREAS, accessArea, atLeast, higher, isStatusKey, isTypeKey, MEMBER_POSITION, memberKey, memberStandard, SEAT_LEVELS, typeKey,
  type AccessLevel, type AreaAccess,
} from "@shared/moduleAccess";
import { canAccessModule, isOfficialRole } from "../services/memberAccountService";
import { accountTypeOf, hasFullAccess } from "@shared/officialPositions";
import { seatAccess } from "../services/ngaDelegationService";
import { registerSnapshotStore } from "../services/snapshotStore";

export const MODULE_LIST = [
  { id: "activities",   label: "Activities",   description: "Health camps, workshops, blood drives, etc." },
  { id: "events",       label: "Events",       description: "Conferences, competitions, summits, etc." },
  { id: "chapters",     label: "Chapters/LCs", description: "Local councils and regional chapters" },
  { id: "members",      label: "Membership Management", description: "Member records, profiles, verification, and membership history" },
  { id: "recruitment",  label: "Recruitment", description: "Local Council vacancies, applications, interviews, and appointments" },
  { id: "finance",      label: "Finance",      description: "Budgets, expenses, transactions" },
  { id: "governance",   label: "Governance",   description: "Bylaws, motions, plenary, decisions" },
  { id: "elections",    label: "Elections",    description: "Elections, nominations, voting" },
  { id: "documents",    label: "Documents",    description: "File uploads, templates, archives" },
  { id: "training",     label: "Training",     description: "Courses, certifications, enrollment" },
  { id: "projects",     label: "Projects",     description: "Project tracking, tasks, milestones" },
  { id: "meetings",     label: "Meetings",     description: "Meeting schedules, minutes, agendas" },
  { id: "communications", label: "Communications", description: "Announcements, notifications, messaging" },
  { id: "nef",          label: "NEF",          description: "National Enrollment Form: proposing an activity and approving it" },
  { id: "nrf",          label: "NRF",          description: "National Report Form: reporting an activity after it took place" },
  { id: "credentials",  label: "Credentials",  description: "Credential verification, certificates" },
  { id: "volunteer",    label: "Volunteer",    description: "Volunteer opportunities, sign-ups" },
  { id: "recognition",  label: "Recognition",  description: "Awards, achievements, recognition" },
  { id: "settings",     label: "Settings",     description: "User preferences, profile settings" },
] as const;

export type ModuleId = (typeof MODULE_LIST)[number]["id"];

export const CORE_MODULE_IDS: readonly ModuleId[] = ["members"];

const STORE_PATH = path.join(process.cwd(), ".data", "module-permissions.json");

type Levels = Record<string, AccessLevel>;
type State = {
  /** "userId:area" to level. */
  permissions: Levels;
  /** Position to area to level, only where it differs from the standard. */
  positions: Record<string, Levels>;
  enabledModules: Partial<Record<ModuleId, boolean>>;
  /** NEF and NRF were one module; what was set for it counts for both until one is changed. */
  nrfSplit?: boolean;
};
const initial = (): State => ({ permissions: {}, positions: {}, enabledModules: {}, nrfSplit: true });
let state = initial();

/**
 * Older data also holds one default level for everybody in every module. The
 * old page changed it from any module's row, so it is left behind.
 */
const restore = (saved: Partial<State>) => {
  state = { permissions: saved.permissions ?? {}, positions: saved.positions ?? {}, enabledModules: saved.enabledModules ?? {}, nrfSplit: true };
  if (saved.nrfSplit) return;
  for (const [key, level] of Object.entries(state.permissions)) if (key.endsWith(":nef")) state.permissions[key.replace(/nef$/, "nrf")] ??= level;
  for (const levels of Object.values(state.positions)) if (levels.nef) levels.nrf ??= levels.nef;
  if (state.enabledModules.nef !== undefined) state.enabledModules.nrf ??= state.enabledModules.nef;
};
try {
  if (fs.existsSync(STORE_PATH)) restore(JSON.parse(fs.readFileSync(STORE_PATH, "utf8")));
} catch {
  // Start fresh
}
const saveToDatabase = registerSnapshotStore("module-permissions", () => state, restore);

function save(): void {
  saveToDatabase();
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2));
}

/**
 * Membership stays on as a core module. Recruitment and all other modules
 * remain off until a superadmin explicitly enables them.
 */
export function isModuleEnabled(moduleId: string): boolean {
  const module = MODULE_LIST.find((item) => item.id === moduleId);
  if (!module) return true;
  if (CORE_MODULE_IDS.includes(module.id)) return true;
  return state.enabledModules[module.id] ?? false;
}

export function getModuleAvailability(): Array<{
  id: ModuleId;
  label: string;
  description: string;
  enabled: boolean;
  locked: boolean;
}> {
  return MODULE_LIST.map((module) => ({
    ...module,
    enabled: isModuleEnabled(module.id),
    locked: CORE_MODULE_IDS.includes(module.id),
  }));
}

export function getModuleAvailabilityMap(): Record<string, boolean> {
  return Object.fromEntries(
    MODULE_LIST.map((module) => [module.id, isModuleEnabled(module.id)])
  );
}

export function setModuleEnabled(moduleId: string, enabled: boolean): void {
  const module = MODULE_LIST.find((item) => item.id === moduleId);
  if (!module) {
    throw new Error(`Unknown module: ${moduleId}`);
  }
  if (CORE_MODULE_IDS.includes(module.id) && !enabled) {
    throw new Error(`${module.label} must remain enabled during the current phase.`);
  }

  state.enabledModules[module.id] = enabled;
  save();
}

/** The parts of an account that decide its access. */
export type Subject = {
  id: number;
  role?: string | null;
  officialPosition?: string | null;
  moduleAccess?: string[] | null;
  termEnd?: Date | string | null;
  membershipStatus?: string | null;
};

export const termEnded = (user: Subject) => user.role === "official" && Boolean(user.termEnd) && new Date(user.termEnd!).getTime() < Date.now();
const positionOf = (user: Subject) => (user.role === "admin" ? "admin" : user.officialPosition ?? "official");
const ticked = (user: Subject, names: string[]) => user.role === "official" && names.some((n) => (user.moduleAccess ?? []).includes(n));

const accountTypeLevel = (position: string, area: string): AccessLevel | undefined => state.positions[typeKey(accountTypeOf(position)?.id ?? "")]?.[area];

/** What someone may do on the official pages of an area. */
export function officialAccess(user: Subject | null | undefined, name: string, exceptions = true): AreaAccess {
  const area = accessArea(name);
  if (hasFullAccess(user)) return { level: "edit", source: "superadmin" };
  if (!user || !area || !isOfficialRole(user.role)) return { level: "none", source: "standard" };
  if (termEnded(user)) return { level: "none", source: "expired" };
  const person = exceptions ? state.permissions[`${user.id}:${area.id}`] : undefined;
  if (person) return { level: person, source: "person" };
  const names = [area.id, ...(area.aliases ?? [])];
  if (ticked(user, names)) return { level: "edit", source: "officials-page" };
  const position = state.positions[positionOf(user)]?.[area.id] ?? accountTypeLevel(positionOf(user), area.id);
  if (position) return { level: position, source: "position" };
  const standard = user.role === "admin" || names.some((n) => canAccessModule({ role: user.role as "official", officialPosition: user.officialPosition as never, moduleAccess: [], termEnd: null }, n));
  return { level: standard ? "edit" : "none", source: "standard" };
}

/** What someone may do on the member pages of an area. */
export function memberAccess(user: Subject, name: string, exceptions = true): AreaAccess {
  const area = accessArea(name);
  if (hasFullAccess(user)) return { level: "edit", source: "superadmin" };
  const person = exceptions && area && !isOfficialRole(user.role) ? state.permissions[`${user.id}:${area.id}`] : undefined;
  if (person) return { level: person, source: "person" };
  const seats = area ? seatAccess(user.id) : [];
  if (area && seats.length) return { level: seats.map((s) => seatLevel(s, area.id)).reduce(higher), source: "seat" };
  const key = isOfficialRole(user.role) ? MEMBER_POSITION : memberKey(user.membershipStatus);
  const position = area && (state.positions[key]?.[area.id] ?? state.positions[MEMBER_POSITION]?.[area.id]);
  return position ? { level: position, source: "position" } : { level: isOfficialRole(user.role) ? "view" : memberStandard(name), source: "standard" };
}
/** A seat has what members have and a little more, unless the page sets something else for it. */
const seatStandard = (seat: string, area: string): AccessLevel => higher(state.positions[MEMBER_POSITION]?.[area] ?? memberStandard(area), SEAT_LEVELS[seat][area] ?? "none");
const seatLevel = (seat: string, area: string): AccessLevel => state.positions[seat]?.[area] ?? seatStandard(seat, area);

/** The most someone may do in an area, on either side of the portal. */
export const accessLevel = (user: Subject, name: string): AccessLevel => higher(officialAccess(user, name).level, memberAccess(user, name).level);

/** True when the module is open and this person has the level in it. */
export const hasAccess = (user: Subject, name: string, needed: AccessLevel): boolean =>
  (hasFullAccess(user) || isModuleEnabled(accessArea(name)?.module ?? name)) && atLeast(accessLevel(user, name), needed);

const levelsOf = (read: (id: string) => AccessLevel): Levels => Object.fromEntries(ACCESS_AREAS.map((a) => [a.id, read(a.id)]));
export const officialLevels = (user: Subject): Levels => levelsOf((id) => officialAccess(user, id).level);
export const accessLevels = (user: Subject): Levels => levelsOf((id) => accessLevel(user, id));

/** The level a position has while nothing is set for it on the page. */
export function standardLevels(position: string): Levels {
  if (position === "president") return levelsOf(() => "edit");
  if (position === MEMBER_POSITION) return levelsOf(memberStandard);
  if (isStatusKey(position)) return levelsOf((id) => state.positions[MEMBER_POSITION]?.[id] ?? memberStandard(id));
  // The positions in it differ, so there is no one standard.
  if (isTypeKey(position)) return {};
  if (Object.hasOwn(SEAT_LEVELS, position)) return levelsOf((id) => seatStandard(position, id));
  const names = (id: string) => [id, ...(accessArea(id)!.aliases ?? [])];
  return levelsOf((id) => accountTypeLevel(position, id) ?? (position === "admin" || names(id).some((n) => canAccessModule({ role: "official", officialPosition: position as never, moduleAccess: [], termEnd: null }, n)) ? "edit" : "none"));
}

export const positionLevels = (position: string): Levels => ({ ...state.positions[position] });
export const allPositionLevels = (): Record<string, Levels> => structuredClone(state.positions);

/** Replace what is set for a position. Levels equal to the standard are not kept. */
export function setPositionLevels(position: string, levels: Levels): void {
  const standard = standardLevels(position);
  const changed = Object.fromEntries(Object.entries(levels).filter(([id, level]) => accessArea(id)?.id === id && standard[id] !== level));
  const { [position]: _old, ...others } = state.positions;
  state = { ...state, positions: Object.keys(changed).length ? { ...others, [position]: changed } : others };
  save();
}

/** Exceptions by person. */
export function peopleWithExceptions(): Map<number, Levels> {
  const people = new Map<number, Levels>();
  for (const [key, level] of Object.entries(state.permissions)) {
    const [id, area] = key.split(":");
    if (accessArea(area)?.id !== area) continue;
    people.set(Number(id), { ...people.get(Number(id)), [area]: level });
  }
  return people;
}

/** What a person has before their own exceptions, and why. */
export const withoutExceptions = (user: Subject, official: boolean): Record<string, AreaAccess> =>
  Object.fromEntries(ACCESS_AREAS.map((a) => [a.id, official ? officialAccess(user, a.id, false) : memberAccess(user, a.id, false)]));

/** Replace a person's exceptions. */
export function setPersonLevels(userId: number, levels: Levels): void {
  const others = Object.entries(state.permissions).filter(([key]) => !key.startsWith(`${userId}:`));
  const own = Object.entries(levels).filter(([id]) => accessArea(id)?.id === id).map(([id, level]) => [`${userId}:${id}`, level] as const);
  state = { ...state, permissions: Object.fromEntries([...others, ...own]) };
  save();
}

export function resetAllPermissions(): void {
  state = initial();
  save();
}
