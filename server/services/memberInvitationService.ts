/**
 * Member invitations: who may sign in, who has been sent a setup link, and the
 * daily batches that send links to a large imported list.
 *
 * During the test phase the portal is invite-only: the public form is closed,
 * links go to one member at a time, and an imported member has no access until
 * their link is sent. When the super admin ends it, the form opens, links can
 * go to everyone, and an imported member can also ask for their own link.
 * Applying never gives access by itself; an official approves each application.
 */
import { and, desc, inArray, sql } from "drizzle-orm";
import { emailQueue } from "../../drizzle/schema";
import { getDb } from "../db";
import { childLogger } from "../_core/logger";
import { ENV } from "../_core/env";
import * as accounts from "./memberAccountService";
import { isSmtpConfigured, queueMemberInvitationEmail } from "./emailService";
import { registerSnapshotStore } from "./snapshotStore";

const log = childLogger("Invitations");

/** Longer than a password reset: people don't open these the same day. */
export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const BATCH_PER_MINUTE = 5;

type State = {
  testPhase: boolean;
  /** Whether strangers may fill in the public membership form. Never during the test phase. */
  applicationsOpen: boolean;
  /** The super admin's switch for importing member lists. */
  importEnabled: boolean;
  /** Emails the mailbox may send in 24 hours, counting every portal email. */
  dailyLimit: number;
  /** Members still waiting for their link, in order. */
  queue: number[];
  /** Why sending stopped by itself, if it did. */
  stopped: string | null;
  sent: Record<string, { sentAt: string; emailId: number | null }>;
  /** Members chosen for the test phase. Null until the first choice: then it is everyone who was given access before. */
  testers: number[] | null;
};

const initial = (): State => ({
  testPhase: true,
  applicationsOpen: false,
  importEnabled: false,
  dailyLimit: 80,
  queue: [],
  stopped: null,
  sent: {},
  testers: null,
});

let state = initial();
const save = registerSnapshotStore(
  "member-invitations",
  () => state,
  (saved: Partial<State>) => { state = { ...initial(), ...saved }; }
);

export function resetInvitationsForTests(): void {
  state = initial();
}

export type InvitationSettings = Pick<State, "testPhase" | "applicationsOpen" | "importEnabled" | "dailyLimit">;

export function getInvitationSettings(): InvitationSettings {
  const { testPhase, applicationsOpen, importEnabled, dailyLimit } = state;
  return { testPhase, applicationsOpen, importEnabled, dailyLimit };
}

export function updateInvitationSettings(change: Partial<InvitationSettings>): InvitationSettings {
  const ended = state.testPhase && change.testPhase === false;
  // Ending the test phase opens the form; its own switch can close it again.
  state = { ...state, ...(ended ? { applicationsOpen: true } : {}), ...change };
  if (state.testPhase) {
    state.applicationsOpen = false;
    // Going back to testing must not keep sending to everyone.
    state.queue = state.queue.filter(isTester);
  }
  save();
  return getInvitationSettings();
}

const testers = (): number[] => state.testers ?? accounts.listMembersForBulkEdit().map((r) => r.id).filter((i) => hasBeenInvited(accounts.findUserById(i)!));
export function isTester(userId: number): boolean {
  if (state.testers) return state.testers.includes(userId);
  const user = accounts.findUserById(userId);
  return Boolean(user && hasBeenInvited(user));
}
/** In the test phase the members' directory shows only test members. Officials see everyone in their own list. */
export const inDirectory = (userId: number): boolean => !state.testPhase || isTester(userId);
/** Chooses or removes test members. Sends nothing, and takes nobody's access away. */
export function setTesters(ids: number[], on: boolean): number {
  const members = ids.filter((i) => { const u = accounts.findUserById(i); return u && (u.role ?? "user") === "user"; }), now = new Set(testers()), before = now.size;
  for (const i of members) if (on) now.add(i); else now.delete(i);
  state.testers = Array.from(now);
  if (state.testPhase) state.queue = state.queue.filter((i) => now.has(i));
  save();
  return Math.abs(now.size - before);
}

