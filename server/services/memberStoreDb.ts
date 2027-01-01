/**
 * MySQL persistence for the member account store.
 *
 * Members, documents, CV entries, lifecycle cases and cards are kept as rows
 * in their own tables. A save writes only the rows that changed since the last
 * one and removes the rows that are gone, one save at a time.
 *
 * loadMemberStoreFromDb() throws when the database can't be read. It never
 * reports "empty" for a failed read, because the caller would then start on an
 * empty store and write that over the real records.
 */
import { eq } from "drizzle-orm";
import {
  users,
  documents,
  cvEntries,
  lifecycleCases,
  memberCards,
  portalSnapshots,
} from "../../drizzle/schema";
import type { MemberStoreSnapshot } from "./memberAccountService";
import { POSITION_COLUMN_VALUES, type OfficialPosition } from "@shared/officialPositions";
import { childLogger } from "../_core/logger";

const log = childLogger("MemberStoreDb");

/** Counters and settings that don't belong to one member. */
const SETTINGS_ROW = "member-settings";
type Settings = Pick<
  MemberStoreSnapshot,
  "nextUserId" | "nextDocId" | "nextCvEntryId" | "presidentSignatureUrl" | "privacy" | "cardValidity"
> & {
  /** Positions the users table has no value for, by user id. */
  positions?: Record<string, OfficialPosition>;
};

const inColumn = (position: unknown) => position == null || (POSITION_COLUMN_VALUES as readonly unknown[]).includes(position);

type Row = Record<string, any>;
type TableSpec = {
  name: string;
  table: any;
  /** Column that identifies a row in the in-memory store. */
  key: string;
  rows: (snapshot: MemberStoreSnapshot) => Row[];
};

const TABLES: TableSpec[] = [
  {
    name: "users",
    table: users,
    key: "id",
    // cnic and membershipId are unique: "" would collide, NULL does not.
    rows: s => s.users.map(u => ({ ...u, cnic: u.cnic || null, membershipId: u.membershipId || null,
      officialPosition: inColumn(u.officialPosition) ? u.officialPosition : "official" })),
  },
  { name: "documents", table: documents, key: "id", rows: s => s.docs },
  { name: "cv_entries", table: cvEntries, key: "id", rows: s => s.cvEntries },
  { name: "lifecycle_cases", table: lifecycleCases, key: "id", rows: s => s.lifecycleCases },
  { name: "member_cards", table: memberCards, key: "userId", rows: s => s.cards },
];

/** What the database holds, per table: row key -> serialized row. */
const saved = new Map<string, Map<number, string>>();
let savedSettings: string | null = null;
let loaded = false;
let failed = false;
let queue: Promise<void> = Promise.resolve();

async function database() {
  // Imported on use: db.ts imports memberAccountService, which imports this.
  const { getDb } = await import("../db");
  return getDb();
}

const settingsOf = (s: MemberStoreSnapshot): Settings => ({
  nextUserId: s.nextUserId,
  nextDocId: s.nextDocId,
  nextCvEntryId: s.nextCvEntryId,
  presidentSignatureUrl: s.presidentSignatureUrl,
  privacy: s.privacy,
  cardValidity: s.cardValidity,
  positions: Object.fromEntries(s.users.flatMap(u => (inColumn(u.officialPosition) ? [] : [[u.id, u.officialPosition!]]))),
});

/**
 * Read the member store. Returns null when no database is configured or it
 * holds no members yet; throws when it can't be read.
 */
