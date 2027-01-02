/**
 * Registrations for each NGA or SGA, the forms sent to the CCC, and the
 * accounts of its Organizing Committee. Everything stays under its assembly,
 * so the records of earlier ones can always be opened again.
 */
import { randomBytes, randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { portalSnapshots } from "../../drizzle/schema";
import { OC_POSITION, type Call, type PackageFile, type Registration } from "@shared/assemblyCall";
import { listSessions } from "../config/cccEngine";
import * as accounts from "./memberAccountService";
import { registerSnapshotStore } from "./snapshotStore";

export type CommitteeAccount = { id: number; sessionId: number; userId: number; name: string; email: string; role: string; chosenOn: string; madeAt: string; madeBy: string; archivedAt: string | null };
/** The Credential Form of a council (8.1.15), as it stood when it was sent. */
export type CredentialForm = { sessionId: number; council: string; at: string; by: string; people: Array<{ name: string; membershipId: string; role: string }> };

const initial = () => ({ nextId: 1, calls: [] as Call[], registrations: [] as Registration[], committee: [] as CommitteeAccount[], forms: [] as CredentialForm[], packages: [] as Array<PackageFile & { sessionId: number }> });
let state = initial();
const save = registerSnapshotStore("assembly-registrations", () => state, (saved: Partial<typeof state>) => { state = { ...initial(), ...saved }; });
export function resetAssemblyCallsForTests(): void { state = initial(); memory.clear(); }

export const callOf = (sessionId: number): Call | null => state.calls.find((c) => c.sessionId === sessionId) ?? null;
export function saveCall(call: Call): void { state = { ...state, calls: [...state.calls.filter((c) => c.sessionId !== call.sessionId), call] }; save(); }

// Each file of an Invitation Package is a row of its own, read only when someone opens it.
const memory = new Map<string, string>(), key = (id: string) => `assembly-package:${id}`;
const database = async () => (await import("../db")).getDb();
export const packageOf = (sessionId: number): PackageFile[] => state.packages.filter((f) => f.sessionId === sessionId).map(({ sessionId: _, ...f }) => f);
export const packageFile = (id: string) => state.packages.find((f) => f.id === id) ?? null;
/** Keeps a file, given in base64. */
export async function addPackageFile(f: Omit<PackageFile, "id"> & { sessionId: number }, data: string): Promise<void> {
  const id = randomUUID(), db = await database();
  if (db) await db.insert(portalSnapshots).values({ name: key(id), data }); else memory.set(key(id), data);
  state = { ...state, packages: [...state.packages, { ...f, id }] };
  save();
}
export async function packageData(id: string): Promise<string | null> {
  const db = await database();
  if (!db) return memory.get(key(id)) ?? null;
  return (await db.select({ data: portalSnapshots.data }).from(portalSnapshots).where(eq(portalSnapshots.name, key(id))).limit(1))[0]?.data ?? null;
}
export async function removePackageFile(id: string): Promise<void> {
  state = { ...state, packages: state.packages.filter((f) => f.id !== id) };
  save();
  const db = await database();
  if (db) await db.delete(portalSnapshots).where(eq(portalSnapshots.name, key(id))); else memory.delete(key(id));
}

export const registrationsOf = (sessionId: number): Registration[] => state.registrations.filter((r) => r.sessionId === sessionId);
export const registration = (id: number): Registration | null => state.registrations.find((r) => r.id === id) ?? null;
export function addRegistration(r: Omit<Registration, "id" | "ref" | "at" | "log">, by: string): Registration {
  const at = new Date().toISOString(), row: Registration = { ...r, id: state.nextId, ref: randomBytes(5).toString("hex").toUpperCase(), at, log: [{ at, by, what: "Registered" }] };
  state = { ...state, nextId: state.nextId + 1, registrations: [...state.registrations, row] };
  save();
  return row;
}
export function updateRegistration(id: number, change: Partial<Registration>, by: string, what: string): Registration {
  state = { ...state, registrations: state.registrations.map((r) => (r.id === id ? { ...r, ...change, log: [...r.log, { at: new Date().toISOString(), by, what }] } : r)) };
  save();
  return registration(id)!;
}

export const formsOf = (sessionId: number): CredentialForm[] => state.forms.filter((f) => f.sessionId === sessionId);
export function saveForm(form: CredentialForm): void { state = { ...state, forms: [...state.forms.filter((f) => f.sessionId !== form.sessionId || f.council !== form.council), form] }; save(); }

export const committeeOf = (sessionId: number): CommitteeAccount[] => state.committee.filter((c) => c.sessionId === sessionId);
/** The assembly an Organizing Committee account works for, until it is archived or the assembly is concluded. */
export function committeeSession(userId: number): number | null {
  const row = state.committee.find((c) => c.userId === userId && !c.archivedAt), user = accounts.findUserById(userId);
  if (!row || !user || user.active === false || user.officialPosition !== OC_POSITION) return null;
  return listSessions().some((s) => s.id === row.sessionId && s.status !== "concluded") ? row.sessionId : null;
}
export function addCommitteeAccount(c: Omit<CommitteeAccount, "id" | "madeAt" | "archivedAt">): CommitteeAccount {
  const row = { ...c, id: state.nextId, madeAt: new Date().toISOString(), archivedAt: null };
  state = { ...state, nextId: state.nextId + 1, committee: [...state.committee, row] };
  save();
  return row;
}
/** Closes accounts of a committee; the record of who served stays. */
export function archiveCommittee(sessionId: number, only?: number): number {
  const gone = state.committee.filter((c) => c.sessionId === sessionId && !c.archivedAt && (only === undefined || c.id === only));
  for (const c of gone) if (accounts.findUserById(c.userId)?.officialPosition === OC_POSITION) accounts.updateOfficial(c.userId, { active: false });
  const at = new Date().toISOString();
  state = { ...state, committee: state.committee.map((c) => (gone.includes(c) ? { ...c, archivedAt: at } : c)) };
  save();
  return gone.length;
}
