/**
 * Bulk import for the modules that keep their records in the database, plus
 * the local council list. Members have their own import (memberImport.ts).
 *
 * plan() only reads: it runs for the preview and again when the import is
 * confirmed. An import is saved whole or not at all.
 */
import { eq } from "drizzle-orm";
import { MySqlTable } from "drizzle-orm/mysql-core";
import { councilName, type LocalCouncilEntry } from "@shared/localCouncils";
import { activities, activityReports, chapters, events, projects } from "../../drizzle/schema.modules";
import { importJobs, trainingCourses } from "../../drizzle/schema.platform";
import { getDb } from "../db";
import { parseDate, parseTable } from "./memberImport";
import { ACTIVITY_LEVELS, ACTIVITY_MODES, ACTIVITY_STATUSES as ACTIVITY_STATUS, COMMITTEE_IDS as COMMITTEES } from "@shared/activities";
import { NATIONAL_GROUPS, type NationalGroup, type NationalOfficialInput } from "@shared/nationalOfficials";
import { COUNCIL_DOCUMENTS, COUNCIL_EVENTS, COUNCIL_STATUS, webLink, type CouncilDocumentType, type CouncilEvent, type CouncilStatus } from "@shared/councilProfile";
import { RECORD_KINDS, type RecordInput, type RecordKind } from "@shared/memberRecord";
import { findUserByIdentity } from "./memberAccountService";
import { addEntries, hasEntry } from "./memberRecordService";
import { addCouncilDocument, councilFor, councilProfile, hasDocumentLink, listCouncils, saveCouncilRecords, saveCouncils, withRecord, type CouncilRecord } from "./localCouncilService";
import { addNationalOfficials, fillsCouncil, hasNationalOfficial, officialKey } from "./nationalOfficialService";

/** "day or month" also takes May 2023, and then sets monthOnly on the row. */
type FieldType = "text" | "link" | "long" | "date" | "day or month" | "number" | "list" | readonly string[];
type Field = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Other headings that mean the same, without spaces or punctuation. */
  also?: string[];
  example: string;
};
type Value = string | number | Date | string[] | null;
type Values = Record<string, Value>;
type Existing = { find: (v: Values) => string | undefined };

export type BulkRow = { row: number; outcome: "create" | "update" | "exists" | "problem"; title: string; notes: string[] };
export type BulkPlan = { error: string | null; columns: { heading: string; field: string | null }[]; rows: BulkRow[] };

const MODE = ACTIVITY_MODES;

const title = (label: string, example: string, also: string[] = []): Field =>
  ({ key: "title", label, type: "text", required: true, example, also: ["title", "name", ...also] });
const description: Field = { key: "description", label: "Description", type: "long", example: "Free checks and referrals", also: ["details", "summary", "objectives"] };
const start = (required = false): Field => ({ key: "startDate", label: "Start date", type: "date", required, example: "14/03/2026", also: ["date", "activitydate", "eventdate", "startingdate"] });
const end: Field = { key: "endDate", label: "End date", type: "date", example: "15/03/2026", also: ["endingdate"] };
const venue: Field = { key: "venue", label: "Venue", type: "text", example: "Main hall", also: ["location"] };
const city: Field = { key: "city", label: "City", type: "text", example: "Lahore" };
const mode: Field = { key: "mode", label: "Mode", type: MODE, example: "In person" };
const council: Field = { key: "localCouncil", label: "Local council", type: "text", example: "MSA-Pakistan KEMU LC", also: ["lc", "council", "lcname", "institute", "institution"] };
const activityFields: Field[] = [
  { ...council, label: "Local councils", type: "long", example: "MSA-Pakistan KEMU LC; MSA-Pakistan RMU LC", also: [...council.also!, "localcouncil", "lcs", "councils"] },
  { key: "activityLevel", label: "Level", type: ACTIVITY_LEVELS, example: "Local", also: ["activitylevel"] },
  { key: "standingCommittee", label: "Standing committee", type: COMMITTEES, example: "SCOPH", also: ["committee", "sc"] },
  { ...start(), type: "day or month" }, end, venue, city, mode,
  { key: "sdgs", label: "SDGs", type: "list", example: "3, 5", also: ["sdg", "sdgnumbers"] },
  { key: "maxParticipants", label: "Participants", type: "number", example: "120", also: ["maxparticipants", "expectedparticipants", "numberofparticipants"] },
  { key: "budget", label: "Budget (PKR)", type: "number", example: "25000", also: ["budget", "estimatedbudget"] },
];

const name = (c: LocalCouncilEntry | null, text: Value) => (c ? councilName(c) : (text as string | null));
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]/g, "");
const day = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : "");

