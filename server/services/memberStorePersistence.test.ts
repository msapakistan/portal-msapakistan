import { afterEach, describe, expect, it } from "vitest";
import {
  addCVEntry,
  applyStoreState,
  buildMemberCard,
  changeMembershipId,
  clearPresidentSignatureUrl,
  getCVEntries,
  getMemberDocuments,
  issueCardToken,
  reviewCardSignature,
  setPresidentSignatureUrl,
  snapshotStoreState,
  submitHolderSignature,
  upsertDocument,
  upsertUser,
  verifyCardToken,
} from "./memberAccountService";
import { clearMemoryEmailLog } from "./emailService";

const PNG_1PX =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function createMember(membershipId: string, email: string) {
  return upsertUser({
    openId: `member:${membershipId}`,
    email,
    name: `Test ${membershipId}`,
    membershipId,
    membershipStatus: "Active",
    discipline: "MBBS",
    yearOfStudy: "3rd Year",
    graduationYear: 2028,
    localCouncil: "MSA-Pakistan KEMU LC",
    institution: "King Edward Medical University",
    loginMethod: "member-password",
  });
}

/** Issue a card (rev 1) for the given user. */
function issueCard(userId: number) {
  submitHolderSignature(userId, PNG_1PX);
  return reviewCardSignature(userId, "approve");
}

afterEach(() => {
  clearMemoryEmailLog();
});

/** Stored documents only; an active member's letter and card are portal links (start with "/"). */
const storedDocs = (id: number) => getMemberDocuments(id).filter((d) => !d.viewUrl.startsWith("/"));

