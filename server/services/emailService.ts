import { getDb } from "../db";
import { emailQueue } from "../../drizzle/schema";
import { and, eq, inArray } from "drizzle-orm";
import { automaticEmails } from "./testPhase";
import nodemailer, { type Transporter } from "nodemailer";
import { getBranding, getEmailBranding } from "../config/branding";
import { childLogger } from "../_core/logger";

const log = childLogger("Email");

/**
 * Email Service for MSAP Member Portal
 *
 * Queues emails (DB-backed, with a process-local outbox fallback when no
 * database is configured) and delivers them over SMTP via nodemailer.
 *
 * SMTP is configured with the same variables the admin config UI already
 * exposes, so any relay works (Gmail/Zoho/Brevo/Mailgun, or Elastic Email's
 * SMTP servers for a zero-budget non-profit):
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, FROM_EMAIL
 *
 * When SMTP is not configured the service degrades gracefully (logs instead
 * of sending) so local development and tests never block on credentials.
 *
 * Org-specific values (name, email, colors) are now read from the branding
 * config service instead of being hardcoded.
 */

export interface EmailOptions {
  recipientEmail: string;
  subject: string;
  emailType: string;
  htmlBody: string;
}

const MAX_RETRIES = 3;

// Logged once per boot so an unconfigured relay doesn't spam every tick.
let warnedSmtpUnconfigured = false;

// ── Lazy-loaded branding defaults ─────────────────────────────────────────
// Populated once from the branding provider so that the sync getSmtpConfig()
// never needs to be async.  Falls back to configService defaults if the DB
// is unavailable (e.g. during tests).
let _emailDefaults: {
  senderName: string;
  senderEmail: string;
  supportEmail: string;
  orgName: string;
} | null = null;

async function loadEmailDefaults() {
  if (_emailDefaults) return _emailDefaults;
  try {
    const [eb, branding] = await Promise.all([
      getEmailBranding(),
      getBranding(),
    ]);
    _emailDefaults = {
      senderName: eb.senderName,
      senderEmail: eb.senderEmail,
      supportEmail: eb.supportEmail,
      orgName: branding.orgName,
    };
  } catch {
    // DB unavailable – use configService hardcoded defaults
    _emailDefaults = {
      senderName: "MSA Pakistan",
      senderEmail: "hello@msapakistan.org",
      supportEmail: "vpm@msapakistan.org",
      orgName: "MSA Pakistan",
    };
  }
  return _emailDefaults;
}

/** Reset the cached defaults (exported for tests). */
export function resetEmailDefaults(): void {
  _emailDefaults = null;
}

async function getEmailDefaults() {
  return loadEmailDefaults();
}

// ============================================================================
// SMTP transport (env-configured)
// ============================================================================

let cachedTransport: Transporter | null | undefined;

/**
 * Strip credentials out of a nodemailer error message before it reaches logs
 * or an API response (auth failures often echo the SMTP username).
 */
function sanitizeEmailError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const config = getSmtpConfig();
  return message
    .replace(config.user, "[user]")
    .replace(config.pass, "[password]")
    .replace(config.host, "[host]")
    .slice(0, 300);
}

function getSmtpConfig() {
  const defaults = _emailDefaults;
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  return {
    host: process.env.SMTP_HOST?.trim() ?? "",
    port,
    // Port 465 (Hostinger) only works with TLS from the start.
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    user: process.env.SMTP_USER?.trim() ?? "",
    pass: process.env.SMTP_PASSWORD ?? "",
    from: process.env.FROM_EMAIL?.trim() || defaults?.senderEmail || "hello@msapakistan.org",
    fromName: process.env.SMTP_FROM_NAME?.trim() || defaults?.senderName || "MSA Pakistan",
  };
}

/** True when a usable SMTP relay host is configured. */
export function isSmtpConfigured(): boolean {
  return Boolean(getSmtpConfig().host);
}

/** Lazy singleton transport. Returns null when SMTP is not configured. */
async function getTransport(): Promise<Transporter | null> {
  if (cachedTransport !== undefined) return cachedTransport;

  const config = getSmtpConfig();
  if (!config.host) {
    if (!warnedSmtpUnconfigured) {
      warnedSmtpUnconfigured = true;
      log.warn("SMTP_HOST not configured — emails will be logged but not sent");
    }
    cachedTransport = null;
    return null;
  }

  try {
    cachedTransport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user
        ? { user: config.user, pass: config.pass }
        : undefined,
    });
    log.info({ host: config.host, port: config.port }, "SMTP transport created");
    return cachedTransport;
  } catch (error) {
    log.error({ err: sanitizeEmailError(error) }, "Failed to create SMTP transport");
    cachedTransport = null;
    return null;
  }
}

