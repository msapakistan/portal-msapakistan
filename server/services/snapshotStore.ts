/**
 * Durable storage for modules that keep their records in memory.
 *
 * Help desk, disciplinary, feedback, assets, CCC, module permissions and
 * website content each hold one in-memory store. With DATABASE_URL set, every
 * store is kept as one row in `portal_snapshots`, so records survive restarts
 * and deployments (hosts build each deployment in a new folder, so files under
 * .data/ do not). Without a database the module's own JSON file is used, which
 * is enough for local development.
 *
 * Boot order matters: loadSnapshotStores() must finish before the server
 * accepts requests. Until then nothing is written to the database, so an empty
 * store can never overwrite saved records.
 */
import { eq } from "drizzle-orm";
import { portalSnapshots } from "../../drizzle/schema";
import { childLogger } from "../_core/logger";

const log = childLogger("SnapshotStore");

type SnapshotStore = {
  name: string;
  /** Current state, JSON-safe. */
  read: () => unknown;
  /** Replace the in-memory state with a saved one. */
  restore: (saved: any) => void;
  /** Runs one write at a time, so an older state can't land after a newer one. */
  queue: Promise<void>;
  scheduled: boolean;
  lastSaved: string | null;
  failed: boolean;
};

const stores = new Map<string, SnapshotStore>();
let databaseReady = false;

const RETRY_MS = 10_000;

async function database() {
  // Imported on use: db.ts imports services that import this module.
  const { getDb } = await import("../db");
  return getDb();
}

/** Register a store at module load. Returns the function to call after each change. */
export function registerSnapshotStore(
  name: string,
  read: () => unknown,
  restore: (saved: any) => void
): () => void {
  if (databaseReady) {
    throw new Error(`Snapshot store "${name}" was registered after startup; import it in persistence.ts`);
  }
  const store: SnapshotStore = {
    name,
    read,
    restore,
    queue: Promise.resolve(),
    scheduled: false,
    lastSaved: null,
    failed: false,
  };
  stores.set(name, store);
  return () => scheduleSave(store);
}

function scheduleSave(store: SnapshotStore): void {
  if (!databaseReady || store.scheduled) return;
  store.scheduled = true;
  // Changes made in the same tick are saved together.
  setImmediate(() => {
    store.scheduled = false;
    void write(store);
  });
}

function write(store: SnapshotStore): Promise<void> {
  store.queue = store.queue.then(async () => {
    try {
      const data = JSON.stringify(store.read());
      if (data === store.lastSaved) {
        store.failed = false;
        return;
      }
      const db = await database();
      if (!db) throw new Error("Database is not available");
      await db
        .insert(portalSnapshots)
        .values({ name: store.name, data })
        .onDuplicateKeyUpdate({ set: { data } });
      store.lastSaved = data;
      store.failed = false;
    } catch (error) {
      store.failed = true;
      log.error({ err: error, store: store.name }, "Could not save records; retrying");
      setTimeout(() => scheduleSave(store), RETRY_MS).unref();
    }
  });
  return store.queue;
}

/**
 * Load every registered store. Throws when the database can't be read: the
 * caller must not serve requests on top of an unknown state.
 */
export async function loadSnapshotStores(): Promise<void> {
  const db = await database();
  if (!db) return;
  const imported: SnapshotStore[] = [];
  for (const store of Array.from(stores.values())) {
    const [row] = await db
      .select()
      .from(portalSnapshots)
      .where(eq(portalSnapshots.name, store.name))
      .limit(1);
    if (row) {
      store.restore(JSON.parse(row.data));
      store.lastSaved = row.data;
    } else {
      // First start on this database: keep what the JSON file held.
      imported.push(store);
    }
  }
  databaseReady = true;
  await Promise.all(imported.map(write));
  log.info({ stores: stores.size, imported: imported.length }, "Module records loaded from the database");
}

/** Wait for pending writes (graceful shutdown). */
export async function flushSnapshotStores(): Promise<void> {
  if (!databaseReady) return;
  await Promise.all(Array.from(stores.values()).map(write));
}

/** Names of stores whose latest change is not in the database yet. */
export function unsavedSnapshotStores(): string[] {
  return Array.from(stores.values())
    .filter(s => s.failed)
    .map(s => s.name);
}

/** TEST-ONLY: forget every store and go back to the pre-startup state. */
export function resetSnapshotStoresForTests(): void {
  stores.clear();
  databaseReady = false;
}
