/**
 * Inventory and travel for the National Office.
 *
 * Inventory: the association's physical items (banners, standees, medical
 * kits, electronics) with stock, condition, location and a loan log, so it
 * is always clear who has what and when it is due back.
 *
 * Travel: officials request travel for association work; an official with
 * finance access approves or rejects it (never their own request), then
 * the actual cost is recorded when the trip is completed.
 *
 * File-backed (.data/assets-store.json, override with ASSETS_STORE_FILE).
 * Tests never touch the disk.
 */
import { registerSnapshotStore } from "./snapshotStore";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ITEM_CATEGORIES = ["banner", "medical_kit", "electronics", "stationery", "merchandise", "furniture", "other"] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export const ITEM_CONDITIONS = ["good", "needs_repair", "damaged", "lost"] as const;
export type ItemCondition = (typeof ITEM_CONDITIONS)[number];

export type Loan = {
  id: number;
  quantity: number;
  toName: string;
  purpose: string;
  outAt: string;
  dueAt: string | null;
  returnedAt: string | null;
  recordedBy: string;
};

export type InventoryItem = {
  id: number;
  name: string;
  category: ItemCategory;
  quantity: number;
  location: string;
  custodian: string;
  condition: ItemCondition;
  notes: string;
  loans: Loan[];
  createdAt: string;
  updatedAt: string;
};

export const TRAVEL_MODES = ["road", "rail", "air"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];
export const TRAVEL_STATUSES = ["submitted", "approved", "rejected", "completed", "cancelled"] as const;
export type TravelStatus = (typeof TRAVEL_STATUSES)[number];

export type TravelRequest = {
  id: number;
  number: string;
  requester: { userId: number; name: string };
  purpose: string;
  fromCity: string;
  toCity: string;
  departDate: string;
  returnDate: string;
  mode: TravelMode;
  estimatedCost: number;
  status: TravelStatus;
  decision: { byUserId: number; byName: string; at: string; note: string; approvedAmount: number | null } | null;
  actualCost: number | null;
  completionNote: string;
  createdAt: string;
  updatedAt: string;
};

type Store = { version: 1; nextId: number; items: InventoryItem[]; travel: TravelRequest[] };
export type Actor = { id: number; name?: string | null; email?: string | null };

const emptyStore = (): Store => ({ version: 1, nextId: 1, items: [], travel: [] });
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const STORE_FILE =
  process.env.ASSETS_STORE_FILE || path.resolve(MODULE_DIR, "..", "..", ".data", "assets-store.json");
const persistenceEnabled = () => process.env.NODE_ENV !== "test";