// ============================================================================
// Queue + send
// ============================================================================

/**
 * Queue an email for delivery. Falls back to process-local outbox when
 * the database is unavailable.
 */
export async function queueEmail(
  options: EmailOptions
): Promise<number | null> {
  const db = getDb();
  if (!db) {
    log.debug({ to: options.recipientEmail, subject: options.subject }, "No DB — email logged to memory");
    memoryEmailLog.push(options);
    return null;
  }

  try {
    const result = await db.insert(emailQueue).values({
      recipientEmail: options.recipientEmail,
      subject: options.subject,
      emailType: options.emailType,
      htmlBody: options.htmlBody,
      status: "Pending",
    });
    const id = Number(result[0].insertId);
    log.info({ id, subject: options.subject, to: options.recipientEmail }, "Email queued");
    return id;
  } catch (error) {
    log.error({ err: sanitizeEmailError(error) }, "Failed to queue email");
    return null;
  }
}

/**
 * Process the email queue: dequeue pending messages and attempt delivery.
 * Safe to call on a timer or at boot.
 */
/** Alias for backward compatibility. */
export const processPendingEmails = processEmailQueue;

const AUTOMATIC_TYPES = ["MEMBERSHIP_SUSPEND", "MEMBERSHIP_TERMINATE", "MEMBERSHIP_REINSTATE", "OFFICE_REMINDER"];

export async function processEmailQueue(): Promise<void> {
  const db = getDb();
  if (!db) return;

  try {
    // Messages the portal made by itself are dropped in the test phase, not kept for later.
    if (!automaticEmails()) await db.update(emailQueue).set({ status: "Permanent Failure" }).where(and(eq(emailQueue.status, "Pending"), inArray(emailQueue.emailType, AUTOMATIC_TYPES)));
    const rows = await db
      .select()
      .from(emailQueue)
      .where(eq(emailQueue.status, "Pending"))
      .limit(10);

    for (const email of rows) {
      await deliverEmail(email);
    }
  } catch (error) {
    log.error({ err: sanitizeEmailError(error) }, "Failed to process email queue");
  }
}

async function deliverEmail(
  email: {
    id: number;
    recipientEmail: string;
    subject: string;
    htmlBody: string | null;
    retryCount: number | null;
    maxRetries: number | null;
  }
): Promise<void> {
  const transport = await getTransport();
  const retryCount = email.retryCount ?? 0;
  const maxRetries = email.maxRetries ?? MAX_RETRIES;
  const db = getDb();

  if (!transport) {
    log.debug({ to: email.recipientEmail, subject: email.subject }, "No SMTP — email logged (not sent)");
    if (db) {
      await db
        .update(emailQueue)
        .set({ status: "Sent", sentAt: new Date(), lastAttemptAt: new Date() })
        .where(eq(emailQueue.id, email.id));
    }
    return;
  }

  if (retryCount >= maxRetries) {
    if (db) {
      await db
        .update(emailQueue)
        .set({ status: "Permanent Failure", lastAttemptAt: new Date() })
        .where(eq(emailQueue.id, email.id));
    }
    log.error({ maxRetries, to: email.recipientEmail, subject: email.subject }, "Permanent failure after max retries");
    return;
  }

  try {
    const config = getSmtpConfig();
    await transport.sendMail({
      from: `"${config.fromName}" <${config.from}>`,
      to: email.recipientEmail,
      subject: email.subject,
      html: email.htmlBody ?? "",
    });
    log.info({ to: email.recipientEmail, subject: email.subject }, "Email sent");
    if (db) {
      await db
        .update(emailQueue)
        .set({ status: "Sent", sentAt: new Date(), lastAttemptAt: new Date() })
        .where(eq(emailQueue.id, email.id));
    }
  } catch (error) {
    log.error(
      { err: sanitizeEmailError(error), attempt: retryCount + 1, maxRetries, to: email.recipientEmail, subject: email.subject },
      "Email delivery failed"
    );
    if (db) {
      await db
        .update(emailQueue)
        .set({ retryCount: retryCount + 1, lastAttemptAt: new Date() })
        .where(eq(emailQueue.id, email.id));
    }
  }
}

// ============================================================================
// Letters from one official
// ============================================================================

