/** A member's CVs: what one holds, the ready-made starting points, and the advice shown beside it. */
import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
/** 2026, or 2026-03. */
const when = z.string().regex(/^((19|20)\d{2}(-(0[1-9]|1[0-2]))?)?$/, "Write dates as a year, or a month and year");
const link = z.string().trim().max(500).regex(/^(https?:\/\/\S+)?$/i, "A link starts with https://");

export const CV_SECTIONS = {
  education: { label: "Education", title: "Degree or qualification", org: "Institution", details: "Marks, distinctions, electives chosen" },
  clinical: { label: "Clinical experience and electives", title: "Role, such as Clinical elective", org: "Hospital and department", details: "What you saw and did, one point per line" },
  work: { label: "Work experience", title: "Job title", org: "Employer", details: "What you did and what came of it, one point per line" },
  positions: { label: "Leadership and positions", title: "Position", org: "Organization", details: "What you led and what came of it, one point per line" },
  research: { label: "Research experience", title: "Role or project", org: "Department and supervisor", details: "Your part: design, data, analysis, writing" },
  publications: { label: "Publications", title: "Full reference, authors first", org: "Journal", details: "Status if not yet published, such as In review" },
  presentations: { label: "Posters and presentations", title: "Title", org: "Conference and place", details: "Oral or poster, prize" },
  volunteering: { label: "Volunteering and community work", title: "Role or activity", org: "Organization", details: "People reached, what you did" },
  awards: { label: "Honours and awards", title: "Award", org: "Given by", details: "What it was for" },
  certifications: { label: "Certificates and courses", title: "Certificate", org: "Issued by", details: "Number or score, if it has one" },
  memberships: { label: "Professional memberships", title: "Kind of membership", org: "Organization", details: "" },
  skills: { label: "Skills", title: "Group, such as Clinical or Software", org: "", details: "Skills, separated by commas" },
  languages: { label: "Languages", title: "Language", org: "Level", details: "" },
  interests: { label: "Interests", title: "Interest", org: "", details: "" },
  references: { label: "References", title: "Name and title", org: "Post and institution", details: "Email and phone, with their permission" },
} as const;
export type CvSectionId = keyof typeof CV_SECTIONS;
export const CV_SECTION_IDS = Object.keys(CV_SECTIONS) as [CvSectionId, ...CvSectionId[]];
/** Sections whose entries have no dates. */
export const UNDATED: CvSectionId[] = ["skills", "languages", "interests", "references"];
export const LANGUAGE_LEVELS = ["Native", "C2 Proficient", "C1 Advanced", "B2 Upper intermediate", "B1 Intermediate", "A2 Elementary", "A1 Beginner"] as const;

export const cvEntrySchema = z.object({
  id: z.string().min(1).max(40),
  title: text(600),
  org: text(300),
  place: text(120),
  from: when,
  to: when,
  current: z.boolean(),
  details: text(3000),
  link,
  /** The line of the member's MSA-Pakistan record it is. The server fills such a line from the record each time. */
  record: z.string().max(300).nullable(),
});
export type CvEntry = z.infer<typeof cvEntrySchema>;
export const CV_TEMPLATES = {
  classic: { label: "Classic", about: "One column in a serif face. Safest for residency and application software." },
  modern: { label: "Modern", about: "Clean sans serif with a colour accent." },
  academic: { label: "Academic", about: "Dates in the margin, for research posts and scholarships." },
  european: { label: "European", about: "Headings at the side, in the style of Europass." },
  detailed: { label: "Detailed", about: "Photo and contacts in a tinted head, dates beside a timeline, several roles under one organization." },
} as const;
export type CvTemplate = keyof typeof CV_TEMPLATES;

/** What MSA-Pakistan gave or appointed comes from the member's record, never typed in. */
const FROM_RECORD_ONLY: CvSectionId[] = ["positions", "certifications", "awards", "memberships"];
const MSAP = /\bmsa[\s-]*(pakistan|pak\b)|\bmsap\b|medical students.{0,2} association of pakistan/i;
export const typedMsap = (section: CvSectionId, e: Pick<CvEntry, "title" | "org" | "record">): boolean => !e.record && FROM_RECORD_ONLY.includes(section) && MSAP.test(`${e.title} ${e.org}`);

export const cvSchema = z.object({
  name: text(80).min(1, "Give this CV a name"),
  template: z.enum(Object.keys(CV_TEMPLATES) as [CvTemplate, ...CvTemplate[]]),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i),
  paper: z.enum(["A4", "LETTER"]),
  photo: z.boolean(),
  person: z.object({ name: text(120), headline: text(160), email: text(200), phone: text(40), place: text(120), links: z.array(z.object({ label: text(60), url: link })).max(6) }),
  summary: text(1500),
  sections: z.array(z.object({ id: z.enum(CV_SECTION_IDS), hidden: z.boolean(), entries: z.array(cvEntrySchema).max(80) })).max(CV_SECTION_IDS.length)
    .refine((s) => new Set(s.map((x) => x.id)).size === s.length, "A section appears twice")
    .refine((s) => !s.some((x) => x.entries.some((e) => typedMsap(x.id, e))), "MSA-Pakistan positions, certificates and awards come from your record. Remove the typed line and add it from your record. If it is missing there, ask the National Office."),
});
export type Cv = z.infer<typeof cvSchema>;
export const MAX_CVS = 10;
export const ACCENTS = ["#138A73", "#1B355E", "#7A1F2B", "#4B3F8F", "#0E6BA8", "#333333"];