/** A record counts as already there when its title and start date match. */
async function byTitleAndDate(table: any): Promise<Existing> {
  const db = getDb();
  const rows: any[] = db ? await db.select({ title: table.title, startDate: table.startDate }).from(table) : [];
  const seen = new Set(rows.map((r) => `${norm(r.title)}|${day(r.startDate)}`));
  return { find: (v) => (seen.has(`${norm(v.title)}|${day(v.startDate)}`) ? "Already in the portal; not changed" : undefined) };
}
async function byColumn(table: any, column: string, key: string): Promise<Existing> {
  const db = getDb();
  const rows: any[] = db ? await db.select({ value: table[column] }).from(table) : [];
  const seen = new Set(rows.map((r) => norm(r.value)));
  return { find: (v) => (seen.has(norm(v[key])) ? "Already in the portal; not changed" : undefined) };
}

/** Councils are separated by semicolons, because some colleges have a comma in their name. */
function readCouncils(value: Value): string[] {
  const text = String(value ?? "").trim();
  if (!text) return [];
  const parts = (councilFor(text) && !text.includes(";") ? [text] : text.split(/[;|]/)).map((s) => s.trim().slice(0, 255)).filter(Boolean);
  return Array.from(new Set(parts.map((s) => name(councilFor(s), s)!)));
}
const sdgNumbers = (value: Value) => ((value as string[] | null) ?? []).map((s) => Number(s.replace(/^SDG\s*/i, "")));

/** Checks shared by activities and NEFs. */
const checkActivity = (v: Values): { problem?: string; note?: string } => {
  if (sdgNumbers(v.sdgs).some((n) => !Number.isInteger(n) || n < 1 || n > 17)) return { problem: "SDGs are numbers from 1 to 17, like 3, 5" };
  const unknown = readCouncils(v.localCouncil).filter((c) => !councilFor(c));
  return { note: unknown.length ? `Not in the Local Councils list, kept as written: ${unknown.join(", ")}` : undefined };
};

const activityRow = (v: Values, userId: number) => ({
  title: v.title, description: v.description, activityLevel: v.activityLevel ?? "local", standingCommittee: v.standingCommittee,
  startDate: v.startDate, endDate: v.endDate ?? v.startDate, venue: v.venue, city: v.city, mode: v.mode ?? "in_person",
  maxParticipants: v.maxParticipants, budget: v.budget, organizedBy: userId, createdBy: userId,
  metadata: { imported: true, localCouncils: readCouncils(v.localCouncil), sdgs: sdgNumbers(v.sdgs), monthOnly: v.monthOnly === 1 },
});

/** At most the first ten names: older forms allowed more coordinators than the bylaws do now. */
const importedNef = (v: Values) => ({
  objectives: String(v.objectives ?? ""), budgetUse: "", vpf: null, president: null, decidedBy: null, reference: String(v.reference ?? ""),
  coordinators: String(v.coordinators ?? "").split(/[;\n]/).map((n) => n.trim()).filter(Boolean).slice(0, 10).map((n) => ({ name: n.slice(0, 255), contact: "" })),
});
const nefColumns = (v: Values, userId: number) => {
  const decided = ["approved", "preparation", "registration_open", "registration_closed", "in_progress", "reporting", "evaluation", "completed"].includes(v.status as string);
  return { nefSubmittedAt: v.nefSubmittedAt ?? new Date(), nefSubmittedBy: userId, nefDecision: decided ? "accepted" : v.status === "rejected" ? "rejected" : null };
};

type Kind = {
  label: string;
  hint: string;
  fields: Field[];
  /** Two rows with the same key are the same record. */
  key: (v: Values) => string;
  existing: () => Promise<Existing>;
  /** Last checks on a row, and anything worth telling the person. */
  check?: (v: Values) => Promise<((v: Values) => { problem?: string; exists?: string; note?: string; update?: boolean })> | ((v: Values) => { problem?: string; exists?: string; note?: string; update?: boolean });
  table?: MySqlTable;
  toRow?: (v: Values, userId: number) => Record<string, unknown>;
  /** What an "update" row changes in the record it was matched to (v.id). */
  toUpdate?: (v: Values, userId: number) => Record<string, unknown>;
  /** For lists that are not kept in a table. */
  save?: (rows: Values[]) => void;
  /** What a row is called in the preview. */
  rowTitle?: (v: Values) => string;
};

const COUNCIL_RECORDS = { status: "Status", location: "Location", firstMember: "First member", official: "Official" } as const;

const documentType = (event: CouncilEvent): CouncilDocumentType => (event in COUNCIL_DOCUMENTS ? (event as CouncilDocumentType) : "other");

/** 12/05/2023 and 2023-05-12 give a day; 2023-05 and May 2023 give a month. */
function readPartialDate(value: Value): string | null | undefined {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const month = /^(\d{4})-(\d{1,2})$/.exec(text);
  const named = /^([a-z]{3})[a-z]*\.? (\d{4})$/i.exec(text);
  const m = month ? Number(month[2]) : named ? "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(named[1].toLowerCase()) / 3 + 1 : 0;
  if (month || named) return Number.isInteger(m) && m >= 1 && m <= 12 ? `${month ? month[1] : named![2]}-${String(m).padStart(2, "0")}` : undefined;
  return parseDate(text)?.toISOString().slice(0, 10);
}