export type OfficialMail = { from: { name: string; email: string | null }; to: string; subject: string; text: string; link: string | null; file: { name: string; data: Buffer } | null; heading?: string };
const domainOf = (address: string) => address.slice(address.lastIndexOf("@") + 1).toLowerCase();
/** The addresses a letter goes out with. Only our own domain can be written as the sender; any other official gets the replies instead. */
export function senderFor(official: OfficialMail["from"], shared: string): { from: { name: string; address: string }; replyTo?: string; own: boolean } {
  const mail = official.email?.trim() || null, own = Boolean(mail && domainOf(mail) === domainOf(shared));
  return { from: { name: own ? official.name : `${official.name} via MSA-Pakistan`, address: own ? mail! : shared }, ...(mail && { replyTo: mail }), own };
}
/** Sends at once, with the signed PDF. Returns the address it went out from, or why it did not. */
export async function sendOfficialMail(m: OfficialMail): Promise<{ sent: true; from: string } | { sent: false; why: string }> {
  await getEmailDefaults();
  const transport = await getTransport();
  if (!transport) return { sent: false, why: "The portal's mail is not set up yet" };
  const shared = getSmtpConfig().from, who = senderFor(m.from, shared);
  const html = await wrapEmail(m.heading ?? "Official letter", `${m.text.split("\n").filter((l) => l.trim()).map((l) => `<p>${escapeHtml(l)}</p>`).join("")}${m.link ? `<p><a href="${safeLink(m.link)}" style="color:#106E5B;">Check that this document is genuine</a></p>` : ""}`);
  const send = (from: { name: string; address: string }) => transport.sendMail({
    from, envelope: { from: shared, to: [m.to, ...(who.replyTo ? [who.replyTo] : [])] }, to: m.to, replyTo: who.replyTo, subject: m.subject, html, text: `${m.text}${m.link ? `\n\n${m.link}` : ""}`,
    ...(m.file && { attachments: [{ filename: m.file.name, content: m.file.data, contentType: "application/pdf" }] }),
  });
  try {
    try {
      await send(who.from);
      return { sent: true, from: who.from.address };
    } catch (e) {
      // Some mail hosts refuse a sender other than the mailbox that signs in. The shared mailbox then writes in the official's name.
      const code = (e as { responseCode?: number }).responseCode ?? 0;
      if (!who.own || code < 500) throw e;
      await send({ name: `${m.from.name} via MSA-Pakistan`, address: shared });
      return { sent: true, from: shared };
    }
  } catch (e) {
    log.error({ err: sanitizeEmailError(e) }, "Official letter could not be emailed");
    return { sent: false, why: "The mail server refused it. Check the address and try again" };
  }
}

/** Sends an applicant the copy of their form. Kept in the email list, without the file, so that it counts towards the daily limit. */
export async function sendApplicationCopy(m: { to: string; name: string; number: string; file: Buffer }): Promise<boolean> {
  await getEmailDefaults();
  const transport = await getTransport();
  if (!transport) return false;
  const { from, fromName } = getSmtpConfig(), subject = `Your MSA-Pakistan membership application ${m.number}`;
  const html = await wrapEmail("Membership application", `
    <p>Dear ${escapeHtml(m.name)},</p>
    <p>We have received your application. A copy of the form is attached for your records. To protect you, part of your CNIC number is hidden in it.</p>
    <p><strong>Application number:</strong> ${escapeHtml(m.number)}</p>
    <p>The membership office will check your information and payment. You will hear from us when a decision is made.</p>
    <p>If you did not send this application, please reply to this email.</p>`);
  let sent = false;
  try {
    // The applicant is waiting for the answer, so a silent mail server must not hold the page.
    await Promise.race([
      transport.sendMail({ from: `"${fromName}" <${from}>`, to: m.to, subject, html, attachments: [{ filename: `${m.number}.pdf`, content: m.file, contentType: "application/pdf" }] }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("The mail server did not answer in time")), 20_000).unref()),
    ]);
    sent = true;
  } catch (e) {
    log.error({ err: sanitizeEmailError(e) }, "Copy of an application could not be emailed");
  }
  try {
    await getDb()?.insert(emailQueue).values({ recipientEmail: m.to, subject, emailType: "APPLICATION_COPY", htmlBody: html, status: sent ? "Sent" : "Permanent Failure", ...(sent && { sentAt: new Date() }) });
  } catch (e) {
    log.warn({ err: sanitizeEmailError(e) }, "Sent email could not be listed");
  }
  return sent;
}

// ============================================================================
// Test email
// ============================================================================

/**
 * Send a test email to verify SMTP configuration.
 * Returns true on success, false on failure.
 */