let store: Store = loadStore();
const saveToDatabase = registerSnapshotStore(
  "assets",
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

export function resetAssetsStoreForTests(): void {
  store = emptyStore();
}

export class AssetsError extends Error {
  constructor(message: string, public code: "NOT_FOUND" | "BAD_REQUEST" | "FORBIDDEN" = "BAD_REQUEST") {
    super(message);
  }
}

const now = () => new Date().toISOString();
const nameOf = (a: Actor) => a.name?.trim() || a.email || `User ${a.id}`;
const clean = (s: string | undefined, max = 255) => (s ?? "").trim().slice(0, max);

// ── Inventory ───────────────────────────────────────────────────────────

/** How many of an item are on loan right now. */
export const onLoan = (item: InventoryItem) =>
  item.loans.filter((l) => !l.returnedAt).reduce((n, l) => n + l.quantity, 0);

export function withAvailability(item: InventoryItem, at = new Date()) {
  const out = onLoan(item);
  const overdueLoans = item.loans.filter((l) => !l.returnedAt && l.dueAt && new Date(l.dueAt) < at).length;
  return { ...item, onLoan: out, available: item.condition === "lost" ? 0 : Math.max(0, item.quantity - out), overdueLoans };
}

function findItem(id: number): InventoryItem {
  const item = store.items.find((i) => i.id === id);
  if (!item) throw new AssetsError("Item not found.", "NOT_FOUND");
  return item;
}

export type ItemInput = {
  name: string;
  category: ItemCategory;
  quantity: number;
  location?: string;
  custodian?: string;
  condition?: ItemCondition;
  notes?: string;
};

export function listItems(filter: { category?: ItemCategory; condition?: ItemCondition; query?: string } = {}) {
  const q = filter.query?.trim().toLowerCase() ?? "";
  return store.items
    .filter((i) => (!filter.category || i.category === filter.category) && (!filter.condition || i.condition === filter.condition))
    .filter((i) => !q || [i.name, i.location, i.custodian, i.notes].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((i) => withAvailability(i));
}

export function saveItem(input: ItemInput & { id?: number }) {
  const name = clean(input.name, 120);
  if (name.length < 2) throw new AssetsError("Give the item a name.");
  const quantity = Math.max(0, Math.floor(input.quantity));
  const at = now();
  if (input.id) {
    const item = findItem(input.id);
    if (quantity < onLoan(item)) throw new AssetsError(`${onLoan(item)} are on loan; the quantity can't be lower than that.`);
    Object.assign(item, {
      name,
      category: input.category,
      quantity,
      location: clean(input.location),
      custodian: clean(input.custodian),
      condition: input.condition ?? item.condition,
      notes: clean(input.notes, 1000),
      updatedAt: at,
    });
    save();
    return withAvailability(item);
  }
  const item: InventoryItem = {
    id: store.nextId++,
    name,
    category: input.category,
    quantity,
    location: clean(input.location),
    custodian: clean(input.custodian),
    condition: input.condition ?? "good",
    notes: clean(input.notes, 1000),
    loans: [],
    createdAt: at,
    updatedAt: at,
  };
  store.items.push(item);
  save();
  return withAvailability(item);
}

export function lendItem(official: Actor, id: number, input: { quantity: number; toName: string; purpose: string; dueAt?: string | null }) {
  const item = findItem(id);
  const quantity = Math.floor(input.quantity);
  const available = withAvailability(item).available;
  if (quantity < 1) throw new AssetsError("Lend at least one.");
  if (quantity > available) throw new AssetsError(`Only ${available} available.`);
  const toName = clean(input.toName, 120);
  if (toName.length < 2) throw new AssetsError("Say who is borrowing it.");
  item.loans.push({
    id: store.nextId++,
    quantity,
    toName,
    purpose: clean(input.purpose, 300),
    outAt: now(),
    dueAt: input.dueAt ? new Date(input.dueAt).toISOString() : null,
    returnedAt: null,
    recordedBy: nameOf(official),
  });
  item.updatedAt = now();
  save();
  return withAvailability(item);
}

export function returnLoan(itemId: number, loanId: number, condition?: ItemCondition) {
  const item = findItem(itemId);
  const loan = item.loans.find((l) => l.id === loanId);
  if (!loan) throw new AssetsError("Loan not found.", "NOT_FOUND");
  if (loan.returnedAt) throw new AssetsError("Already returned.");
  loan.returnedAt = now();
  if (condition) item.condition = condition;
  item.updatedAt = now();
  save();
  return withAvailability(item);
}

export function inventoryStats() {
  const items = store.items.map((i) => withAvailability(i));
  return {
    items: items.length,
    units: items.reduce((n, i) => n + i.quantity, 0),
    onLoan: items.reduce((n, i) => n + i.onLoan, 0),
    needsAttention: items.filter((i) => i.condition !== "good").length,
    overdueLoans: items.reduce((n, i) => n + i.overdueLoans, 0),
  };
}

// ── Travel ──────────────────────────────────────────────────────────────

function findTravel(id: number): TravelRequest {
  const t = store.travel.find((x) => x.id === id);
  if (!t) throw new AssetsError("Travel request not found.", "NOT_FOUND");
  return t;
}

export function requestTravel(
  official: Actor,
  input: { purpose: string; fromCity: string; toCity: string; departDate: string; returnDate: string; mode: TravelMode; estimatedCost: number }
) {
  const purpose = clean(input.purpose, 500);
  if (purpose.length < 5) throw new AssetsError("Describe the purpose of the trip.");
  const depart = new Date(input.departDate);
  const ret = new Date(input.returnDate);
  if (Number.isNaN(depart.getTime()) || Number.isNaN(ret.getTime())) throw new AssetsError("Enter valid travel dates.");
  if (ret < depart) throw new AssetsError("The return date is before the departure date.");
  if (!(input.estimatedCost >= 0) || input.estimatedCost > 10_000_000) throw new AssetsError("Enter the estimated cost in rupees.");
  const at = new Date();
  const year = at.getFullYear();
  const seq = store.travel.filter((t) => t.number.startsWith(`TR-${year}-`)).length + 1;
  const req: TravelRequest = {
    id: store.nextId++,
    number: `TR-${year}-${String(seq).padStart(4, "0")}`,
    requester: { userId: official.id, name: nameOf(official) },
    purpose,
    fromCity: clean(input.fromCity, 80),
    toCity: clean(input.toCity, 80),
    departDate: depart.toISOString().slice(0, 10),
    returnDate: ret.toISOString().slice(0, 10),
    mode: input.mode,
    estimatedCost: Math.round(input.estimatedCost),
    status: "submitted",
    decision: null,
    actualCost: null,
    completionNote: "",
    createdAt: at.toISOString(),
    updatedAt: at.toISOString(),
  };
  store.travel.push(req);
  save();
  return req;
}

export function listTravel(filter: { status?: TravelStatus; requesterId?: number } = {}) {
  return store.travel
    .filter((t) => (!filter.status || t.status === filter.status) && (!filter.requesterId || t.requester.userId === filter.requesterId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Approve or reject. Nobody decides their own request. */
export function decideTravel(
  approver: Actor,
  id: number,
  input: { approve: boolean; note?: string; approvedAmount?: number | null }
) {
  const t = findTravel(id);
  if (t.status !== "submitted") throw new AssetsError("Only a submitted request can be decided.");
  if (t.requester.userId === approver.id) {
    throw new AssetsError("You can't decide your own travel request. Another finance official must.", "FORBIDDEN");
  }
  const note = clean(input.note, 500);
  if (!input.approve && note.length < 3) throw new AssetsError("Give a reason for the rejection.");
  const amount = input.approve ? Math.round(input.approvedAmount ?? t.estimatedCost) : null;
  if (amount != null && amount < 0) throw new AssetsError("The approved amount can't be negative.");
  t.status = input.approve ? "approved" : "rejected";
  t.decision = { byUserId: approver.id, byName: nameOf(approver), at: now(), note, approvedAmount: amount };
  t.updatedAt = now();
  save();
  return t;
}

export function completeTravel(official: Actor, id: number, input: { actualCost: number; note?: string }) {
  const t = findTravel(id);
  if (t.status !== "approved") throw new AssetsError("Only an approved trip can be completed.");
  if (t.requester.userId !== official.id && t.decision?.byUserId !== official.id) {
    throw new AssetsError("Only the traveller or the approver can record the actual cost.", "FORBIDDEN");
  }
  if (!(input.actualCost >= 0)) throw new AssetsError("Enter the actual cost in rupees.");
  t.actualCost = Math.round(input.actualCost);
  t.completionNote = clean(input.note, 500);
  t.status = "completed";
  t.updatedAt = now();
  save();
  return t;
}

export function cancelTravel(official: Actor, id: number) {
  const t = findTravel(id);
  if (t.requester.userId !== official.id) throw new AssetsError("Only the traveller can cancel a request.", "FORBIDDEN");
  if (t.status !== "submitted" && t.status !== "approved") throw new AssetsError("This request can't be cancelled now.");
  t.status = "cancelled";
  t.updatedAt = now();
  save();
  return t;
}

export function travelStats() {
  const s = { total: store.travel.length, submitted: 0, approved: 0, rejected: 0, completed: 0, cancelled: 0, approvedAmount: 0, spent: 0 };
  for (const t of store.travel) {
    s[t.status] += 1;
    if (t.status === "approved" || t.status === "completed") s.approvedAmount += t.decision?.approvedAmount ?? 0;
    if (t.status === "completed") s.spent += t.actualCost ?? 0;
  }
  return s;
}