/** What must be set up before a link can reach anyone. */
export function invitationBlockers(): string[] {
  const blockers: string[] = [];
  if (!getDb()) blockers.push("The database is not connected.");
  if (!isSmtpConfigured()) blockers.push("Email sending is not set up (SMTP settings).");
  if (ENV.isProduction && !/^https:\/\//i.test(ENV.portalBaseUrl.trim())) {
    blockers.push("PORTAL_BASE_URL is not set to the portal's https address, so links would not open.");
  }
  return blockers;
}

export type InvitationStatus = "joined" | "sent" | "expired" | "failed" | "waiting" | "not-invited" | "inactive";

type Member = NonNullable<ReturnType<typeof accounts.findUserById>>;

const canBeInvited = (u: Member): boolean =>
  (u.role ?? "user") === "user" && u.active !== false && u.membershipStatus === "Active" &&
  Boolean(u.email) && !u.email.endsWith("@msap.local");

function statusOf(u: Member, failedEmails: Set<number>, waiting: Set<number>): InvitationStatus {
  if (u.passwordHash) return "joined";
  if (!canBeInvited(u)) return "inactive";
  if (waiting.has(u.id)) return "waiting";
  if (!u.setupTokenHash) return "not-invited";
  const emailId = state.sent[u.id]?.emailId;
  if (emailId && failedEmails.has(emailId)) return "failed";
  return accounts.isSetupTokenValid(u) ? "sent" : "expired";
}

async function failedEmailIds(ids: number[]): Promise<Set<number>> {
  const db = getDb();
  if (!db || !ids.length) return new Set();
  const rows = await db
    .select({ id: emailQueue.id })
    .from(emailQueue)
    .where(and(inArray(emailQueue.id, ids), sql`${emailQueue.status} = 'Permanent Failure'`));
  return new Set(rows.map(r => r.id));
}

/** Every portal email in the last 24 hours counts towards the mailbox limit. */
export async function emailsInLastDay(): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(emailQueue)
    .where(sql`${emailQueue.createdAt} > NOW() - INTERVAL 24 HOUR`);
  return Number(row?.n ?? 0);
}

export async function listInvitations() {
  const emailIds = Object.values(state.sent).map(s => s.emailId).filter((id): id is number => Boolean(id));
  const failed = await failedEmailIds(emailIds);
  const waiting = new Set(state.queue);
  const chosen = new Set(testers());
  const members = accounts
    .listMembersForBulkEdit()
    .map(row => accounts.findUserById(row.id)!)
    .map(u => ({
      id: u.id,
      membershipId: u.membershipId,
      name: u.name,
      email: u.email,
      localCouncil: u.localCouncil,
      status: statusOf(u, failed, waiting),
      sentAt: state.sent[u.id]?.sentAt ?? null,
      tester: chosen.has(u.id),
    }));
  return {
    settings: getInvitationSettings(),
    blockers: invitationBlockers(),
    stopped: state.stopped,
    waiting: state.queue.length,
    emailsToday: await emailsInLastDay(),
    members,
  };
}

/** Issue a fresh link and queue its email. Returns null when the member can't be invited. */
export async function sendInvitation(userId: number): Promise<{ emailId: number | null } | null> {
  const user = accounts.findUserById(userId);
  if (!user || !canBeInvited(user)) return null;
  const issued = accounts.issueSetupToken(userId, INVITATION_LIFETIME_MS);
  if (!issued) return null;
  if (state.testPhase && !isTester(userId)) setTesters([userId], true);
  const emailId = await queueMemberInvitationEmail({
    memberName: user.name || "Member",
    membershipId: user.membershipId || "",
    recipientEmail: user.email,
    setupUrl: `${accounts.getPortalBaseUrl()}/set-password?token=${issued.rawToken}`,
    expiresAt: issued.expiresAt,
  });
  state.sent[userId] = { sentAt: new Date().toISOString(), emailId };
  save();
  return { emailId };
}