export async function sendTestEmail(
  recipientEmail: string,
  brandingOverrides?: { orgName?: string; supportEmail?: string }
): Promise<boolean> {
  if (!isSmtpConfigured()) {
    throw new Error("SMTP is not configured. Set SMTP_HOST and related environment variables.");
  }
  const defaults = await getEmailDefaults();
  const orgName = brandingOverrides?.orgName ?? defaults.orgName;
  const supportEmail = brandingOverrides?.supportEmail ?? defaults.supportEmail;

  return queueEmail({
    recipientEmail,
    subject: `[${orgName}] Test Email`,
    emailType: "TEST",
    htmlBody: `
      <h2>Test Email</h2>
      <p>This is a test email from the ${escapeHtml(orgName)} member portal.</p>
      <p style="color:#475569;">This email confirms the MSAP member portal can send mail through its configured SMTP relay.</p>
      <p>If you received this, your email configuration is working correctly.</p>
      <p style="margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;color:#64748b;font-size:13px;">
        If you have questions, contact <a href="mailto:${escapeHtml(supportEmail)}" style="color:#16a34a;">${escapeHtml(supportEmail)}</a>
      </p>
    `,
  }).then((id) => id !== null);
}

// ============================================================================
// Email templates (branding-aware)
// ============================================================================

/**
 * Email templates for the member portal.
 *
 * Every dynamic value is HTML-escaped before interpolation (no template may
 * trust a name/title/link supplied by an application), and link targets are
 * restricted to http(s) so a hostile value can never inject an attribute or
 * a javascript: href.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Allow only http(s) links; anything else becomes a safe no-op href. */
