/**
 * Helpdesk: members raise support requests, officials answer them.
 *
 * File-backed like the member and CCC stores: an in-memory store persisted
 * to .data/helpdesk-store.json (override with HELPDESK_STORE_FILE). Tests
 * never touch the disk.
 *
 * Every ticket carries a first-response target set by its priority, so the
 * queue can show what is overdue. Internal notes are visible to officials
 * only and never returned on member routes.
 */
import { registerSnapshotStore } from "./snapshotStore";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const TICKET_CATEGORIES = [
  "membership",
  "card",
  "account",
  "events",
  "finance",
  "elections",
  "other",
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUSES = ["open", "in_progress", "waiting_member", "resolved", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** Hours until the first official reply is due, by priority. */
export const FIRST_RESPONSE_HOURS: Record<TicketPriority, number> = {
  urgent: 4,
  high: 24,
  medium: 48,
  low: 72,
};

export type TicketMessage = {
  id: number;
  authorId: number | null;
  authorName: string;
  fromStaff: boolean;
  internal: boolean;
  body: string;
  at: string;
};

export type Ticket = {
  id: number;
  number: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  requester: { userId: number; name: string; membershipId: string | null; email: string | null };
  assignee: { userId: number; name: string } | null;
  messages: TicketMessage[];
  createdAt: string;
  updatedAt: string;
  firstResponseDue: string;
  firstRespondedAt: string | null;
  resolvedAt: string | null;
};

type Store = { version: 1; nextId: number; nextMessageId: number; tickets: Ticket[] };

export type Actor = {
  id: number;
  name?: string | null;
  email?: string | null;
  membershipId?: string | null;
};

const emptyStore = (): Store => ({ version: 1, nextId: 1, nextMessageId: 1, tickets: [] });

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const STORE_FILE =
  process.env.HELPDESK_STORE_FILE || path.resolve(MODULE_DIR, "..", "..", ".data", "helpdesk-store.json");
const persistenceEnabled = () => process.env.NODE_ENV !== "test";

let store: Store = loadStore();
const saveToDatabase = registerSnapshotStore(
  "helpdesk",
  () => store,
  (saved: Partial<Store>) => {
    store = { ...emptyStore(), ...saved, version: 1 };
  }
);

function loadStore(): Store {
  if (!persistenceEnabled()) return emptyStore();
  try {
    if (!fs.existsSync(STORE_FILE)) return emptyStore();
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8")) as Partial<Store>;
    return { ...emptyStore(), ...parsed, version: 1 };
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

export function resetHelpdeskStoreForTests(): void {
  store = emptyStore();
}

export class HelpdeskError extends Error {
  constructor(message: string, public code: "NOT_FOUND" | "BAD_REQUEST" | "FORBIDDEN" = "BAD_REQUEST") {
    super(message);
  }
}

const now = () => new Date().toISOString();
const displayName = (a: Actor) => a.name?.trim() || a.email || a.membershipId || `User ${a.id}`;

function find(id: number): Ticket {
  const t = store.tickets.find((x) => x.id === id);
  if (!t) throw new HelpdeskError("Ticket not found.", "NOT_FOUND");
  return t;
}

function cleanBody(body: string): string {
  const t = body.trim();
  if (t.length < 2) throw new HelpdeskError("Please write a message.");
  return t.slice(0, 5000);
}

/** Overdue: no official has replied yet and the first-response target has passed. */
export function isOverdue(t: Ticket, at = new Date()): boolean {
  if (t.firstRespondedAt || t.status === "resolved" || t.status === "closed") return false;
  return new Date(t.firstResponseDue).getTime() < at.getTime();
}

/** The member's view: internal notes removed. */
export function forMember(t: Ticket) {
  return {
    id: t.id,
    number: t.number,
    subject: t.subject,
    category: t.category,
    priority: t.priority,
    status: t.status,
    assigneeName: t.assignee?.name ?? null,
    messages: t.messages.filter((m) => !m.internal),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    resolvedAt: t.resolvedAt,
  };
}

export function forStaff(t: Ticket) {
  return { ...t, overdue: isOverdue(t) };
}

// ── Member side ─────────────────────────────────────────────────────────

export function createTicket(
  member: Actor,
  input: { subject: string; category: TicketCategory; priority?: TicketPriority; body: string }
) {
  const subject = input.subject.trim().slice(0, 160);
  if (subject.length < 4) throw new HelpdeskError("Please give the request a short subject.");
  const open = store.tickets.filter(
    (t) => t.requester.userId === member.id && t.status !== "resolved" && t.status !== "closed"
  );
  if (open.length >= 10) {
    throw new HelpdeskError("You have 10 open requests. Please wait for those to be answered first.");
  }
  // Members may ask for urgent help, but at most high; officials can raise it.
  const priority: TicketPriority = input.priority === "urgent" ? "high" : input.priority ?? "medium";
  const created = new Date();
  const year = created.getFullYear();
  const seq = store.tickets.filter((t) => t.number.startsWith(`HD-${year}-`)).length + 1;
  const ticket: Ticket = {
    id: store.nextId++,
    number: `HD-${year}-${String(seq).padStart(4, "0")}`,
    subject,
    category: input.category,
    priority,
    status: "open",
    requester: {
      userId: member.id,
      name: displayName(member),
      membershipId: member.membershipId ?? null,
      email: member.email ?? null,
    },
    assignee: null,
    messages: [
      {
        id: store.nextMessageId++,
        authorId: member.id,
        authorName: displayName(member),
        fromStaff: false,
        internal: false,
        body: cleanBody(input.body),
        at: created.toISOString(),
      },
    ],
    createdAt: created.toISOString(),
    updatedAt: created.toISOString(),
    firstResponseDue: new Date(created.getTime() + FIRST_RESPONSE_HOURS[priority] * 3_600_000).toISOString(),
    firstRespondedAt: null,
    resolvedAt: null,
  };
  store.tickets.push(ticket);
  save();
  return forMember(ticket);
}

export function listMyTickets(userId: number) {
  return store.tickets
    .filter((t) => t.requester.userId === userId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(forMember);
}

export function getMyTicket(userId: number, id: number) {
  const t = find(id);
  if (t.requester.userId !== userId) throw new HelpdeskError("Ticket not found.", "NOT_FOUND");
  return forMember(t);
}

/** A member's reply reopens a request that was waiting on them or resolved. */
export function memberReply(member: Actor, id: number, body: string) {
  const t = find(id);
  if (t.requester.userId !== member.id) throw new HelpdeskError("Ticket not found.", "NOT_FOUND");
  if (t.status === "closed") throw new HelpdeskError("This request is closed. Please open a new one.");
  t.messages.push({
    id: store.nextMessageId++,
    authorId: member.id,
    authorName: displayName(member),
    fromStaff: false,
    internal: false,
    body: cleanBody(body),
    at: now(),
  });
  if (t.status === "waiting_member" || t.status === "resolved") {
    t.status = t.assignee ? "in_progress" : "open";
    t.resolvedAt = null;
  }
  t.updatedAt = now();
  save();
  return forMember(t);
}

// ── Official side ───────────────────────────────────────────────────────

export function listTickets(filter: {
  status?: TicketStatus | "active" | "overdue";
  priority?: TicketPriority;
  category?: TicketCategory;
  query?: string;
} = {}) {
  const q = filter.query?.trim().toLowerCase() ?? "";
  const rank: Record<TicketPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  return store.tickets
    .filter((t) => {
      if (filter.status === "active" && (t.status === "resolved" || t.status === "closed")) return false;
      if (filter.status === "overdue" && !isOverdue(t)) return false;
      if (filter.status && !["active", "overdue"].includes(filter.status) && t.status !== filter.status) return false;
      if (filter.priority && t.priority !== filter.priority) return false;
      if (filter.category && t.category !== filter.category) return false;
      if (!q) return true;
      return [t.number, t.subject, t.requester.name, t.requester.membershipId, t.requester.email]
        .some((v) => String(v ?? "").toLowerCase().includes(q));
    })
    .sort((a, b) => {
      const oa = isOverdue(a) ? 0 : 1;
      const ob = isOverdue(b) ? 0 : 1;
      if (oa !== ob) return oa - ob;
      if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
      return a.createdAt.localeCompare(b.createdAt);
    })
    .map(forStaff);
}

export function getTicket(id: number) {
  return forStaff(find(id));
}

export function helpdeskStats() {
  const s = { total: store.tickets.length, open: 0, in_progress: 0, waiting_member: 0, resolved: 0, closed: 0, overdue: 0 };
  for (const t of store.tickets) {
    s[t.status] += 1;
    if (isOverdue(t)) s.overdue += 1;
  }
  return s;
}

export function staffReply(staff: Actor, id: number, body: string, opts: { internal?: boolean; waitForMember?: boolean } = {}) {
  const t = find(id);
  if (t.status === "closed") throw new HelpdeskError("This request is closed.");
  const at = now();
  t.messages.push({
    id: store.nextMessageId++,
    authorId: staff.id,
    authorName: displayName(staff),
    fromStaff: true,
    internal: Boolean(opts.internal),
    body: cleanBody(body),
    at,
  });
  if (!opts.internal) {
    if (!t.firstRespondedAt) t.firstRespondedAt = at;
    if (!t.assignee) t.assignee = { userId: staff.id, name: displayName(staff) };
    t.status = opts.waitForMember ? "waiting_member" : "in_progress";
  }
  t.updatedAt = at;
  save();
  return forStaff(t);
}

export function setTicketStatus(id: number, status: TicketStatus) {
  const t = find(id);
  t.status = status;
  t.resolvedAt = status === "resolved" || status === "closed" ? now() : null;
  t.updatedAt = now();
  save();
  return forStaff(t);
}

export function setTicketPriority(id: number, priority: TicketPriority) {
  const t = find(id);
  t.priority = priority;
  if (!t.firstRespondedAt) {
    t.firstResponseDue = new Date(new Date(t.createdAt).getTime() + FIRST_RESPONSE_HOURS[priority] * 3_600_000).toISOString();
  }
  t.updatedAt = now();
  save();
  return forStaff(t);
}

export function assignTicket(id: number, assignee: Actor | null) {
  const t = find(id);
  t.assignee = assignee ? { userId: assignee.id, name: displayName(assignee) } : null;
  if (assignee && t.status === "open") t.status = "in_progress";
  t.updatedAt = now();
  save();
  return forStaff(t);
}