/** The record a row describes, or what is wrong with it. */
function readCouncilRecord(v: Values): CouncilRecord | string {
  const details = String(v.details ?? "").trim();
  const name = String(v.name ?? "").trim();
  const on = readPartialDate(v.on);
  if (on === undefined) return "Write the date like 12/05/2023, or May 2023 for a month";
  switch (v.record) {
    case COUNCIL_RECORDS.status: {
      const wanted = norm(details).replace(/(local)?council$|lc$/, "");
      const status = (Object.keys(COUNCIL_STATUS) as CouncilStatus[]).find((s) => norm(COUNCIL_STATUS[s]).replace(/lc$/, "") === wanted);
      return status ? { kind: "status", status } : `Under Details, use ${Object.values(COUNCIL_STATUS).join(", ")}`;
    }
    case COUNCIL_RECORDS.location: {
      const [city, ...province] = details.split(",");
      return city ? { kind: "location", city: city.trim().slice(0, 100), province: province.join(",").trim().slice(0, 100) } : "Write the city and province under Details";
    }
    case COUNCIL_RECORDS.firstMember:
      return on ? { kind: "firstMember", on, name } : "The first member needs a date";
    case COUNCIL_RECORDS.official: {
      const term = String(v.term ?? "").trim();
      if (!term || !name || !details) return "An official needs a term, a name and a position under Details";
      return term.length > 20 || details.length > 150 ? "The term or position is too long" : { kind: "official", term, name, position: details };
    }
  }
  const event = (Object.keys(COUNCIL_EVENTS) as CouncilEvent[]).find((e) => COUNCIL_EVENTS[e] === v.record)!;
  return on || details ? { kind: "event", event, on, note: details } : "Add a date or details";
}

const nationalOfficial = (v: Values): NationalOfficialInput => ({
  term: String(v.term).trim().replace("/", "-"),
  group: (v.group as NationalGroup | null) ?? "Other",
  name: String(v.name).trim(),
  position: String(v.position).trim(),
  council: name(councilFor(v.localCouncil as string), v.localCouncil) ?? "",
  note: String(v.note ?? "").slice(0, 500),
});

const recordEntry = (v: Values): RecordInput & { userId: number } => ({
  userId: v.userId as number,
  kind: (Object.keys(RECORD_KINDS) as RecordKind[]).find((k) => RECORD_KINDS[k] === v.kind)!,
  title: String(v.title).trim(), issuer: String(v.issuer ?? "").trim(), on: readPartialDate(v.on) ?? null, details: String(v.details ?? "").slice(0, 1000), link: v.link as string | null,
});

const titleKey = (v: Values) => `${norm(v.title)}|${day(v.startDate)}`;