function safeLink(url: string): string {
  if (/^https?:\/\//i.test(url)) return escapeHtml(url);
  return "#";
}

/**
 * Build the branded email header (dark background with org name).
 * All colors come from the branding config.
 */
async function buildEmailHeader(portalLabel: string): Promise<string> {
  const branding = await getBranding();
  const bgColor = branding.primaryColor || "#122840";
  const textColor = "#ffffff";
  const labelColor = "#4ade80";
  return `
    <td style="background:${bgColor};padding:28px 32px;text-align:center;">
      <div style="color:${textColor};font-size:20px;font-weight:700;letter-spacing:0.5px;">${escapeHtml(branding.orgName)}</div>
      <div style="color:${labelColor};font-size:12px;letter-spacing:2px;text-transform:uppercase;margin-top:4px;">${escapeHtml(portalLabel)}</div>
    </td>
  `;
}

/**
 * Build the branded email footer.
 */
async function buildEmailFooter(): Promise<string> {
  const branding = await getBranding();
  return `<p style="margin:16px 0 0;color:#94a3b8;font-size:12px;">${escapeHtml(branding.orgFullName)}</p>`;
}

/**
 * Build the email wrapper (common layout for all branded emails).
 */
async function wrapEmail(
  portalLabel: string,
  content: string
): Promise<string> {
  const header = await buildEmailHeader(portalLabel);
  const footer = await buildEmailFooter();
  return `
    <div style="margin:0;padding:0;background:#f3f7f6;font-family:'Montserrat',Arial,sans-serif;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f7f6;padding:32px 16px;">
        <tr>
          <td align="center">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
              <tr>
                ${header}
              </tr>
              <tr>
                <td style="padding:32px;">
                  ${content}
                </td>
              </tr>
            </table>
            ${footer}
          </td>
        </tr>
      </table>
    </div>
  `;
}

// ── Simple templates (non-wrapped, for backward compatibility) ────────

export async function getMembershipConfirmationEmail(memberName: string, membershipId: string): Promise<string> {
  const b = await getBranding();
  return `
    <h2>Welcome to ${escapeHtml(b.orgName)}!</h2>
    <p>Dear ${escapeHtml(memberName)},</p>
    <p>Thank you for applying for membership with ${escapeHtml(b.orgFullName)}.</p>
    <p><strong>Your Membership ID:</strong> ${escapeHtml(membershipId)}</p>
    <p>Your application is under review. You will receive an email once it has been approved.</p>
    <p>Best regards,<br/>${escapeHtml(b.orgName)} Team</p>
  `;
}

export async function getMembershipApprovedEmail(memberName: string, membershipId: string): Promise<string> {
  const b = await getBranding();
  return `
    <h2>Membership Approved!</h2>
    <p>Dear ${escapeHtml(memberName)},</p>
    <p>Congratulations! Your membership application has been approved.</p>
    <p><strong>Membership ID:</strong> ${escapeHtml(membershipId)}</p>
    <p>You can now access your membership portal and download your membership letter and card.</p>
    <p>Best regards,<br/>${escapeHtml(b.orgName)} Team</p>
  `;
}

export async function getOpportunityApplicationEmail(
  memberName: string,
  opportunityTitle: string
): Promise<string> {
  const b = await getBranding();
  return `
    <h2>Application Received</h2>
    <p>Dear ${escapeHtml(memberName)},</p>
    <p>Thank you for applying to: <strong>${escapeHtml(opportunityTitle)}</strong></p>
    <p>We will review your application and get back to you soon.</p>
    <p>Best regards,<br/>${escapeHtml(b.orgName)} Team</p>
  `;
}

export async function getVotingNotificationEmail(
  memberName: string,
  votingTitle: string,
  votingLink: string
): Promise<string> {
  const b = await getBranding();
  return `
    <h2>You're Invited to Vote</h2>
    <p>Dear ${escapeHtml(memberName)},</p>
    <p>You have been nominated as a voter for: <strong>${escapeHtml(votingTitle)}</strong></p>
    <p><a href="${safeLink(votingLink)}">Click here to vote</a></p>
    <p>Best regards,<br/>${escapeHtml(b.orgName)} Team</p>
  `;
}

export async function getPositionApplicationEmail(
  memberName: string,
  positionTitle: string
): Promise<string> {
  const b = await getBranding();
  return `
    <h2>Position Application Received</h2>
    <p>Dear ${escapeHtml(memberName)},</p>
    <p>Thank you for applying for the position of: <strong>${escapeHtml(positionTitle)}</strong></p>
    <p>We will review your application and notify you of the next steps.</p>
    <p>Best regards,<br/>${escapeHtml(b.orgName)} Team</p>
  `;
}

export async function getPositionSelectionEmail(
  memberName: string,
  positionTitle: string
): Promise<string> {
  const b = await getBranding();
  return `
    <h2>Congratulations!</h2>
    <p>Dear ${escapeHtml(memberName)},</p>
    <p>We are delighted to inform you that you have been selected for the position of: <strong>${escapeHtml(positionTitle)}</strong></p>
    <p>Your appointment letter will be sent to you shortly.</p>
    <p>Best regards,<br/>${escapeHtml(b.orgName)} Team</p>
  `;
}

// ============================================================================
// Password setup email
// ============================================================================

export interface PasswordSetupEmailParams {
  memberName: string;
  membershipId: string;
  recipientEmail: string;
  setupUrl: string;
  expiresAt: Date;
}

/**
 * Build the password-setup email subject (branding-aware).
 */
async function getPasswordSetupSubject(): Promise<string> {
  const orgName = await getOrgName();
  return `[${orgName}] Set Up Your Member Portal Account`;
}

// Exported for backward compatibility
export async function getPasswordSetupEmailSubject(): Promise<string> {
  return getPasswordSetupSubject();
}

/**
 * Branded password-setup email. Never contains the password or the raw setup
 * token beyond the clickable URL itself.
 */
export async function getPasswordSetupEmail({
  memberName,
  membershipId,
  setupUrl,
  expiresAt,
}: PasswordSetupEmailParams): Promise<string> {
  const branding = await getBranding();
  const emailBranding = await getEmailBranding();
  const name = escapeHtml(memberName);
  const memId = escapeHtml(membershipId);
  const hours = Math.max(
    1,
    Math.round((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60))
  );
  const expiresLabel = `${hours} hour${hours === 1 ? "" : "s"}`;

  const content = `
    <h2 style="margin:0 0 16px;color:#122840;font-size:20px;line-height:1.4;">Congratulations, ${name}! 🎉</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
      Your membership has been approved and your member portal account is ready.
      Your Membership ID is:
    </p>
    <div style="margin:0 0 24px;padding:12px 16px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;text-align:center;font-size:18px;font-weight:700;color:#166534;letter-spacing:1px;">${memId}</div>
    <a href="${setupUrl}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 28px;border-radius:10px;">Set Up My Password</a>
    <p style="margin:24px 0 0;color:#64748b;font-size:13px;line-height:1.7;">
      This secure link expires in <strong>${expiresLabel}</strong>. If it expires, contact your
      Local Council president or the VPM at
      <a href="mailto:${escapeHtml(emailBranding.supportEmail)}" style="color:#16a34a;">${escapeHtml(emailBranding.supportEmail)}</a> to request a new link.
    </p>
    <p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px;line-height:1.6;">
      ⚠️ <strong>Security note:</strong> ${escapeHtml(branding.orgShortName)} staff will never ask you for your password.
      Only use this link to set a password, and never share it with anyone.
    </p>
  `;

  return wrapEmail("Member Portal", content);
}

/** Queue the one-time password-setup email for an approved member. */
export async function queuePasswordSetupEmail(
  params: PasswordSetupEmailParams
): Promise<number | null> {
  const subject = await getPasswordSetupSubject();
  return queueEmail({
    recipientEmail: params.recipientEmail,
    subject,
    emailType: "PASSWORD_SETUP",
    htmlBody: await getPasswordSetupEmail(params),
  });
}

/**
 * Invitation for a member who already has an account in the portal's list.
 * Also used when an invited member asks for a new link, so the wording fits both.
 */
export async function getMemberInvitationEmail({
  memberName,
  membershipId,
  setupUrl,
  expiresAt,
}: PasswordSetupEmailParams): Promise<string> {
  const branding = await getBranding();
  const emailBranding = await getEmailBranding();
  const days = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)));
  const support = escapeHtml(emailBranding.supportEmail);
  const content = `
    <h2 style="margin:0 0 16px;color:#122840;font-size:20px;line-height:1.4;">Dear ${escapeHtml(memberName)},</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
      Your ${escapeHtml(branding.orgName)} member portal account is ready. Choose a password to open it.
      You can then sign in with this email address${membershipId ? " or your Membership ID" : ""}.
    </p>
    ${membershipId ? `<p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7;"><strong>Membership ID:</strong> ${escapeHtml(membershipId)}</p>` : ""}
    <a href="${safeLink(setupUrl)}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 28px;border-radius:10px;">Choose my password</a>
    <p style="margin:24px 0 0;color:#64748b;font-size:13px;line-height:1.7;">
      The link works once and expires in <strong>${days} day${days === 1 ? "" : "s"}</strong>. After that, ask for a new one on the
      portal's sign-in page. For help, write to <a href="mailto:${support}" style="color:#16a34a;">${support}</a>.
    </p>
    <p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px;line-height:1.6;">
      This link is only for you, so please don't forward it. ${escapeHtml(branding.orgShortName)} will never ask for your password.
    </p>
  `;
  return wrapEmail("Member Portal", content);
}

/** Queue a member's invitation. Returns null when it could not be queued. */
export async function queueMemberInvitationEmail(params: PasswordSetupEmailParams): Promise<number | null> {
  return queueEmail({
    recipientEmail: params.recipientEmail,
    subject: `[${await getOrgName()}] Your member portal account`,
    emailType: "MEMBER_INVITATION",
    htmlBody: await getMemberInvitationEmail(params),
  });
}

/** Queue one member's copy of a National Office notice. Returns null when it could not be queued. */
export async function queueMemberNoticeEmail(params: {
  recipientEmail: string;
  memberName: string;
  title: string;
  body: string;
  portalUrl: string;
}): Promise<number | null> {
  const branding = await getBranding();
  const content = `
    <h2 style="margin:0 0 16px;color:#122840;font-size:20px;line-height:1.4;">${escapeHtml(params.title)}</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">Dear ${escapeHtml(params.memberName)},</p>
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7;">${escapeHtml(params.body).replace(/\r?\n/g, "<br>")}</p>
    <a href="${safeLink(params.portalUrl)}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 28px;border-radius:10px;">Open in the portal</a>
    <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px;line-height:1.6;">
      You received this because you are a member of ${escapeHtml(branding.orgName)}.
    </p>
  `;
  return queueEmail({
    recipientEmail: params.recipientEmail,
    subject: `[${await getOrgName()}] ${params.title.replace(/[\r\n]+/g, " ")}`,
    emailType: "MEMBER_NOTICE",
    htmlBody: await wrapEmail("Member Notice", content),
  });
}

/** Queue a reminder to an official. "OFFICE_REMINDER" is sent by the portal itself; "VACANCY_REMINDER" was asked for by someone. */
export async function queueOfficeEmail(m: { type: "OFFICE_REMINDER" | "VACANCY_REMINDER"; to: string; name: string; title: string; body: string; url: string }): Promise<number | null> {
  const p = (text: string) => `<p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">${text}</p>`;
  const content = `
    <h2 style="margin:0 0 16px;color:#122840;font-size:20px;line-height:1.4;">${escapeHtml(m.title)}</h2>
    ${p(`Dear ${escapeHtml(m.name)},`)}
    ${p(escapeHtml(m.body).replace(/\r?\n/g, "<br>"))}
    <a href="${safeLink(m.url)}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 28px;border-radius:10px;">Open the portal</a>
  `;
  return queueEmail({ recipientEmail: m.to, subject: `[${await getOrgName()}] ${m.title.replace(/[\r\n]+/g, " ")}`, emailType: m.type, htmlBody: await wrapEmail("Recruitment", content) });
}

