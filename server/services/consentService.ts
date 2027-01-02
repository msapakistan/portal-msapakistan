/** Who agreed to what, when, and to which version. Every answer is kept; the newest one counts. */
import { PRIVACY_VERSION, type ConsentAnswers, type Guardian } from "@shared/consents";
import { registerSnapshotStore } from "./snapshotStore";

export type ConsentRecord = {
  id: number; at: string; version: string;
  /** Where the answer was given: the membership form, opening the account, or the member's settings. */
  from: "application" | "account" | "settings";
  applicationId: number | null; userId: number | null;
  name: string; email: string;
  answers: Partial<ConsentAnswers>;
  guardian?: Guardian;
  /** When the applicant was emailed a copy of the form. */
  copySentAt?: string;
};

let records: ConsentRecord[] = [];
const save = registerSnapshotStore("consents", () => records, (saved: ConsentRecord[]) => { records = saved; });
export const resetConsentsForTests = (): void => { records = []; };

const same = (email: string) => email.trim().toLowerCase();
export function recordConsent(r: Omit<ConsentRecord, "id" | "at" | "version" | "email"> & { email: string }): ConsentRecord {
  const made = { ...r, email: same(r.email), id: (records[records.length - 1]?.id ?? 0) + 1, at: new Date().toISOString(), version: PRIVACY_VERSION };
  records.push(made);
  save();
  return made;
}

export const consentOfApplication = (applicationId: number): ConsentRecord | null => records.find((r) => r.applicationId === applicationId) ?? null;
export function markCopySent(applicationId: number): void {
  const r = consentOfApplication(applicationId);
  if (!r) return;
  r.copySentAt = new Date().toISOString();
  save();
}

export type Person = { id: number; email: string | null };
/** An application is matched by its email, because the account is made later. */
const of = (p: Person) => records.filter((r) => r.userId === p.id || (r.userId === null && p.email !== null && r.email === same(p.email)));
/** A person's answers now, with the day they agreed to the policy in force. */
export function consentsOf(p: Person): { agreedAt: string | null; newsletter: boolean; media: boolean } {
  const mine = of(p), last = (key: "newsletter" | "media") => mine.filter((r) => r.answers[key] !== undefined).pop()?.answers[key] ?? false;
  return { agreedAt: mine.filter((r) => r.answers.privacy && r.version === PRIVACY_VERSION).pop()?.at ?? null, newsletter: last("newsletter"), media: last("media") };
}

/** One row per person, newest answers, for the consent page and the newsletter list. */
export function consentList(emailOf: (userId: number) => string | null) {
  const people = new Map<string, { name: string; email: string; member: boolean; policy: string | null; agreedAt: string | null; newsletter: boolean; media: boolean; guardian: Guardian | null }>();
  for (const r of records) {
    const email = same((r.userId !== null && emailOf(r.userId)) || r.email);
    const p = people.get(email) ?? { name: r.name, email, member: false, policy: null, agreedAt: null, newsletter: false, media: false, guardian: null };
    p.name = r.name;
    p.member ||= r.userId !== null;
    if (r.answers.privacy) { p.policy = r.version; p.agreedAt = r.at; }
    p.newsletter = r.answers.newsletter ?? p.newsletter;
    p.media = r.answers.media ?? p.media;
    p.guardian = r.guardian ?? p.guardian;
    people.set(email, p);
  }
  return Array.from(people.values()).reverse();
}