export const KINDS = {
  councils: {
    label: "Local councils",
    hint: "Codes are used in membership IDs. A council already in the list is updated.",
    fields: [
      { key: "institute", label: "Institute", type: "text", required: true, example: "Example Medical College", also: ["institution", "college", "university"] },
      { key: "short", label: "LC name", type: "text", required: true, example: "MSA-Pakistan EMC LC", also: ["lcname", "localcouncil", "name", "shortname"] },
      { key: "code", label: "LC code", type: "text", required: true, example: "E1", also: ["lccode", "code"] },
      { key: "issued", label: "Last number used", type: "number", example: "46", also: ["systemcounter", "counter"] },
      { key: "aliases", label: "Aliases", type: "list", example: "EMC, Example Medical", also: ["othernames"] },
    ],
    key: (v) => norm(v.institute),
    existing: async () => ({ find: () => undefined }),
    save: (rows) => saveCouncils(rows as unknown as Parameters<typeof saveCouncils>[0]),
    check: () => {
      const councils = listCouncils();
      const codes = new Map(councils.map((c) => [c.code, c.institute]));
      return (v) => {
        const code = String(v.code).toUpperCase();
        if (!/^[A-Z]{1,3}\d{1,3}$/.test(code)) return { problem: `"${v.code}" is not a code like F2` };
        v.code = code;
        v.short = String(v.short).replace(/^MSA[\s-]*Pakistan\s+|\s+LC$/gi, "").trim();
        const other = codes.get(code);
        codes.set(code, v.institute as string);
        const update = councils.some((c) => norm(c.institute) === norm(v.institute) || norm(c.short) === norm(v.short));
        return { update, note: other && norm(other) !== norm(v.institute) ? `Code ${code} is also used by ${other}` : undefined };
      };
    },
  },
  councilHistory: {
    label: "Local council history",
    hint: "One row per fact: a council's status, a key date or one official of a term. For Status and Location, write the value under Details. For an official, Details is the position. Put a link to the NOC or letter under Link, and it is also listed under the council's documents.",
    fields: [
      { ...council, required: true },
      { key: "record", label: "Record", type: [...Object.values(COUNCIL_RECORDS), ...Object.values(COUNCIL_EVENTS)], required: true, example: "Official" },
      { key: "on", label: "Date", type: "text", example: "12/05/2023", also: ["on"] },
      { key: "term", label: "Term", type: "text", example: "2025-26" },
      { key: "name", label: "Name", type: "text", example: "Ayesha Khan", also: ["fullname", "official"] },
      { key: "details", label: "Details", type: "text", example: "President", also: ["position", "note", "notes", "value"] },
      { key: "link", label: "Link", type: "link", example: "", also: ["url", "document", "documentlink", "file"] },
      { key: "version", label: "Version", type: "number", example: "", also: ["ver"] },
      { key: "reference", label: "Letter number", type: "text", example: "", also: ["reference", "letterno", "ref"] },
    ],
    key: (v) => Object.values(v).map(norm).join("|"),
    rowTitle: (v) => [v.localCouncil, v.record, v.name].filter(Boolean).join(", "),
    existing: async () => ({ find: () => undefined }),
    check: () => {
      const profiles = new Map<string, ReturnType<typeof councilProfile>>();
      return (v) => {
        const found = councilFor(v.localCouncil as string);
        if (!found) return { problem: `"${v.localCouncil}" is not in the Local Councils list` };
        const record = readCouncilRecord(v);
        if (typeof record === "string") return { problem: record };
        const before = profiles.get(found.institute) ?? councilProfile(found.institute);
        const after = withRecord(before, record);
        const link = v.link as string | null;
        if (link && record.kind !== "event") return { problem: "A link belongs on a NOC, a letter or another event" };
        if (v.version === 0) return { problem: "Versions start at 1" };
        const paper = link !== null && record.kind === "event" && !hasDocumentLink(found.institute, documentType(record.event), link);
        if (after === before && !paper) return { exists: "Already in the portal; not changed" };
        profiles.set(found.institute, after);
        v.institute = found.institute;
        v.parsed = record as unknown as Value;
        v.paper = paper ? 1 : 0;
        return { update: record.kind !== "official" && record.kind !== "event" };
      };
    },
    save: (rows) => {
      saveCouncilRecords(rows.map((v) => ({ institute: v.institute as string, record: v.parsed as unknown as CouncilRecord })));
      for (const v of rows) {
        const record = v.parsed as unknown as CouncilRecord;
        if (!v.paper || record.kind !== "event") continue;
        const type = documentType(record.event);
        if (hasDocumentLink(v.institute as string, type, v.link as string)) continue;
        addCouncilDocument(v.institute as string, {
          type, title: record.note.slice(0, 200), reference: String(v.reference ?? "").slice(0, 100), on: record.on, version: v.version as number | null, link: v.link as string,
        }, null, "Bulk import");
      }
    },
  },
  nationalOfficials: {
    label: "National officials",
    hint: "One row per person and position in a term: Executive Board, Team of Officials and Supervising Council. This is a record of who served. It does not create accounts.",
    fields: [
      { key: "term", label: "Term", type: "text", required: true, example: "2025-26" },
      { key: "group", label: "Group", type: NATIONAL_GROUPS, example: "Executive Board", also: ["body", "team"] },
      { key: "name", label: "Name", type: "text", required: true, example: "Ayesha Khan", also: ["fullname", "official"] },
      { key: "position", label: "Position", type: "text", required: true, example: "Vice President of Members", also: ["post", "designation"] },
      { ...council, also: [...council.also!, "college"] },
      { key: "note", label: "Note", type: "long", example: "", also: ["notes", "details"] },
    ],
    key: (v) => officialKey(nationalOfficial(v)),
    rowTitle: (v) => [v.name, v.position, v.term].filter(Boolean).join(", "),
    existing: async () => ({ find: (v) => (hasNationalOfficial(nationalOfficial(v)) && !fillsCouncil(nationalOfficial(v)) ? "Already in the portal; not changed" : undefined) }),
    check: () => (v) => (String(v.term).length > 20 || String(v.position).length > 150 ? { problem: "The term or position is too long" } : { update: fillsCouncil(nationalOfficial(v)) }),
    save: (rows) => addNationalOfficials(rows.map(nationalOfficial)),
  },
  memberRecords: {
    label: "Member certificates and achievements",
    hint: "One row per certificate, achievement or position, found by membership ID. Members see it under My achievements.",
    fields: [
      { key: "membershipId", label: "Membership ID", type: "text", required: true, example: "MSAP-F2-0000/2026", also: ["id", "memberid", "msapid"] },
      { key: "kind", label: "Kind", type: Object.values(RECORD_KINDS), required: true, example: "Certificate", also: ["type"] },
      { key: "title", label: "Title", type: "text", required: true, example: "Basic life support", also: ["name", "certificate", "achievement", "position"] },
      { key: "issuer", label: "Issued by", type: "text", example: "MSA-Pakistan", also: ["issuer", "organisation", "organization", "body"] },
      { key: "on", label: "Date", type: "text", example: "12/05/2026", also: ["on", "issuedon"] },
      { key: "details", label: "Details", type: "long", example: "", also: ["note", "notes", "description"] },
      { key: "link", label: "Link", type: "link", example: "", also: ["url", "file"] },
    ],
    key: (v) => [v.membershipId, v.kind, v.title, v.issuer, v.on].map(norm).join("|"),
    rowTitle: (v) => [v.title, v.membershipId].filter(Boolean).join(", "),
    existing: async () => ({ find: () => undefined }),
    check: () => (v) => {
      const member = findUserByIdentity(v.membershipId as string);
      if (!member) return { problem: `No member has the ID ${v.membershipId}` };
      if (readPartialDate(v.on) === undefined) return { problem: "Write the date like 12/05/2023, or May 2023 for a month" };
      v.userId = member.id;
      return hasEntry(recordEntry(v)) ? { exists: "Already on the member's record" } : { note: member.name ?? undefined };
    },
    save: (rows) => void addEntries(rows.map((v) => ({ ...recordEntry(v), file: null, addedBy: "Bulk import" }))),
  },
  activities: {
    label: "Activities",
    hint: "Past activities can be imported with the status Completed. Separate several councils with semicolons. When only the month is known, write it like May 2023.",
    fields: [title("Title", "Blood pressure camp", ["activityname", "activitytitle", "activity"]), description, { key: "type", label: "Type", type: "text", example: "Workshop", also: ["activitytype"] }, ...activityFields, { key: "status", label: "Status", type: ACTIVITY_STATUS, example: "Completed" }],
    // Two councils can run an activity with the same name on the same day.
    key: (v) => `${titleKey(v)}|${readCouncils(v.localCouncil).sort().join()}`,
    check: () => checkActivity,
    existing: () => byTitleAndDate(activities),
    table: activities,
    toRow: (v, userId) => ({ ...activityRow(v, userId), type: String(v.type ?? "workshop").slice(0, 50).toLowerCase(), status: v.status ?? "draft" }),
  },
  nef: {
    label: "NEF",
    hint: "Each row becomes a submitted NEF, ready for a decision, unless it has another status. When an activity with this title and date is already in the portal, the NEF is added to it.",
    fields: [
      title("Activity title", "Blood pressure camp", ["activityname", "activity"]), { ...description, required: true },
      { key: "objectives", label: "Objectives", type: "long", example: "Check 100 people", also: ["smartobjectives", "goal"] },
      { key: "coordinators", label: "Coordinators", type: "long", example: "Ayesha Khan; Bilal Ahmed", also: ["activitycoordinators", "coordinator"] },
      ...activityFields,
      { key: "reference", label: "Old activity ID", type: "text", example: "PH12(25-26)", also: ["activityid", "reference"] },
      { key: "status", label: "Status", type: ACTIVITY_STATUS, example: "Approved" }, { key: "nefSubmittedAt", label: "Submitted on", type: "date", example: "20/02/2026", also: ["timestamp", "submissiondate", "submitted"] },
    ],
    key: titleKey,
    existing: async () => ({ find: () => undefined }),
    check: async () => {
      const db = getDb();
      const all = db ? await db.select({ id: activities.id, title: activities.title, startDate: activities.startDate, sent: activities.nefSubmittedAt, description: activities.description, budget: activities.budget, metadata: activities.metadata }).from(activities) : [];
      const at = new Map(all.map((a) => [titleKey({ title: a.title, startDate: a.startDate }), a]));
      return (v) => {
        const first = checkActivity(v), there = at.get(titleKey(v));
        if (first.problem || !there) return first;
        if (there.sent) return { exists: "This activity already has its NEF; not changed" };
        v.id = there.id;
        v.before = JSON.stringify({ description: there.description, budget: there.budget, metadata: there.metadata });
        return { update: true, note: "The NEF is added to the activity that is already in the portal" };
      };
    },
    table: activities,
    toRow: (v, userId) => {
      const { metadata, ...row } = activityRow(v, userId);
      return { ...row, metadata: { ...metadata, nef: importedNef(v) }, type: "activity", category: "nef", status: v.status ?? "submitted", ...nefColumns(v, userId) };
    },
    toUpdate: (v, userId) => {
      const before = JSON.parse(String(v.before)) as { description: string | null; budget: number | null; metadata: object | null };
      return { description: before.description || v.description, budget: before.budget ?? v.budget, metadata: { ...(before.metadata ?? {}), nef: importedNef(v) }, ...nefColumns({ ...v, status: "completed" }, userId) };
    },
  },
  nrf: {
    label: "NRF",
    hint: "Each report is joined to its activity by title, so import the NEF or activity first.",
    fields: [
      title("Activity title", "Blood pressure camp", ["activityname", "activity"]),
      { ...start(), type: "day or month", label: "Activity date" },
      { key: "summary", label: "Summary", type: "long", required: true, example: "120 people were checked", also: ["description", "report", "details"] },
      { key: "participants", label: "Participants", type: "number", example: "120", also: ["numberofparticipants", "actualparticipants"] },
      { key: "outcomes", label: "Outcomes", type: "long", example: "18 people referred", also: ["results"] },
      { key: "impact", label: "Impact", type: "long", example: "" },
      { key: "feedback", label: "Feedback", type: "long", example: "" },
      { key: "challenges", label: "Challenges", type: "long", example: "" },
      { key: "recommendations", label: "Recommendations", type: "long", example: "" },
      { key: "budgetActual", label: "Actual cost (PKR)", type: "number", example: "23000", also: ["actualcost", "budgetactual", "expense"] },
      { key: "status", label: "Status", type: ["submitted", "approved"], example: "Submitted" },
      { key: "submittedAt", label: "Submitted on", type: "date", example: "25/03/2026", also: ["timestamp", "submissiondate"] },
    ],
    key: titleKey,
    existing: async () => ({ find: () => undefined }),
    check: async () => {
      const db = getDb();
      const all = db ? await db.select({ id: activities.id, title: activities.title, startDate: activities.startDate, nef: activities.nefSubmittedAt }).from(activities) : [];
      const reports = db ? await db.select({ activityId: activityReports.activityId, type: activityReports.reportType }).from(activityReports) : [];
      const reported = new Set(reports.filter((r) => r.type === "nrf").map((r) => r.activityId));
      return (v) => {
        const same = all.filter((a) => norm(a.title) === norm(v.title) && (!v.startDate || day(a.startDate) === day(v.startDate)));
        const proposed = same.filter((a) => a.nef), found = same.length > 1 && proposed.length === 1 ? proposed : same;
        if (!found.length) return { problem: "No activity in the portal has this title and date" };
        if (found.length > 1) return { problem: "Several activities have this title; add the activity date" };
        if (reported.has(found[0].id)) return { exists: "This activity already has its NRF; not changed" };
        reported.add(found[0].id);
        v.activityId = found[0].id;
        return {};
      };
    },
    table: activityReports,
    toRow: (v, userId) => {
      const { summary, participants, outcomes, impact, feedback, challenges, recommendations, budgetActual } = v;
      return {
        activityId: v.activityId, reportType: "nrf", submittedBy: userId, submittedAt: v.submittedAt ?? new Date(), status: v.status ?? "submitted",
        content: Object.fromEntries(Object.entries({ summary, participants, outcomes, impact, feedback, challenges, recommendations, budgetActual, imported: true }).filter(([, x]) => x !== null)),
      };
    },
  },
  events: {
    label: "Events",
    hint: "Events start as drafts unless a status is given.",
    fields: [title("Title", "National General Assembly", ["eventname", "eventtitle", "event"]), description, { key: "type", label: "Type", type: ["conference", "nga", "sga", "oga", "presidents_session", "assembly", "meeting", "workshop", "webinar", "training", "social", "campaign", "custom"], example: "Conference", also: ["eventtype"] }, start(true), end, venue, city, mode, { key: "maxCapacity", label: "Capacity", type: "number", example: "300", also: ["maxcapacity", "seats"] }, { key: "fee", label: "Fee (PKR)", type: "number", example: "0", also: ["fee"] }, { key: "status", label: "Status", type: ["draft", "published", "registration_open", "registration_closed", "in_progress", "completed", "cancelled"], example: "Completed" }],
    key: titleKey,
    existing: () => byTitleAndDate(events),
    table: events,
    toRow: (v, userId) => ({ ...v, type: v.type ?? "conference", mode: v.mode ?? "in_person", fee: v.fee ?? 0, status: v.status ?? "draft", endDate: v.endDate ?? v.startDate, createdBy: userId }),
  },
  projects: {
    label: "Projects",
    hint: "Projects start as drafts unless a status is given.",
    fields: [title("Title", "Campus first aid", ["projectname", "projecttitle", "project"]), description, { key: "status", label: "Status", type: ["draft", "planning", "active", "on_hold", "completed", "cancelled"], example: "Active" }, { key: "priority", label: "Priority", type: ["critical", "high", "medium", "low"], example: "Medium" }, start(), end, { key: "budget", label: "Budget (PKR)", type: "number", example: "50000", also: ["budget"] }, { key: "progress", label: "Progress (%)", type: "number", example: "40", also: ["progress"] }],
    key: titleKey,
    existing: () => byTitleAndDate(projects),
    check: () => (v) => (Number(v.progress ?? 0) > 100 ? { problem: "Progress is over 100" } : {}),
    table: projects,
    toRow: (v, userId) => ({ ...v, budget: v.budget === null ? null : String(v.budget), status: v.status ?? "draft", priority: v.priority ?? "medium", progress: v.progress ?? 0, ownerId: userId, createdBy: userId }),
  },
  training: {
    label: "Training courses",
    hint: "Courses start as drafts unless a status is given.",
    fields: [title("Title", "Basic life support", ["coursename", "coursetitle", "course"]), description, { key: "category", label: "Category", type: "text", example: "Medical" }, { key: "type", label: "Type", type: ["self_paced", "instructor_led", "hybrid", "workshop"], example: "Workshop" }, { key: "duration", label: "Duration (minutes)", type: "number", example: "180", also: ["duration"] }, { key: "maxEnrollments", label: "Seats", type: "number", example: "40", also: ["maxenrollments", "capacity"] }, { key: "status", label: "Status", type: ["draft", "published", "archived"], example: "Published" }],
    key: (v) => norm(v.title),
    existing: () => byColumn(trainingCourses, "title", "title"),
    table: trainingCourses,
    toRow: (v, userId) => ({ ...v, type: v.type ?? "self_paced", status: v.status ?? "draft", createdBy: userId }),
  },
  chapters: {
    label: "Chapters",
    hint: "The Chapters page keeps each council's standing and history. The LC mapping sheet works here too.",
    fields: [{ key: "name", label: "Name", type: "text", required: true, example: "MSA-Pakistan EMC LC", also: ["lcname", "chaptername", "localcouncil"] }, { key: "shortName", label: "Code", type: "text", example: "E1", also: ["lccode", "shortname", "code"] }, city, { key: "province", label: "Province", type: "text", example: "Punjab" }, { key: "type", label: "Standing", type: ["permanent", "temporary", "candidate", "coordinator_institute"], example: "Permanent", also: ["type"] }, { key: "status", label: "Status", type: ["active", "suspended", "terminated", "pending_renewal"], example: "Active" }],
    key: (v) => norm(v.name),
    existing: () => byColumn(chapters, "name", "name"),
    table: chapters,
    toRow: (v, userId) => ({ ...v, type: v.type ?? "candidate", status: v.status ?? "active", createdBy: userId }),
  },
} satisfies Record<string, Kind>;