/** A setup link to hand over in person, for testing before email works. */
export function createInvitationLink(userId: number): string | null {
  const user = accounts.findUserById(userId);
  if (!user || !canBeInvited(user) || user.passwordHash) return null;
  const issued = accounts.issueSetupToken(userId, INVITATION_LIFETIME_MS);
  if (!issued) return null;
  if (state.testPhase && !isTester(userId)) setTesters([userId], true);
  state.sent[userId] = { sentAt: new Date().toISOString(), emailId: null };
  save();
  return `${accounts.getPortalBaseUrl()}/set-password?token=${issued.rawToken}`;
}

/** Queue links for everyone who still needs one. In the test phase only for the test members. */
export async function startSending(audience: "not-invited" | "expired-or-failed" | "testers"): Promise<number> {
  if (state.testPhase && audience !== "testers") throw new Error("End the test phase before sending links to everyone.");
  const blockers = invitationBlockers();
  if (blockers.length) throw new Error(blockers.join(" "));
  const wanted: InvitationStatus[] = audience === "testers" ? ["not-invited", "expired", "failed"] : audience === "not-invited" ? ["not-invited"] : ["expired", "failed"];
  const { members } = await listInvitations();
  const added = members.filter(m => wanted.includes(m.status) && (audience !== "testers" || m.tester)).map(m => m.id);
  state.queue = Array.from(new Set([...state.queue, ...added]));
  state.stopped = null;
  save();
  return added.length;
}

export function stopSending(reason: string | null = null): number {
  const left = state.queue.length;
  state.queue = [];
  state.stopped = reason;
  save();
  return left;
}

/** Newest invitation emails, to notice a mailbox that refuses everything. */
async function lastInvitationsFailed(): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const rows = await db
    .select({ status: emailQueue.status })
    .from(emailQueue)
    .where(sql`${emailQueue.emailType} = 'MEMBER_INVITATION' AND ${emailQueue.status} <> 'Pending' AND ${emailQueue.createdAt} > NOW() - INTERVAL 1 HOUR`)
    .orderBy(desc(emailQueue.id))
    .limit(5);
  return rows.length === 5 && rows.every(r => r.status === "Permanent Failure");
}

/** Called every minute. Sends the next few links while today's allowance lasts. */
export async function sendNextInvitations(): Promise<number> {
  if (!state.queue.length || invitationBlockers().length) return 0;
  if (await lastInvitationsFailed()) {
    log.error("The last 5 invitation emails failed; sending stopped");
    stopSending("The last 5 emails could not be delivered. Check the email settings, then send again.");
    return 0;
  }
  let allowance = Math.min(BATCH_PER_MINUTE, state.dailyLimit - (await emailsInLastDay()));
  let sent = 0;
  while (allowance > 0 && state.queue.length) {
    const userId = state.queue[0];
    // Someone may have joined, or been suspended, while waiting.
    const joined = Boolean(accounts.findUserById(userId)?.passwordHash);
    const result = joined ? null : await sendInvitation(userId);
    if (result && result.emailId === null) break; // not queued; try again next minute
    state.queue = state.queue.filter(id => id !== userId);
    save();
    if (result) { sent += 1; allowance -= 1; }
  }
  if (sent) log.info({ sent, waiting: state.queue.length }, "Invitations queued");
  return sent;
}

/** May this account be opened? In the test phase only with a setup link or password already given. */
export function mayEnter(user: Parameters<typeof hasBeenInvited>[0]): boolean {
  return !state.testPhase || hasBeenInvited(user);
}

/** The person was given access: they have, or once had, a setup link or a password. */
function hasBeenInvited(user: Pick<Member, "role" | "passwordHash" | "setupTokenHash" | "loginMethod">): boolean {
  return accounts.isOfficialRole(user.role) || Boolean(user.passwordHash || user.setupTokenHash) || user.loginMethod === "google";
}

/**
 * "Forgot password / send me a new link" on the sign-in page. During the test
 * phase only for people who were already invited. The caller answers the same
 * either way.
 */
export async function resendOwnLink(identifier: string): Promise<boolean> {
  const user = accounts.findUserByIdentity(identifier);
  if (!user || (user.role ?? "user") !== "user" || !mayEnter(user)) return false;
  return Boolean(await sendInvitation(user.id));
}