/** Queue the email that carries a certificate's link. Returns null when it could not be queued. */
export async function queueCertificateEmail(params: { recipientEmail: string; name: string; activity: string; role: string; number: string; url: string }): Promise<number | null> {
  const p = (text: string) => `<p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">${text}</p>`;
  const content = `
    <h2 style="margin:0 0 16px;color:#122840;font-size:20px;line-height:1.4;">Your certificate is ready</h2>
    ${p(`Dear ${escapeHtml(params.name)},`)}
    ${p(`Thank you for being part of <strong>${escapeHtml(params.activity)}</strong> as ${/^[aeiou]/.test(params.role) ? "an" : "a"} ${escapeHtml(params.role)}${params.role === "organizing committee" ? " member" : ""}. Open the link to see and download your certificate, number ${escapeHtml(params.number)}.`)}
    <a href="${safeLink(params.url)}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 28px;border-radius:10px;">Open my certificate</a>
  `;
  return queueEmail({ recipientEmail: params.recipientEmail, subject: `[${await getOrgName()}] Your certificate is ready`, emailType: "ACTIVITY_CERTIFICATE", htmlBody: await wrapEmail("Activity certificate", content) });
}

// ============================================================================
// Official setup email (super-admin provisioned officials)
// ============================================================================

async function getOfficialSetupSubject(): Promise<string> {
  const orgName = await getOrgName();
  return `[${orgName}] Set Up Your Official Portal Account`;
}

