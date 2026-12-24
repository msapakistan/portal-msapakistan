/**
 * Member feedback: suggestions, compliments and complaints, with an
 * optional 1-5 rating. Members may stay anonymous: then no identity is
 * stored at all, so not even officials can see who sent it.
 *
 * File-backed like the other stores (.data/feedback-store.json, override
 * with FEEDBACK_STORE_FILE). Tests never touch the disk.
 */
import { registerSnapshotStore } from "./snapshotStore";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FEEDBACK_TYPES = ["suggestion", "compliment", "complaint"] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];

export const FEEDBACK_AREAS = ["portal", "national_office", "local_council", "events", "membership", "other"] as const;
export type FeedbackArea = (typeof FEEDBACK_AREAS)[number];

export const FEEDBACK_STATUSES = ["new", "acknowledged", "actioned", "closed"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export type FeedbackItem = {
  id: number;
  type: FeedbackType;
  area: FeedbackArea;
  subject: string;
  body: string;
  rating: number | null;
  anonymous: boolean;
  submitter: { userId: number; name: string; membershipId: string | null; localCouncil: string | null } | null;
  status: FeedbackStatus;
  response: { body: string; byName: string; at: string } | null;
  createdAt: string;
  updatedAt: string;
};

type Store = { version: 1; nextId: number; items: FeedbackItem[] };
export type Actor = { id: number; name?: string | null; email?: string | null; membershipId?: string | null; localCouncil?: string | null };

const emptyStore = (): Store => ({ version: 1, nextId: 1, items: [] });
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const STORE_FILE =
  process.env.FEEDBACK_STORE_FILE || path.resolve(MODULE_DIR, "..", "..", ".data", "feedback-store.json");
const persistenceEnabled = () => process.env.NODE_ENV !== "test";

let store: Store = loadStore();
const saveToDatabase = registerSnapshotStore(
  "feedback",
  () => store,
  (saved: Partial<Store>) => {
    store = { ...emptyStore(), ...saved, version: 1 };
  }
);

function loadStore(): Store {
  if (!persistenceEnabled()) return emptyStore();
  try {
    if (!fs.existsSync(STORE_FILE)) return emptyStore();
    return { ...emptyStore(), ...(JSON.parse(fs.readFileSync(STORE_FILE, "utf8")) as Partial<Store>), version: 1 };
  } catch {
    return emptyStore();
  }
}

function save(): void {
  if (!persistenceEnabled()) return;
  saveToDatabase();
  try {
    fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
    const tmp = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, STORE_FILE);
  } catch {
    // Best effort; the in-memory store stays authoritative.
  }
}

export function resetFeedbackStoreForTests(): void {
  store = emptyStore();
}

export class FeedbackError extends Error {
  constructor(message: string, public code: "NOT_FOUND" | "BAD_REQUEST" = "BAD_REQUEST") {
    super(message);
  }
}

const now = () => new Date().toISOString();
const nameOf = (a: Actor) => a.name?.trim() || a.email || a.membershipId || `User ${a.id}`;

function find(id: number): FeedbackItem {
  const item = store.items.find((x) => x.id === id);
  if (!item) throw new FeedbackError("Feedback not found.", "NOT_FOUND");
  return item;
}

export function submitFeedback(
  member: Actor,
  input: { type: FeedbackType; area: FeedbackArea; subject: string; body: string; rating?: number | null; anonymous?: boolean }
) {
  const subject = input.subject.trim().slice(0, 160);
  const body = input.body.trim().slice(0, 5000);
  if (subject.length < 3) throw new FeedbackError("Please add a short subject.");
  if (body.length < 5) throw new FeedbackError("Please tell us a little more.");
  const rating = input.rating == null ? null : Math.min(5, Math.max(1, Math.round(input.rating)));
  const at = now();
  const item: FeedbackItem = {
    id: store.nextId++,
    type: input.type,
    area: input.area,
    subject,
    body,
    rating,
    anonymous: Boolean(input.anonymous),
    submitter: input.anonymous
      ? null
      : { userId: member.id, name: nameOf(member), membershipId: member.membershipId ?? null, localCouncil: member.localCouncil ?? null },
    status: "new",
    response: null,
    createdAt: at,
    updatedAt: at,
  };
  store.items.push(item);
  save();
  return item;
}

/** A member's own named feedback (anonymous items can't be linked back). */
export function listMyFeedback(userId: number) {
  return store.items
    .filter((i) => i.submitter?.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function listFeedback(filter: { type?: FeedbackType; status?: FeedbackStatus | "open"; area?: FeedbackArea; query?: string } = {}) {
  const q = filter.query?.trim().toLowerCase() ?? "";
  return store.items
    .filter((i) => {
      if (filter.type && i.type !== filter.type) return false;
      if (filter.status === "open" && (i.status === "actioned" || i.status === "closed")) return false;
      if (filter.status && filter.status !== "open" && i.status !== filter.status) return false;
      if (filter.area && i.area !== filter.area) return false;
      if (!q) return true;
      return [i.subject, i.body, i.submitter?.name, i.submitter?.membershipId].some((v) => String(v ?? "").toLowerCase().includes(q));
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function feedbackStats() {
  const rated = store.items.filter((i) => i.rating != null);
  return {
    total: store.items.length,
    open: store.items.filter((i) => i.status === "new" || i.status === "acknowledged").length,
    suggestion: store.items.filter((i) => i.type === "suggestion").length,
    compliment: store.items.filter((i) => i.type === "compliment").length,
    complaint: store.items.filter((i) => i.type === "complaint").length,
    averageRating: rated.length ? Math.round((rated.reduce((s, i) => s + (i.rating ?? 0), 0) / rated.length) * 10) / 10 : null,
    ratings: rated.length,
  };
}

/** Reply to the member (shown to them unless they were anonymous). */
export function respondToFeedback(official: Actor, id: number, body: string, status: FeedbackStatus = "acknowledged") {
  const item = find(id);
  const text = body.trim().slice(0, 5000);
  if (text.length < 2) throw new FeedbackError("Please write a response.");
  item.response = { body: text, byName: nameOf(official), at: now() };
  item.status = status;
  item.updatedAt = now();
  save();
  return item;
}

export function setFeedbackStatus(id: number, status: FeedbackStatus) {
  const item = find(id);
  item.status = status;
  item.updatedAt = now();
  save();
  return item;
}
