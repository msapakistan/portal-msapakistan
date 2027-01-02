/** What people agree to when they apply or open their account: one list for the form, the records and the printed copy. */
import { z } from "zod";

/** Change this date whenever the wording of the policy or of a consent changes. Members are then asked again. */
export const PRIVACY_VERSION = "2027-01-02";
export const PRIVACY_PATH = "/privacy-policy";

export type ConsentKey = "privacy" | "documents" | "sharing" | "messages" | "newsletter" | "media";
export type Consent = { key: ConsentKey; title: string; text: string; required: boolean };

export const CONSENTS: Consent[] = [
  { key: "privacy", required: true, title: "Privacy Policy", text: "I have read the MSA-Pakistan Privacy Policy, and I agree that my information is collected, kept and used as it describes." },
  { key: "documents", required: true, title: "Identity documents and photo", text: "I agree that MSA-Pakistan uses my CNIC number, CNIC copy, photo and fee receipt to confirm who I am, check my payment, and prepare my membership card and letter." },
  { key: "sharing", required: true, title: "Sharing inside MSA-Pakistan", text: "I agree that the national officials who handle membership see my application and that the officials of my Local Council see my membership details. Once I am a member, other members can find my name, photo, institute, council and email in the member directory, unless I hide them in my settings." },
  { key: "messages", required: true, title: "Messages about my membership", text: "I agree that MSA-Pakistan contacts me by email, phone or WhatsApp about my application and my membership." },
  { key: "newsletter", required: false, title: "Newsletter", text: "Send me the MSA-Pakistan newsletter with news, activities and opportunities by email. I can stop it at any time." },
  { key: "media", required: false, title: "Photos and videos", text: "MSA-Pakistan may use photos and videos of me from its activities in its reports, website and social media. I can withdraw this at any time." },
];
export const REQUIRED_CONSENTS = CONSENTS.filter((c) => c.required);
export const OPTIONAL_CONSENTS = CONSENTS.filter((c) => !c.required);

export type ConsentAnswers = Record<ConsentKey, boolean>;
export const noConsents = (): ConsentAnswers => ({ privacy: false, documents: false, sharing: false, messages: false, newsletter: false, media: false });

const must = (title: string) => z.literal(true, { error: `Please agree to "${title}" to continue.` });
const title = (key: ConsentKey) => CONSENTS.find((c) => c.key === key)!.title;
/** The required ones must be given; the others are only recorded. */
export const consentInput = z.object({
  privacy: must(title("privacy")), documents: must(title("documents")), sharing: must(title("sharing")), messages: must(title("messages")),
  newsletter: z.boolean().default(false), media: z.boolean().default(false),
});

export type Guardian = { name: string; contact: string };
export const ADULT = 18;
export const GUARDIAN_TEXT = "I am under 18. My parent or guardian, named here, has read this application and the Privacy Policy and agrees to both.";
/** Full years between a date of birth (YYYY-MM-DD) and a day. Null when the date can't be read. */
export function ageOn(birth: string, on: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth.trim());
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const before = on.getMonth() + 1 < mo || (on.getMonth() + 1 === mo && on.getDate() < d);
  return on.getFullYear() - y - (before ? 1 : 0);
}

/** The number on the applicant's copy; officials find the application by it. */
export const applicationNumber = (id: number, submittedAt: Date | string): string => `APP-${new Date(submittedAt).getFullYear()}-${String(id).padStart(5, "0")}`;