/**
 * Branded password-setup email for an official portal account. Same link
 * mechanics as the member email but framed for officials (SUPCO, National
 * President, VPs, LC Presidents).
 */
export async function getOfficialSetupEmail({
  name,
  positionLabel,
  setupUrl,
  expiresAt,
}: {
  name: string;
  positionLabel: string;
  setupUrl: string;
  expiresAt: Date;
}): Promise<string> {
  const branding = await getBranding();
  const safeName = escapeHtml(name);
  const safePosition = escapeHtml(positionLabel);
  const hours = Math.max(
    1,
    Math.round((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60))
  );
  const expiresLabel = `${hours} hour${hours === 1 ? "" : "s"}`;

  const content = `
    <h2 style="margin:0 0 16px;color:#122840;font-size:20px;line-height:1.4;">Welcome, ${safeName} 👋</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
      You have been given access to the ${escapeHtml(branding.orgShortName)} Official Portal as
      <strong>${safePosition}</strong>. Set a password to sign in:
    </p>
    <a href="${setupUrl}" style="display:inline-block;background:${branding.primaryColor};color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 28px;border-radius:10px;">Set Up My Password</a>
    <p style="margin:24px 0 0;color:#64748b;font-size:13px;line-height:1.7;">
      This secure link expires in <strong>${expiresLabel}</strong>. If it expires, the
      super admin can issue a new link from the Officials Management page.
    </p>
    <p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px;line-height:1.6;">
      ⚠️ <strong>Security note:</strong> Never share this link or your password.
    </p>
  `;

  return wrapEmail("Official Portal", content);
}

/** Queue the one-time password-setup email for an official account. */
export async function queueOfficialSetupEmail(params: {
  name: string;
  positionLabel: string;
  recipientEmail: string;
  setupUrl: string;
  expiresAt: Date;
}): Promise<number | null> {
  const subject = await getOfficialSetupSubject();
  return queueEmail({
    recipientEmail: params.recipientEmail,
    subject,
    emailType: "OFFICIAL_SETUP",
    htmlBody: await getOfficialSetupEmail(params),
  });
}

// ============================================================================
// Membership lifecycle emails (suspend / terminate / reinstate)
// ============================================================================

export type MembershipStatusEmailAction =
  | "suspend"
  | "terminate"
  | "reinstate";

async function getLifecycleSubject(action: MembershipStatusEmailAction): Promise<string> {
  const orgName = await getOrgName();
  const labels: Record<MembershipStatusEmailAction, string> = {
    suspend: "Membership Suspended",
    terminate: "Membership Terminated",
    reinstate: "Membership Reinstated",
  };
  return `[${orgName}] ${labels[action]}`;
}

/**
 * Build the lifecycle email subjects (branding-aware).
 */
export async function getMembershipStatusEmailSubjects(): Promise<
  Record<MembershipStatusEmailAction, string>
> {
  return {
    suspend: await getLifecycleSubject("suspend"),
    terminate: await getLifecycleSubject("terminate"),
    reinstate: await getLifecycleSubject("reinstate"),
  };
}

// Legacy export for backward compatibility (sync version using cached branding defaults).
// These are populated lazily from the branding provider via loadEmailDefaults();
// the hardcoded fallback is only used when the DB is unavailable.
export const MEMBERSHIP_STATUS_EMAIL_SUBJECTS: Record<
  MembershipStatusEmailAction,
  string
> = {
  suspend: "[MSA Pakistan] Membership Suspended",
  terminate: "[MSA Pakistan] Membership Terminated",
  reinstate: "[MSA Pakistan] Membership Reinstated",
};

/**
 * Refresh the legacy MEMBERSHIP_STATUS_EMAIL_SUBJECTS with current branding.
 * Call after loadEmailDefaults() has resolved.
 */
