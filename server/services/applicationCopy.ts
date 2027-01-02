/** Makes the applicant's copy of the membership form, and emails it. */
import { applicationNumber, type ConsentAnswers, type Guardian, PRIVACY_VERSION } from "@shared/consents";
import { childLogger } from "../_core/logger";
import { storageGetSignedUrl } from "../storage";
import { renderApplicationPdf, type ApplicationFields, type ApplicationPdf } from "./applicationPdf";
import { consentOfApplication, markCopySent } from "./consentService";
import { isSmtpConfigured, sendApplicationCopy } from "./emailService";
import { emailsInLastDay, getInvitationSettings } from "./memberInvitationService";
import { automaticEmails } from "./testPhase";

const log = childLogger("ApplicationCopy");
type Copy = { number: string; to: string; name: string; render: (hideCnic?: boolean) => Promise<Buffer> };
const copyOf = (a: ApplicationPdf): Copy => ({ number: a.number, to: a.fields.email, name: a.fields.fullName, render: (hideCnic = false) => renderApplicationPdf({ ...a, hideCnic }) });

/** Sends it, and returns why not when it could not be sent. */
export async function emailCopy(id: number | null, copy: Copy): Promise<string | null> {
  if (!isSmtpConfigured()) return "Email sending is not set up (SMTP settings).";
  if ((await emailsInLastDay()) >= getInvitationSettings().dailyLimit) return "Today's email limit is reached. Try again tomorrow.";
  if (!(await sendApplicationCopy({ to: copy.to, name: copy.name, number: copy.number, file: await copy.render(true) }))) return "The mail server did not take the email. Check the address and try again.";
  if (id) markCopySent(id);
  return null;
}

type Sent = ApplicationFields & { profilePhoto: { base64: string }; feeReceipt?: unknown; cnicCopy?: unknown; cv?: unknown };
/** Right after the form is sent. Never throws: the application is already on file. */
export async function applicantsCopy(a: { id: number | null; number: string; application: Sent; consents: ConsentAnswers; guardian?: Guardian }): Promise<{ pdf: string | null; emailed: boolean }> {
  try {
    const f = a.application;
    const copy = copyOf({
      number: a.number, submittedAt: new Date(), fields: f, photo: Buffer.from(f.profilePhoto.base64, "base64"),
      files: { cnic: Boolean(f.cnicCopy), receipt: Boolean(f.feeReceipt), cv: Boolean(f.cv) },
      consent: { answers: a.consents, guardian: a.guardian, version: PRIVACY_VERSION },
    });
    const pdf = (await copy.render()).toString("base64");
    // In the test phase no email goes out by itself; an official can still send it from the applications page.
    const problem = automaticEmails() ? await emailCopy(a.id, copy).catch((err) => { log.error({ err }, "Copy of an application could not be emailed"); return "failed"; }) : "test phase";
    return { pdf, emailed: problem === null };
  } catch (err) {
    log.error({ err }, "Copy of an application could not be made");
    return { pdf: null, emailed: false };
  }
}

async function storedPhoto(url: string | null): Promise<Buffer | null> {
  const key = url?.startsWith("/manus-storage/") ? url.slice("/manus-storage/".length) : null;
  if (!key) return null;
  try {
    const res = await fetch(await storageGetSignedUrl(key), { signal: AbortSignal.timeout(10_000) });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch (err) {
    log.warn({ err }, "Photo of an application could not be read");
    return null;
  }
}

/** The copy of an application on file. */
export async function copyFromRecord(id: number): Promise<Copy | null> {
  const { getMembershipApplication } = await import("../db");
  const a = await getMembershipApplication(id);
  if (!a) return null;
  return copyOf({
    number: applicationNumber(a.id, a.submittedAt), submittedAt: a.submittedAt, fields: a, photo: await storedPhoto(a.profilePhotoUrl),
    files: { cnic: Boolean(a.cnicCopyUrl), receipt: Boolean(a.feeReceiptUrl), cv: Boolean(a.cvUrl) }, consent: consentOfApplication(a.id),
  });
}
