/** Members' CVs, kept apart from their record: the member writes them, and may fill them from the record. */
import { applyPreset, CV_SECTION_IDS, cvSchema, emptyEntry, typedMsap, withAllSections, type Cv, type CvEntry, type CvPreset, type CvSectionId } from "@shared/cv";
import { termYears } from "@shared/memberRecord";
import * as accounts from "./memberAccountService";
import { memberRecord } from "./memberRecordService";
import { registerSnapshotStore } from "./snapshotStore";

export type SavedCv = Cv & { id: number; updatedAt: string };
type Member = Parameters<typeof memberRecord>[0];
const initial = () => ({ nextId: 1, cvs: {} as Record<string, SavedCv[]> });
let state = initial();
const save = registerSnapshotStore("member-cvs", () => state, (saved: Partial<typeof state>) => { state = { ...initial(), ...saved }; });

export function resetCvsForTests(): void {
  state = initial();
}
export const cvsOf = (userId: number): SavedCv[] => state.cvs[userId] ?? [];

/** The profile photo, when it is kept in the portal itself. */
export const photoOf = (user: Member) => { const m = /^data:image\/(?:png|jpeg);base64,(.+)$/.exec(user.profilePhotoUrl ?? ""); return m ? Buffer.from(m[1], "base64") : null; };

const month = (d: string | null | undefined) => (/^(19|20)\d{2}-\d{2}/.test(d ?? "") ? d!.slice(0, 7) : /^(19|20)\d{2}$/.test(d ?? "") ? d! : "");
const cut = (s: string | null | undefined, max: number) => (s ?? "").trim().slice(0, max);
/** 2025-26 as its years. */
const years = (term: string) => termYears(term) ?? { from: month(term), to: "" };

/** Lines for a CV taken from the member's MSA-Pakistan record. */
export async function recordLines(user: Member, portal: string): Promise<Array<{ section: CvSectionId; entry: CvEntry }>> {
  const r = await memberRecord(user, () => false);
  const lines: Array<{ section: CvSectionId; entry: CvEntry }> = [];
  // A position that is corrected keeps its key, so the CV follows the correction.
  const add = (section: CvSectionId, part: Partial<CvEntry> & { title: string }, source = "") => {
    const key = cut(source || [section, part.title, part.org, part.from].join("|"), 300);
    if (!lines.some((l) => l.entry.record === key)) lines.push({ section, entry: { ...emptyEntry(`r${lines.length + 1}`), ...part, title: cut(part.title, 600), org: cut(part.org, 300), record: key } });
  };
  const url = (u: string | null) => (u ? (u.startsWith("/") ? `${portal}${u}` : u) : "");
  if (user.membershipStatus === "Active") add("memberships", { title: "Member", org: "MSA-Pakistan (Medical Students' Association of Pakistan)", from: month(accounts.joinedAt(user).toISOString()), current: true, details: user.membershipId ? `Membership ID ${user.membershipId}` : "" });
  r.positions.forEach((p) => add("positions", { title: p.title, org: /^(National|MSA-Pakistan.*|)$/.test(p.body) ? (p.body.startsWith("MSA") ? p.body : "MSA-Pakistan") : `MSA-Pakistan, ${p.body}`, ...years(p.term) }, p.id ? `${p.source}|${p.id}` : ""));
  r.certificates.filter((c) => c.on || c.issuer.includes("MSA-Pakistan")).forEach((c) => add("certifications", { title: c.title, org: c.issuer, from: month(c.on), details: cut(c.details, 300), link: /^(https?:|\/)/.test(c.url ?? "") ? url(c.url).slice(0, 500) : "" }));
  r.achievements.forEach((a) => add("awards", { title: a.title, org: a.issuer, from: month(a.on), details: cut(a.details, 1000) }));
  r.activities.forEach((a) => add("volunteering", { title: a.title, org: "MSA-Pakistan", from: month(a.on), details: { coordinator: "Activity coordinator", committee: "Organizing committee", organizer: "Organizing committee" }[a.role] ?? "" }));
  return lines;
}

const OLD_SECTION = { Education: "education", Position: "positions", Skill: "skills", Activity: "volunteering", Achievement: "awards" } as const;

/** A first CV from the profile, the old CV page and the record. */
export async function startingCv(user: Member, portal: string): Promise<Cv> {
  const entries = Object.fromEntries(CV_SECTION_IDS.map((id) => [id, [] as CvEntry[]])) as Record<CvSectionId, CvEntry[]>;
  const college = user.institution ?? "";
  if (college || user.discipline) entries.education.push({ ...emptyEntry("e1"), title: user.discipline || "MBBS", org: college, to: user.graduationYear ? String(user.graduationYear) : "", details: user.yearOfStudy ? cut(`Current year: ${user.yearOfStudy}`, 200) : "" });
  accounts.getCVEntries(user.id).forEach((o) => {
    const section = OLD_SECTION[o.type as keyof typeof OLD_SECTION] ?? "positions";
    const entry = {
    ...emptyEntry(`o${o.id}`), title: cut(o.title, 600), org: cut(o.organization, 300), details: cut(o.description, 3000), current: Boolean(o.isCurrent),
    from: month(o.startDate && new Date(o.startDate).toISOString()), to: o.isCurrent ? "" : month(o.endDate && new Date(o.endDate).toISOString()),
    };
    if (!typedMsap(section, entry)) entries[section].push(entry);
  });
  (await recordLines(user, portal)).forEach((l) => { if (entries[l.section].length < 80) entries[l.section].push(l.entry); });
  return cvSchema.parse({
    name: "My CV", template: "modern", accent: "#138A73", paper: "A4", photo: false, summary: cut(user.bio, 1500),
    person: { name: cut(user.name, 120), headline: "", email: cut(user.email, 200), phone: cut(user.phone, 40), place: "", links: [] },
    sections: CV_SECTION_IDS.map((id) => ({ id, hidden: false, entries: entries[id] })),
  });
}

/** Record lines as the record has them now; one that left the record leaves the CV. */
export function withRecord<T extends Cv>(cv: T, lines: Awaited<ReturnType<typeof recordLines>>): T {
  const known = new Map(lines.map((l) => [`${l.section}|${l.entry.record}`, l.entry]));
  return { ...cv, sections: withAllSections(cv).sections.map((s) => ({ ...s, entries: s.entries.flatMap((e) => {
    if (!e.record) return [e];
    const now = known.get(`${s.id}|${e.record}`);
    return now ? [{ ...now, id: e.id }] : [];
  }) })) };
}

export function addCv(userId: number, cv: Cv, preset: CvPreset | null): SavedCv {
  const row: SavedCv = { ...(preset ? applyPreset(cv, preset) : cv), id: state.nextId++, updatedAt: new Date().toISOString() };
  state.cvs = { ...state.cvs, [userId]: [...cvsOf(userId), row] };
  save();
  return row;
}
export function saveCv(userId: number, id: number, cv: Cv): SavedCv | null {
  if (!cvsOf(userId).some((c) => c.id === id)) return null;
  const row: SavedCv = { ...cv, id, updatedAt: new Date().toISOString() };
  state.cvs = { ...state.cvs, [userId]: cvsOf(userId).map((c) => (c.id === id ? row : c)) };
  save();
  return row;
}
export function removeCv(userId: number, id: number): boolean {
  const rest = cvsOf(userId).filter((c) => c.id !== id);
  if (rest.length === cvsOf(userId).length) return false;
  state.cvs = { ...state.cvs, [userId]: rest };
  save();
  return true;
}
