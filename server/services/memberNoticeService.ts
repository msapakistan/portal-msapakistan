/**
 * Notices from the National Office to members: to one person, a selection or
 * everyone who matches a filter. A notice always appears in the member's
 * portal and can also be emailed.
 *
 * Emails share the mailbox's daily limit with invitations and leave in small
 * batches. They only go to people who already have access: during the test
 * phase an imported list must not receive mail by accident.
 *
 * Formal show-cause notices are separate (disciplinaryService).
 */
import { childLogger } from "../_core/logger";
import * as accounts from "./memberAccountService";
import { isSmtpConfigured, queueMemberNoticeEmail } from "./emailService";
import { emailsInLastDay, getInvitationSettings, mayEnter } from "./memberInvitationService";
import { registerSnapshotStore } from "./snapshotStore";

const log = childLogger("MemberNotices");
const BATCH_PER_MINUTE = 5;

export type MemberNotice = {
  id: number;
  title: string;
  body: string;
  sentAt: string;
  sentBy: string;
  recipients: number[];
  readBy: number[];
  /** Members this notice is emailed to, and those whose email hasn't left yet. */
  emailTotal: number;
  emailWaiting: number[];
};

type State = { nextId: number; notices: MemberNotice[] };
const initial = (): State => ({ nextId: 1, notices: [] });
let state = initial();
const save = registerSnapshotStore(
  "member-notices",
  () => state,
  (saved: Partial<State>) => { state = { ...initial(), ...saved }; }
);

export function resetMemberNoticesForTests(): void {
  state = initial();
}

type Member = NonNullable<ReturnType<typeof accounts.findUserById>>;
const isMember = (u: Member | undefined): u is Member => Boolean(u) && (u!.role ?? "user") === "user";

export function canEmailMember(u: Member): boolean {
  return Boolean(u.email) && !u.email.endsWith("@msap.local") && u.active !== false && mayEnter(u);
}

export function sendNotice(
  by: { name?: string | null; email?: string | null },
  input: { title: string; body: string; userIds: number[]; email: boolean }
): MemberNotice | null {
  const members = Array.from(new Set(input.userIds)).map(accounts.findUserById).filter(isMember);
  if (!members.length) return null;
  const emailTo = input.email && isSmtpConfigured() ? members.filter(canEmailMember).map((m) => m.id) : [];
  const notice: MemberNotice = {
    id: state.nextId++,
    title: input.title,
    body: input.body,
    sentAt: new Date().toISOString(),
    sentBy: by.name?.trim() || by.email || "National Office",
    recipients: members.map((m) => m.id),
    readBy: [],
    emailTotal: emailTo.length,
    emailWaiting: emailTo,
  };
  state.notices.push(notice);
  save();
  return notice;
}

/** Remove a notice from every portal and stop emails that haven't left. */
export function withdrawNotice(id: number): MemberNotice | null {
  const notice = state.notices.find((n) => n.id === id);
  if (!notice) return null;
  state.notices = state.notices.filter((n) => n !== notice);
  notice.emailWaiting = [];
  save();
  return notice;
}

export function listSentNotices() {
  return state.notices
    .map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      sentAt: n.sentAt,
      sentBy: n.sentBy,
      recipients: n.recipients.length,
      recipientName: n.recipients.length === 1 ? accounts.findUserById(n.recipients[0])?.name ?? null : null,
      read: n.readBy.length,
      emailTotal: n.emailTotal,
      emailWaiting: n.emailWaiting.length,
    }))
    .reverse();
}

export function noticesFor(userId: number) {
  return state.notices
    .filter((n) => n.recipients.includes(userId))
    .map((n) => ({ id: n.id, title: n.title, body: n.body, sentAt: n.sentAt, read: n.readBy.includes(userId) }))
    .reverse();
}

export function markNoticesRead(userId: number, ids: number[]): void {
  let changed = false;
  for (const n of state.notices) {
    if (!ids.includes(n.id) || !n.recipients.includes(userId) || n.readBy.includes(userId)) continue;
    n.readBy.push(userId);
    changed = true;
  }
  if (changed) save();
}

/** Called every minute. Queues the next few emails while today's allowance lasts. */
export async function sendNextNoticeEmails(): Promise<number> {
  if (!state.notices.some((n) => n.emailWaiting.length) || !isSmtpConfigured()) return 0;
  let allowance = Math.min(BATCH_PER_MINUTE, getInvitationSettings().dailyLimit - (await emailsInLastDay()));
  let sent = 0;
  for (const notice of [...state.notices]) {
    while (allowance > 0 && notice.emailWaiting.length) {
      const userId = notice.emailWaiting[0];
      const user = accounts.findUserById(userId);
      if (user && canEmailMember(user)) {
        const emailId = await queueMemberNoticeEmail({
          recipientEmail: user.email,
          memberName: user.name || "Member",
          title: notice.title,
          body: notice.body,
          portalUrl: `${accounts.getPortalBaseUrl()}/notices`,
        });
        if (emailId === null) return sent; // not queued; try again next minute
        sent += 1;
        allowance -= 1;
      }
      notice.emailWaiting = notice.emailWaiting.filter((id) => id !== userId);
      save();
    }
  }
  if (sent) log.info({ sent }, "Notice emails queued");
  return sent;
}