const order = (...first: CvSectionId[]) => [...first, ...CV_SECTION_IDS.filter((s) => !first.includes(s))];
export const CV_PRESETS = {
  general: { label: "General", about: "For jobs, electives and most applications.", template: "modern", paper: "A4", order: order() },
  residency: { label: "Residency (USA and Canada)", about: "Letter paper, no photo, clinical work first.", template: "classic", paper: "LETTER", order: order("education", "clinical", "research", "publications", "presentations") },
  research: { label: "Research and scholarships", about: "Research and publications come straight after education.", template: "academic", paper: "A4", order: order("education", "research", "publications", "presentations", "awards") },
  europe: { label: "Europe", about: "Europass style, with language levels near the top.", template: "european", paper: "A4", order: order("education", "clinical", "languages") },
  leadership: { label: "Leadership and NGOs", about: "Positions and community work first.", template: "modern", paper: "A4", order: order("positions", "volunteering", "education") },
} as const satisfies Record<string, { label: string; about: string; template: CvTemplate; paper: Cv["paper"]; order: CvSectionId[] }>;
export type CvPreset = keyof typeof CV_PRESETS;

export const emptyEntry = (id: string): CvEntry => ({ id, title: "", org: "", place: "", from: "", to: "", current: false, details: "", link: "", record: null });
export function applyPreset(cv: Cv, preset: CvPreset): Cv {
  const p = CV_PRESETS[preset];
  const of = new Map(cv.sections.map((s) => [s.id, s]));
  return { ...cv, template: p.template, paper: p.paper, photo: preset === "europe" && cv.photo, sections: p.order.map((id) => of.get(id) ?? { id, hidden: false, entries: [] }) };
}

/** A CV saved before a section existed gets it, empty, in its usual place. */
export function withAllSections<T extends Cv>(cv: T): T {
  const sections = [...cv.sections];
  CV_SECTION_IDS.forEach((id, i) => {
    if (sections.some((s) => s.id === id)) return;
    const before = sections.findIndex((s) => s.id === CV_SECTION_IDS[i - 1]);
    sections.splice(before + 1, 0, { id, hidden: false, entries: [] });
  });
  return { ...cv, sections };
}

/** "Mar 2024", or the year alone. */
export function showWhen(d: string): string {
  if (!d) return "";
  return d.length === 4 ? d : new Date(`${d}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}
export const showPeriod = (e: Pick<CvEntry, "from" | "to" | "current">): string => {
  const to = e.current ? "Present" : showWhen(e.to), from = showWhen(e.from);
  return from && to && from !== to ? `${from} \u2013 ${to}` : from || to;
};
/** Newest first; what is still going on leads. */
export const byDate = (a: CvEntry, b: CvEntry): number => (b.current ? "9999" : b.to || b.from).localeCompare(a.current ? "9999" : a.to || a.from) || b.from.localeCompare(a.from);

export type CvTip = { done: boolean; text: string; weight: number };
/** What a good medical student's CV has, in the order it matters. */
export function cvTips(cv: Cv): CvTip[] {
  const entries = (id: CvSectionId) => { const s = cv.sections.find((x) => x.id === id); return s && !s.hidden ? s.entries.filter((e) => e.title) : []; };
  const dated = cv.sections.filter((s) => !s.hidden && !UNDATED.includes(s.id)).flatMap((s) => s.entries).filter((e) => e.title);
  const told = [...entries("clinical"), ...entries("work"), ...entries("positions"), ...entries("research")].filter((e) => !e.record);
  const words = cv.summary.split(/\s+/).filter(Boolean).length;
  return [
    { weight: 15, done: Boolean(cv.person.name && cv.person.email.includes("@") && cv.person.phone), text: "Add your name, a professional email address and a phone number with its country code." },
    { weight: 15, done: entries("education").length > 0, text: "Add your medical degree, with the expected graduation date." },
    { weight: 10, done: words >= 25 && words <= 90, text: "Write a summary of two to four sentences: who you are, what you have done, what you are applying for." },
    { weight: 15, done: entries("clinical").length > 0, text: "Add clinical rotations, electives or observerships." },
    { weight: 10, done: dated.length > 0 && dated.every((e) => e.from || e.to || e.current), text: "Give every entry a date, so nobody has to ask about a gap." },
    { weight: 10, done: told.length > 0 && told.filter((e) => e.details.trim().length > 30).length * 2 >= told.length, text: "Say what you did in each role, one short point per line, starting with a verb: led, organized, analysed." },
    { weight: 10, done: told.concat(entries("volunteering")).some((e) => /\d/.test(e.details)), text: "Use numbers where you can: people trained, patients screened, size of the team." },
    { weight: 5, done: entries("research").length + entries("publications").length + entries("presentations").length > 0, text: "Add research, a publication or a poster, even one in progress." },
    { weight: 5, done: entries("languages").length > 0 && entries("languages").every((e) => e.org), text: "List your languages with their level." },
    { weight: 5, done: entries("skills").some((e) => e.details), text: "Add skills: clinical procedures, software, statistics." },
  ];
}
export const cvScore = (cv: Cv): number => cvTips(cv).reduce((n, t) => n + (t.done ? t.weight : 0), 0);
