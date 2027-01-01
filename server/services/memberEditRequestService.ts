/**
 * Changes to a member's record. A council's request goes to the member first;
 * a member's own goes straight to the National Office. Nothing changes until
 * an official who looks after members approves.
 */
import { randomUUID } from "crypto";
import { eq, inArray } from "drizzle-orm";
import { portalSnapshots } from "../../drizzle/schema";
import type { RequestField, RequestState, TransferReason } from "@shared/councilAccess";
import { registerSnapshotStore } from "./snapshotStore";

export type FieldValue = string | number | null;
export type EditRequest = {
  id: number;
  userId: number;
  from: "council" | "member";
  /** Institute of the council that asked; null when the member asked. */
  council: string | null;
  transfer: TransferReason | null;
  evidence: Array<{ key: string; name: string }>;
  changes: Partial<Record<RequestField, { from: FieldValue; to: FieldValue }>>;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  state: RequestState;
  memberAt: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  note: string;
};

type State = { nextId: number; requests: EditRequest[] };
const initial = (): State => ({ nextId: 1, requests: [] });
let state = initial();
const save = registerSnapshotStore(
  "member-edit-requests",
  () => state,
  (saved: Partial<State>) => { state = { ...initial(), ...saved }; }
);

export function resetEditRequestsForTests(): void {
  state = initial();
  files.clear();
}

const isOpen = (r: EditRequest) => r.state === "member" || r.state === "office";
export const requestsWhere = (test: (r: EditRequest) => boolean): EditRequest[] => state.requests.filter(test).reverse();
export const findRequest = (id: number): EditRequest | undefined => state.requests.find((r) => r.id === id);

export const hasOpenRequest = (userId: number): boolean => state.requests.some((r) => r.userId === userId && isOpen(r));

/** Null when this member already has a request waiting. */
export function addRequest(input: Pick<EditRequest, "userId" | "from" | "council" | "transfer" | "evidence" | "changes" | "reason" | "requestedBy">): EditRequest | null {
  if (hasOpenRequest(input.userId)) return null;
  const request: EditRequest = { ...input, id: state.nextId++, requestedAt: new Date().toISOString(), state: input.from === "member" ? "office" : "member", memberAt: null, decidedAt: null, decidedBy: null, note: "" };
  state.requests.push(request);
  save();
  return request;
}

/** Moves a request on. False when it is no longer waiting at that step. */
export function moveRequest(id: number, from: RequestState[], patch: Partial<Pick<EditRequest, "state" | "memberAt" | "decidedAt" | "decidedBy" | "note">>): boolean {
  const request = findRequest(id);
  if (!request || !from.includes(request.state)) return false;
  Object.assign(request, patch);
  save();
  return true;
}

// Each evidence file is a row of its own, read only when someone opens it.
const files = new Map<string, string>();
async function database() {
  const { getDb } = await import("../db");
  return getDb();
}

export async function saveEvidence(uploads: Array<{ name: string; data: string }>): Promise<EditRequest["evidence"]> {
  const rows = uploads.map((f) => ({ key: `evidence:${randomUUID()}`, ...f }));
  const db = await database();
  if (db && rows.length) await db.insert(portalSnapshots).values(rows.map((f) => ({ name: f.key, data: f.data })));
  else for (const f of rows) files.set(f.key, f.data);
  return rows.map(({ key, name }) => ({ key, name }));
}

export async function readEvidence(key: string): Promise<string | null> {
  const db = await database();
  if (!db) return files.get(key) ?? null;
  const [row] = await db.select({ data: portalSnapshots.data }).from(portalSnapshots).where(eq(portalSnapshots.name, key)).limit(1);
  return row?.data ?? null;
}

export async function deleteEvidence(evidence: EditRequest["evidence"]): Promise<void> {
  const keys = evidence.map((f) => f.key);
  if (!keys.length) return;
  const db = await database();
  if (db) await db.delete(portalSnapshots).where(inArray(portalSnapshots.name, keys));
  else keys.forEach((k) => files.delete(k));
}