export type KindId = keyof typeof KINDS;
export const KIND_IDS = Object.keys(KINDS) as [KindId, ...KindId[]];
const MAX_ROWS = 5_000;

/** What the page needs to explain a module's columns and build its example file. */
export function describeKinds() {
  return KIND_IDS.map((id) => {
    const kind: Kind = KINDS[id];
    return {
      id, label: kind.label, hint: kind.hint,
      columns: kind.fields.map((f) => ({ label: f.label, required: Boolean(f.required), example: f.example, choices: Array.isArray(f.type) ? f.type.map(shown) : null })),
    };
  });
}

const shown = (choice: string) => (/^[A-Z]/.test(choice) ? choice : choice.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));

function read(field: Field, raw: string | undefined): { value: Value; problem?: string } {
  const text = raw?.trim() ?? "";
  if (!text) return { value: null, problem: field.required ? `${field.label} is missing` : undefined };
  const { type } = field;
  if (type === "long") return { value: text.slice(0, 20_000) };
  if (type === "text") return text.length > 255 ? { value: null, problem: `${field.label} is longer than 255 letters` } : { value: text };
  if (type === "link") return webLink.safeParse(text).success ? { value: text } : { value: null, problem: `${field.label}: paste the full link, starting with https://` };
  if (type === "list") return { value: text.split(/[,;|]/).map((s) => s.trim()).filter(Boolean) };
  if (type === "date") {
    const date = parseDate(text);
    return date ? { value: date } : { value: null, problem: `${field.label}: write the date like 31/03/2026` };
  }
  if (type === "day or month") {
    const date = readPartialDate(text);
    return date ? { value: new Date(date.length > 7 ? date : `${date}-01`) } : { value: null, problem: `${field.label}: write the date like 31/03/2026, or March 2026 for a month` };
  }
  if (type === "number") {
    const number = Number(text.replace(/^(pkr|rs\.?)\s*|[,\s]|\/-$/gi, ""));
    return Number.isInteger(number) && number >= 0 && number < 2 ** 31 ? { value: number } : { value: null, problem: `${field.label}: "${text.slice(0, 30)}" is not a whole number` };
  }
  const choice = (type as readonly string[]).find((c) => norm(c) === norm(text));
  return choice ? { value: choice } : { value: null, problem: `${field.label}: use ${(type as readonly string[]).map(shown).join(", ")}` };
}