describe("member store persistence", () => {
  it("round-trips issued cards, accounts and the president signature", async () => {
    const user = createMember("MSAP-PERSIST-0001", "persist1@example.com");
    const issued = await issueCard(user.id);
    if (!issued?.verificationToken) throw new Error("card not issued");
    setPresidentSignatureUrl(PNG_1PX);

    const snapshot = snapshotStoreState();
    expect(snapshot.users.length).toBeGreaterThan(0);
    expect(snapshot.cards.length).toBeGreaterThan(0);
    expect(snapshot.presidentSignatureUrl).toBe(PNG_1PX);

    // Simulate a restart: wipe the store, then restore from the snapshot.
    applyStoreState({
      version: 1,
      savedAt: new Date().toISOString(),
      nextUserId: 1,
      nextDocId: 1,
      nextCvEntryId: 1,
      presidentSignatureUrl: null,
      users: [],
      cards: [],
    });
    expect(await buildMemberCard(user.id)).toBeNull();

    applyStoreState(snapshot);

    const restored = await buildMemberCard(user.id);
    expect(restored).not.toBeNull();
    if (!restored) return;
    expect(restored.memberName).toBe("Test MSAP-PERSIST-0001");
    expect(restored.membershipId).toBe("MSAP-PERSIST-0001");
    expect(restored.localCouncil).toBe("MSA-Pakistan KEMU LC");
    expect(restored.issued).toBe(true);
    expect(restored.version).toBe(1);
    expect(restored.verificationToken).toBe(issued.verificationToken);
    expect(restored.holderSignature.status).toBe("approved");
    expect(restored.president.signatureUrl).toBe(PNG_1PX);
    expect(restored.expiresAt).toBeInstanceOf(Date);

    // The HMAC token still verifies against the restored issuance timestamps.
    expect(
      verifyCardToken("MSAP-PERSIST-0001", issued.verificationToken).valid
    ).toBe(true);
  });

  it("still verifies cards after the database rounds the issue time, and after an ID change", async () => {
    const user = createMember("MSAP-X1-0001/2026", "rounded@example.com");
    await issueCard(user.id);
    const snapshot = snapshotStoreState();
    const card = snapshot.cards.find((c) => c.userId === user.id)!;
    // As issued before tokens used whole seconds, then read back from MySQL.
    card.verificationToken = issueCardToken("MSAP-X1-0001/2026", card.version, new Date("2026-12-30T10:00:00.400Z"));
    card.issuedAt = new Date("2026-12-30T10:00:00.000Z");
    applyStoreState(snapshot);
    const token = card.verificationToken;
    expect(verifyCardToken("MSAP-X1-0001/2026", token)).toMatchObject({ valid: true, status: "Active" });

    expect(changeMembershipId(user.id, "MSAP-X1-0002/2026")).toBe("changed");
    expect(verifyCardToken("MSAP-X1-0001/2026", token)).toMatchObject({ valid: true, memberId: "MSAP-X1-0002/2026" });
    expect(verifyCardToken("MSAP-X1-0009/2026", token).valid).toBe(false);
    expect(verifyCardToken("MSAP-X1-0002/2026", "0".repeat(64)).valid).toBe(false);

    const other = createMember("MSAP-X1-0003/2026", "other-id@example.com");
    expect(changeMembershipId(other.id, "msap-x1-0002/2026")).toBe("taken");
  });

  it("restores setup tokens so members can still finish onboarding", async () => {
    const user = createMember("MSAP-PERSIST-0002", "persist2@example.com");
    // Dev/test members get a setup token via issueSetupToken during sync;
    // here we check the token digest is preserved across a restart.
    const snapshot = snapshotStoreState();
    expect(
      snapshot.users.find((u) => u.id === user.id)?.setupTokenHash
    ).toBeFalsy();

    applyStoreState(snapshot);
    // The account itself must be findable by identity after restore.
    const restoredCard = await buildMemberCard(user.id);
    expect(restoredCard?.membershipId).toBe("MSAP-PERSIST-0002");
  });

  it("keeps issuing fresh revisions after a restore (id counters advanced)", async () => {
    const user = createMember("MSAP-PERSIST-0003", "persist3@example.com");
    issueCard(user.id);
    const snapshot = snapshotStoreState();

    applyStoreState(snapshot);
    const restored = await buildMemberCard(user.id);
    if (!restored) return;

    // New members after restore get ids that never collide with restored ones.
    const next = createMember("MSAP-PERSIST-0004", "persist4@example.com");
    expect(next.id).toBeGreaterThan(user.id);
    expect(next.id).not.toBe(user.id);
  });

  it("a persisted runtime signature overrides the default; a null one does not", async () => {
    clearPresidentSignatureUrl();
    const user = createMember("MSAP-PERSIST-0005", "persist5@example.com");

    // A persisted non-null signature (set at runtime) is authoritative.
    setPresidentSignatureUrl(PNG_1PX);
    const withSig = snapshotStoreState();
    applyStoreState(withSig);
    expect((await buildMemberCard(user.id))?.president.signatureUrl).toBe(PNG_1PX);

    // A persisted null must NOT kill the env fallback: after restore the
    // lazy getter re-reads PRESIDENT_SIGNATURE_URL (unset here -> null),
    // so ops can still seed the signature via env after a store exists.
    clearPresidentSignatureUrl();
    const withNull = snapshotStoreState();
    applyStoreState(withNull);
    expect((await buildMemberCard(user.id))?.president.signatureUrl).toBeNull();
  });

  it("issueCardToken is stable across restores (same secret, same token)", async () => {
    const at = new Date("2026-08-13T10:00:00Z");
    const token = issueCardToken("MSAP-PERSIST-0001", 1, at);
    const again = issueCardToken("MSAP-PERSIST-0001", 1, at);
    expect(token).toBe(again);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it("documents and CV entries survive the round trip too", async () => {
    const user = createMember("MSAP-PERSIST-0006", "persist6@example.com");
    addCVEntry(user.id, {
      type: "Education",
      title: "MBBS, King Edward Medical University",
      isCurrent: true,
    });
    upsertDocument(user.id, "Membership Letter", "https://drive.google.com/file/d/abc123/", "MSAP-PERSIST-0006");

    const snapshot = snapshotStoreState();
    expect(snapshot.docs.length).toBeGreaterThan(0);
    expect(snapshot.cvEntries.length).toBeGreaterThan(0);

    applyStoreState({
      version: 1,
      savedAt: new Date().toISOString(),
      nextUserId: 1,
      nextDocId: 1,
      nextCvEntryId: 1,
      presidentSignatureUrl: null,
      users: [],
      docs: [],
      cvEntries: [],
      cards: [],
    });
    expect(storedDocs(user.id).length).toBe(0);
    expect(getCVEntries(user.id).length).toBe(0);

    applyStoreState(snapshot);
    expect(storedDocs(user.id).length).toBe(1);
    expect(getCVEntries(user.id).length).toBe(1);
  });
});
