/**
 * Runs against a real, migrated MySQL/MariaDB database:
 *   DATABASE_URL=… pnpm db:migrate
 *   DATABASE_URL=… TEST_DATABASE_URL=… pnpm exec vitest run server/services/databasePersistence.test.ts
 * Skipped without TEST_DATABASE_URL. It empties the tables it uses.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import mysql from "mysql2/promise";

const url = process.env.TEST_DATABASE_URL;
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PHOTO = `data:image/png;base64,${"A".repeat(200_000)}`;

/** Fresh modules, as after a restart: memory is empty, the database is not. */
async function restart() {
  vi.resetModules();
  const accounts = await import("./memberAccountService");
  const db = await import("./memberStoreDb");
  const snapshots = await import("./snapshotStore");
  const { cmsEngine } = await import("../config/cmsEngine");
  const modules = await import("../config/modulePermissionService");
  const saved = await db.loadMemberStoreFromDb();
  if (saved) accounts.applyStoreState(saved);
  await snapshots.loadSnapshotStores();
  return {
    accounts,
    db,
    snapshots,
    cmsEngine,
    modules,
    save: () => db.saveMemberStoreToDb(accounts.snapshotStoreState),
  };
}

describe.skipIf(!url)("records in the database", () => {
  let conn: mysql.Connection;
  beforeEach(async () => {
    process.env.DATABASE_URL = url;
    conn ??= await mysql.createConnection(url!);
    for (const t of ["users", "documents", "cv_entries", "lifecycle_cases", "member_cards", "portal_snapshots"]) {
      await conn.query(`DELETE FROM ${t}`);
    }
  });
  afterAll(async () => conn?.end());

  const member = (n: number) => ({
    openId: `member:DB-${n}`,
    email: `db${n}@example.com`,
    name: `Member ${n}`,
    membershipId: `DB-${n}`,
    membershipStatus: "Active" as const,
    discipline: "MBBS",
    graduationYear: 2028,
    institution: "KEMU",
  });

  it("keeps members, cards and settings after a restart", async () => {
    let p = await restart();
    const user = p.accounts.upsertUser(member(1));
    await p.accounts.submitHolderSignature(user.id, PNG);
    await p.accounts.reviewCardSignature(user.id, "approve");
    p.accounts.setPresidentSignatureUrl(PNG);
    await p.save();
    expect(p.db.memberStoreUnsaved()).toBe(false);
    const before = JSON.parse(JSON.stringify(p.accounts.snapshotStoreState()));

    p = await restart();
    const after = JSON.parse(JSON.stringify(p.accounts.snapshotStoreState()));
    expect(after.users).toHaveLength(1);
    expect(after.users[0]).toMatchObject({ email: "db1@example.com", membershipId: "DB-1", graduationYear: 2028 });
    expect(after.cards[0].verificationToken).toBe(before.cards[0].verificationToken);
    expect(after.cards[0].identitySnapshot).toEqual(before.cards[0].identitySnapshot);
    expect(after.cards[0].holderSignature.status).toBe("approved");
    expect(after.presidentSignatureUrl).toBe(before.presidentSignatureUrl);
    expect(after.cardValidity).toEqual(before.cardValidity);
    expect(after.nextUserId).toBe(before.nextUserId);
  });

  it("stores a photo larger than a text column", async () => {
    let p = await restart();
    p.accounts.upsertUser({ ...member(1), profilePhotoUrl: PHOTO });
    await p.save();
    p = await restart();
    expect(p.accounts.snapshotStoreState().users[0].profilePhotoUrl).toBe(PHOTO);
  });

  it("saves the other members when one record is refused", async () => {
    let p = await restart();
    p.accounts.upsertUser({ ...member(1), phone: "9".repeat(60) });
    p.accounts.upsertUser(member(2));
    await p.save();
    expect(p.db.memberStoreUnsaved()).toBe(true);
    p = await restart();
    expect(p.accounts.snapshotStoreState().users.map(u => u.email)).toEqual(["db2@example.com"]);
  });

  it("keeps the last of many quick saves", async () => {
    let p = await restart();
    const saves: Promise<void>[] = [];
    for (let i = 0; i < 20; i++) {
      p.accounts.upsertUser({ ...member(1), name: `Name ${i}` });
      saves.push(p.save());
    }
    await Promise.all(saves);
    p = await restart();
    expect(p.accounts.snapshotStoreState().users[0].name).toBe("Name 19");
  });

  it("keeps website edits after a restart, with real dates", async () => {
    let p = await restart();
    const about = p.cmsEngine.getPageBySlug("about")!;
    p.cmsEngine.updatePage(about.id, { title: "Changed title" });
    p.cmsEngine.deletePage(p.cmsEngine.getPageBySlug("terms")!.id);
    await p.snapshots.flushSnapshotStores();

    p = await restart();
    const page = p.cmsEngine.getPageBySlug("about")!;
    expect(page.title).toBe("Changed title");
    expect(page.updatedAt).toBeInstanceOf(Date);
    expect(p.cmsEngine.getPageBySlug("terms")).toBeNull();
    expect(p.cmsEngine.getRevisions("page", page.id)).toHaveLength(1);
  });

  it("returns the id of a record it has just created", async () => {
    vi.resetModules();
    const { financeEngine } = await import("../config/financeEngine");
    const { plenaryEngine } = await import("../config/plenaryEngine");
    const { createForm } = await import("../config/formsEngine");

    const budget = await financeEngine.createBudget({ name: "Budget", fiscalYear: "2026-27", totalBudget: 1000 });
    const claim = await financeEngine.submitExpense({ userId: 1, title: "Travel", totalAmount: 50 });
    const session = await plenaryEngine.createSession({
      title: "Session",
      scheduledStart: new Date("2027-01-01T09:00:00Z"),
      scheduledEnd: new Date("2027-01-01T17:00:00Z"),
      chairId: 1,
      secretaryId: 2,
    });
    const form = await createForm({ name: "Form", usageType: "general", createdBy: 1 });

    for (const [table, created] of [
      ["finance_budgets", budget],
      ["expense_claims", claim],
      ["plenary_sessions", session],
      ["forms", form],
    ] as const) {
      const [rows] = await conn.query<mysql.RowDataPacket[]>(`SELECT MAX(id) AS id FROM ${table}`);
      expect(created?.id, table).toBeGreaterThan(0);
      expect(created?.id, table).toBe(rows[0].id);
    }
  });

  it("saves a setting that has no row yet, then updates it", async () => {
    vi.resetModules();
    const { getConfig, setConfig } = await import("../config/configService");
    const key = "test.new_setting";
    await conn.query("DELETE FROM configuration WHERE `key` = ?", [key]);
    await setConfig(key, "first", "test");
    await setConfig(key, "second", "test");
    const [rows] = await conn.query<mysql.RowDataPacket[]>("SELECT value FROM configuration WHERE `key` = ?", [key]);
    expect(rows).toHaveLength(1);
    expect(rows[0].value).toBe("second");
    expect(await getConfig(key)).toBe("second");
  });

  it("refuses to report an unreadable database as empty", async () => {
    vi.resetModules();
    process.env.DATABASE_URL = "mysql://nobody:wrong@127.0.0.1:1/none";
    const db = await import("./memberStoreDb");
    await expect(db.loadMemberStoreFromDb()).rejects.toThrow();
    // Nothing was loaded, so nothing may be written either.
    await expect(db.saveMemberStoreToDb(() => { throw new Error("must not run"); })).resolves.toBeUndefined();
  });

  it("sends invitations in daily batches, only after the test phase, and carries on after a restart", async () => {
    await conn.query("DELETE FROM email_queue");
    vi.stubEnv("SMTP_HOST", "smtp.invalid");
    // The invitation store must be registered before saved records are loaded.
    const open = async () => {
      vi.resetModules();
      const inv = await import("./memberInvitationService");
      const accounts = await import("./memberAccountService");
      const db = await import("./memberStoreDb");
      const snapshots = await import("./snapshotStore");
      const saved = await db.loadMemberStoreFromDb();
      if (saved) accounts.applyStoreState(saved);
      await snapshots.loadSnapshotStores();
      return { inv, accounts, db, snapshots };
    };
    let p = await open();
    const blank = { phone: null, institution: null, localCouncil: null, discipline: null, yearOfStudy: null, graduationYear: null };
    const ids = p.accounts.createImportedMembers(
      Array.from({ length: 8 }, (_, i) => ({ ...blank, membershipId: `INV-${i}`, name: `M ${i}`, email: `inv${i}@example.com`, joinDate: new Date("2025-03-31") }))
    );
    expect(ids).toHaveLength(8);
    await expect(p.inv.startSending("not-invited")).rejects.toThrow(/test phase/);
    expect(await p.inv.sendInvitation(ids[0])).toMatchObject({ emailId: expect.any(Number) });

    p.inv.updateInvitationSettings({ testPhase: false, dailyLimit: 7 });
    expect(p.inv.getInvitationSettings().applicationsOpen).toBe(true);
    expect(await p.inv.startSending("not-invited")).toBe(7);
    expect(await p.inv.sendNextInvitations()).toBe(5);
    await p.db.saveMemberStoreToDb(p.accounts.snapshotStoreState);
    await p.snapshots.flushSnapshotStores();

    p = await open();
    expect(await p.inv.sendNextInvitations()).toBe(1); // 7 emails in 24 hours reached
    expect(await p.inv.sendNextInvitations()).toBe(0);
    const { members, waiting } = await p.inv.listInvitations();
    expect(waiting).toBe(1);
    expect(members.filter(m => m.status === "sent")).toHaveLength(7);
    expect(p.accounts.findUserByIdentity("INV-3")?.membershipStartDate).toEqual(new Date("2025-03-31"));
    const [rows] = await conn.query("SELECT DISTINCT recipientEmail FROM email_queue WHERE emailType = 'MEMBER_INVITATION'");
    expect(rows).toHaveLength(7);

    // A mailbox that refuses everything stops the run instead of burning through the list.
    await conn.query("UPDATE email_queue SET status = 'Permanent Failure'");
    p.inv.updateInvitationSettings({ dailyLimit: 100 });
    expect(await p.inv.sendNextInvitations()).toBe(0);
    const after = await p.inv.listInvitations();
    expect(after.stopped).toMatch(/could not be delivered/);
    expect(after.members.filter(m => m.status === "failed")).toHaveLength(7);
    vi.unstubAllEnvs();
  });
});