async function check(id: KindId, input: string): Promise<BulkPlan & { ready: Values[] }> {
  const kind: Kind = KINDS[id];
  const fail = (error: string, columns: BulkPlan["columns"] = []) => ({ error, columns, rows: [], ready: [] });
  const table = parseTable(input);
  const top = table.findIndex((r) => r.some(Boolean));
  if (top < 0) return fail("The list is empty.");

  const used = new Set<string>();
  const columns = table[top].map((heading) => {
    const key = norm(heading.replace(/\(.*?\)/g, ""));
    const field = key && kind.fields.find((f) => !used.has(f.key) && (norm(f.label.replace(/\(.*?\)/g, "")) === key || norm(f.key) === key || f.also?.includes(key)));
    if (!field) return { heading, field: null };
    used.add(field.key);
    return { heading, field: field.key };
  });
  const missing = kind.fields.filter((f) => f.required && !used.has(f.key)).map((f) => f.label);
  if (missing.length) return fail(`The first row must hold the column headings. Missing: ${missing.join(", ")}.`, columns);

  const body = table.map((cells, i) => ({ cells, row: i + 1 })).slice(top + 1).filter((r) => r.cells.some(Boolean));
  if (!body.length) return fail("There is nothing under the heading row.", columns);
  if (body.length > MAX_ROWS) return fail(`The list has ${body.length} rows. Import at most ${MAX_ROWS} at a time.`, columns);

  const existing = await kind.existing();
  const inspect = await kind.check?.({});
  const seen = new Map<string, number>();
  const ready: Values[] = [];
  const rows = body.map(({ cells, row }): BulkRow => {
    const values: Values = {};
    const problems: string[] = [];
    for (const field of kind.fields) {
      const raw = cells[columns.findIndex((c) => c.field === field.key)];
      const { value, problem } = read(field, raw);
      values[field.key] = value;
      if (field.type === "day or month" && value && (readPartialDate(raw ?? null)?.length ?? 0) < 8) values.monthOnly = 1;
      if (problem) problems.push(problem);
    }
    if (values.startDate && values.endDate && values.endDate < values.startDate) problems.push("End date is before the start date");
    const label = kind.rowTitle?.(values) ?? String(values.title ?? values.institute ?? values.name ?? "");
    const at = (outcome: BulkRow["outcome"], notes: string[]): BulkRow => ({ row, outcome, title: label, notes });
    if (problems.length) return at("problem", problems);
    const key = kind.key(values);
    const first = seen.get(key);
    if (first) return at("problem", [`Same as row ${first}`]);
    seen.set(key, row);
    const there = existing.find(values);
    if (there) return at("exists", [there]);
    const result = inspect?.(values);
    if (result?.exists) return at("exists", [result.exists]);
    if (result?.problem) return at("problem", [result.problem]);
    ready.push(values);
    return at(result?.update ? "update" : "create", result?.note ? [result.note] : []);
  });
  return { error: null, columns, rows, ready };
}