export async function loadMemberStoreFromDb(): Promise<MemberStoreSnapshot | null> {
  const db = await database();
  if (!db) return null;

  const [userRows, docs, cv, cases, cards, settingsRows] = await Promise.all([
    db.select().from(users),
    db.select().from(documents),
    db.select().from(cvEntries),
    db.select().from(lifecycleCases),
    db.select().from(memberCards),
    db.select().from(portalSnapshots).where(eq(portalSnapshots.name, SETTINGS_ROW)),
  ]);
  const settings: Partial<Settings> = settingsRows[0] ? JSON.parse(settingsRows[0].data) : {};
  const { positions = {}, ...rest } = settings;
  const snapshot = {
    version: 1,
    savedAt: new Date().toISOString(),
    nextUserId: 1,
    nextDocId: 1,
    nextCvEntryId: 1,
    presidentSignatureUrl: null,
    ...rest,
    users: userRows.map(u => (u.officialPosition === "official" && positions[u.id] ? { ...u, officialPosition: positions[u.id] } : u)),
    docs,
    cvEntries: cv,
    lifecycleCases: cases,
    cards: cards.map(({ id: _id, createdAt: _c, updatedAt: _u, ...card }) => card),
  } as unknown as MemberStoreSnapshot;

  for (const spec of TABLES) {
    saved.set(spec.name, new Map(spec.rows(snapshot).map(r => [r[spec.key], JSON.stringify(r)])));
  }
  savedSettings = settingsRows[0]?.data ?? null;
  loaded = true;
  return userRows.length > 0 ? snapshot : null;
}

/** Save what changed. Never throws; a failure is logged and retried on the next save. */
export function saveMemberStoreToDb(snapshot: () => MemberStoreSnapshot): Promise<void> {
  if (!loaded) return Promise.resolve();
  queue = queue.then(() => save(snapshot()));
  return queue;
}

async function save(snapshot: MemberStoreSnapshot): Promise<void> {
  const written: Array<() => void> = [];
  let skipped = 0;
  try {
    const db = await database();
    if (!db) throw new Error("Database is not available");
    await db.transaction(async tx => {
      for (const { name, table, key, rows } of TABLES) {
        const known = saved.get(name) ?? new Map<number, string>();
        saved.set(name, known);
        const current = new Map(rows(snapshot).map(r => [r[key] as number, r]));

        for (const id of Array.from(known.keys())) {
          if (current.has(id)) continue;
          await tx.delete(table).where(eq(table[key], id));
          written.push(() => known.delete(id));
        }
        for (const [id, row] of Array.from(current)) {
          const data = JSON.stringify(row);
          if (known.get(id) === data) continue;
          try {
            if (known.has(id)) await tx.update(table).set(row).where(eq(table[key], id));
            else await tx.insert(table).values(row);
            written.push(() => known.set(id, data));
          } catch (error) {
            // One bad row (too long, duplicate CNIC) must not block the rest.
            if (!isRowError(error)) throw error;
            skipped++;
            log.error({ code: errorCode(error), table: name, row: id }, "Record could not be saved");
          }
        }
      }
      const settings = JSON.stringify(settingsOf(snapshot));
      if (settings !== savedSettings) {
        await tx
          .insert(portalSnapshots)
          .values({ name: SETTINGS_ROW, data: settings })
          .onDuplicateKeyUpdate({ set: { data: settings } });
        written.push(() => (savedSettings = settings));
      }
    });
    // Only after the commit: a rolled-back row must be written again.
    written.forEach(apply => apply());
    failed = skipped > 0;
  } catch (error) {
    failed = true;
    log.error({ code: errorCode(error), err: error }, "Could not save member records");
  }
}

function errorCode(error: any): string | undefined {
  return error?.cause?.code ?? error?.code;
}

const ROW_ERRORS = new Set([
  "ER_DUP_ENTRY",
  "ER_DATA_TOO_LONG",
  "ER_BAD_NULL_ERROR",
  "ER_TRUNCATED_WRONG_VALUE",
  "ER_TRUNCATED_WRONG_VALUE_FOR_FIELD",
  "ER_WARN_DATA_OUT_OF_RANGE",
  "WARN_DATA_TRUNCATED",
]);
function isRowError(error: unknown): boolean {
  return ROW_ERRORS.has(errorCode(error) ?? "");
}

/** True when the latest member change is not in the database. */
export function memberStoreUnsaved(): boolean {
  return failed;
}