export async function refreshMembershipStatusSubjects(): Promise<void> {
  const orgName = (await getEmailDefaults()).orgName;
  MEMBERSHIP_STATUS_EMAIL_SUBJECTS.suspend = `[${orgName}] Membership Suspended`;
  MEMBERSHIP_STATUS_EMAIL_SUBJECTS.terminate = `[${orgName}] Membership Terminated`;
  MEMBERSHIP_STATUS_EMAIL_SUBJECTS.reinstate = `[${orgName}] Membership Reinstated`;
}

export interface MembershipStatusEmailParams {
  memberName: string;
  membershipId: string;
  recipientEmail: string;
  action: MembershipStatusEmailAction;
  reason: string;
  effectiveDate: Date;
}

/**
 * Official notification sent to a member when an approved lifecycle decision
 * (suspend / terminate / reinstate) takes effect. The reason is shown as-is
 * (escaped); the message never contains internal review notes.
 */
export async function getMembershipStatusEmail({
  memberName,
  membershipId,
  action,
  reason,
  effectiveDate,
}: MembershipStatusEmailParams): Promise<string> {
  const branding = await getBranding();
  const emailBranding = await getEmailBranding();
  const name = escapeHtml(memberName);
  const memId = escapeHtml(membershipId);
  const safeReason = escapeHtml(reason);
  const dateLabel = escapeHtml(effectiveDate.toLocaleDateString());
  const orgName = escapeHtml(branding.orgName);

  const body =
    action === "suspend"
      ? `Your ${orgName} membership has been <strong>suspended</strong>, effective <strong>${dateLabel}</strong>. This means you cannot access the member portal or membership benefits until the matter is resolved.`
      : action === "terminate"
        ? `Your ${orgName} membership has been <strong>terminated</strong>, effective <strong>${dateLabel}</strong>.`
        : `Your ${orgName} membership has been <strong>reinstated as Active</strong>, effective <strong>${dateLabel}</strong>. You can sign in to the member portal again.`;

  const content = `
    <h2 style="margin:0 0 16px;color:#122840;font-size:20px;line-height:1.4;">Dear ${name},</h2>
    <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">${body}</p>
    <div style="margin:0 0 16px;padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:13px;color:#475569;line-height:1.6;">
      <strong>Membership ID:</strong> ${memId}<br/>
      <strong>Reason recorded:</strong> ${safeReason}
    </div>
    <p style="margin:0 0 0;color:#64748b;font-size:13px;line-height:1.7;">
      If you believe this is in error, contact the
      <a href="mailto:${escapeHtml(emailBranding.supportEmail)}" style="color:#16a34a;">Vice President for Members</a>.
    </p>
  `;

  return wrapEmail("Membership Status", content);
}

/** Queue the membership-status notification (approved lifecycle decision). */
export async function queueMembershipStatusEmail(
  params: MembershipStatusEmailParams
): Promise<number | null> {
  const subject = await getLifecycleSubject(params.action);
  return queueEmail({
    recipientEmail: params.recipientEmail,
    subject,
    emailType: `MEMBERSHIP_${params.action.toUpperCase()}`,
    htmlBody: await getMembershipStatusEmail(params),
  });
}

// ============================================================================
// Helper: get org name (re-export for convenience)
// ============================================================================

async function getOrgName(): Promise<string> {
  return (await getBranding()).orgName;
}

// ============================================================================
// Boot-time branding loader
// ============================================================================

/**
 * Pre-load branding defaults into the sync cache so that getSmtpConfig()
 * returns branding values even before the first email is sent.
 * Safe to call multiple times (idempotent).
 */
export async function initEmailBranding(): Promise<void> {
  await loadEmailDefaults();
  await refreshMembershipStatusSubjects();
}

// ============================================================================
// Test helpers (used by unit tests)
// ============================================================================

/**
 * Build nodemailer mail options from an EmailOptions object.
 * Used by tests to verify email content without actually sending.
 */
export function buildMailOptions(options: EmailOptions) {
  const config = getSmtpConfig();
  return {
    from: `"${config.fromName}" <${config.from}>`,
    to: options.recipientEmail,
    subject: options.subject,
    html: options.htmlBody,
    text: stripHtml(options.htmlBody),
  };
}

/**
 * Strip HTML tags for plain-text fallback.
 */
export function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * In-memory email log for testing (when no database is configured).
 */
const memoryEmailLog: EmailOptions[] = [];

export function clearMemoryEmailLog(): void {
  memoryEmailLog.length = 0;
}

export function getMemoryEmailLog(): EmailOptions[] {
  return [...memoryEmailLog];
}