export async function planBulkImport(id: KindId, input: string): Promise<BulkPlan> {
  const { ready: _ready, ...plan } = await check(id, input);
  return plan;
}

export async function runBulkImport(id: KindId, input: string, by: { id: number }, fileName?: string) {
  const plan = await check(id, input);
  if (plan.error) return { error: plan.error, saved: 0, skipped: 0 };
  const kind: Kind = KINDS[id];
  const db = getDb();
  if (kind.table) {
    if (!db) return { error: "The database is not available.", saved: 0, skipped: 0 };
    const updates = kind.toUpdate ? plan.ready.filter((v) => v.id) : [];
    const rows = plan.ready.filter((v) => !updates.includes(v)).map((v) => kind.toRow!(v, by.id));
    await db.transaction(async (tx) => {
      for (let i = 0; i < rows.length; i += 200) await tx.insert(kind.table!).values(rows.slice(i, i + 200));
      for (const v of updates) await tx.update(kind.table!).set(kind.toUpdate!(v, by.id)).where(eq((kind.table as typeof activities).id, v.id as number));
    });
  } else {
    kind.save!(plan.ready);
  }
  const problems = plan.rows.filter((r) => r.outcome === "problem");
  // The history is a convenience; the import itself is already saved.
  await db?.insert(importJobs).values({
    type: id, format: /\.xlsx$/i.test(fileName ?? "") ? "xlsx" : "csv", status: "completed", fileName: fileName?.slice(0, 255),
    totalRows: plan.rows.length, processedRows: plan.rows.length, successRows: plan.ready.length, errorRows: problems.length,
    errors: problems.slice(0, 200).map((r) => ({ row: r.row, message: r.notes.join("; ") })),
    createdBy: by.id, completedAt: new Date(),
  }).catch(() => undefined);
  return { error: null, saved: plan.ready.length, skipped: plan.rows.length - plan.ready.length };
}
