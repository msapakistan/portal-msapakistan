/**
 * Reads a member list copied from Excel / Google Sheets or saved as CSV, and
 * says for every row whether an account can be created from it.
 *
 * Nothing here writes: the same check runs for the preview and again when the
 * import is confirmed.
 */

export type ImportField =
  | "membershipId" | "name" | "email" | "personalEmail" | "phone" | "institution"
  | "localCouncil" | "discipline" | "yearOfStudy" | "graduationYear" | "joinDate" | "status";

export type ImportedMember = {
  membershipId: string;
  name: string;
  email: string;
  phone: string | null;
  institution: string | null;
  localCouncil: string | null;
  discipline: string | null;
  yearOfStudy: string | null;
  graduationYear: number | null;
  joinDate: Date | null;
};

export type ImportRow = {
  /** Row number as the person sees it in the sheet (the heading row is 1). */
  row: number;
  outcome: "create" | "exists" | "problem";
  /** Why the row can't be imported, or what was left blank. */
  notes: string[];
  member: ImportedMember;
};

export type ImportPlan = {
  /** Set when the list as a whole can't be read. */
  error: string | null;
  columns: { heading: string; field: ImportField | null }[];
  rows: ImportRow[];
};

export const MAX_IMPORT_ROWS = 5_000;

const HEADINGS: Record<ImportField, string[]> = {
  membershipId: ["membershipid", "memberid", "membershipno", "membershipnumber", "memberno", "msapid", "id"],
  name: ["name", "fullname", "membername", "studentname"],
  email: ["email", "emailaddress", "emailid", "registeredemail", "universityemail"],
  personalEmail: ["personalemail", "personalemailaddress", "alternateemail"],
  phone: ["phone", "phonenumber", "contact", "contactnumber", "contactno", "mobile", "mobilenumber", "whatsapp", "whatsappnumber"],
  institution: ["institution", "institute", "college", "university", "medicalcollege", "collegename", "institutename"],
  localCouncil: ["localcouncil", "council", "lc", "localcouncilname"],
  discipline: ["discipline", "courseofstudy", "course", "degree", "program", "programme"],
  yearOfStudy: ["yearofstudy", "year", "currentyear", "studyyear"],
  graduationYear: ["graduationyear", "graduation", "graduationdate", "yearofgraduation", "expectedgraduation", "expectedgraduationyear"],
  joinDate: ["joined", "joindate", "joiningdate", "dateofjoining", "membershipstartdate", "startdate", "membersince"],
  status: ["status", "membershipstatus"],
};

function fieldFor(heading: string): ImportField | null {
  const key = heading.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "");
  for (const [field, names] of Object.entries(HEADINGS)) {
    if (names.includes(key)) return field as ImportField;
  }
  return null;
}

/** Split delimited text into cells. Handles quotes, line breaks inside quotes and "" escapes. */
export function parseTable(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  // A copied sheet is tab-separated; some regional Excel versions save CSV with semicolons.
  const delimiter = firstLine.includes("\t") ? "\t" : !firstLine.includes(",") && firstLine.includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (c === delimiter) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/;

const text = (value: string | undefined, max = 255): string | null => value?.trim().slice(0, max) || null;

function readPhone(raw: string | undefined, notes: string[]): string | null {
  const value = raw?.trim();
  if (!value) return null;
  // Excel turns long numbers into 9.23E+11, which loses digits.
  if (/^\d(\.\d+)?e\+?\d+$/i.test(value)) {
    notes.push("Phone left blank: Excel shortened the number");
    return null;
  }
  const compact = value.replace(/^'/, "");
  // Excel also drops the leading zero of 03xx numbers.
  return (/^3\d{9}$/.test(compact) ? `0${compact}` : compact).slice(0, 20);
}

function readGraduationYear(raw: string | undefined, notes: string[]): number | null {
  if (!raw?.trim()) return null;
  const year = Number(/\b(19[89]\d|20\d\d)\b/.exec(raw)?.[1]);
  if (year >= 1990) return year;
  notes.push("Graduation year left blank: not a year");
  return null;
}

/** Accepts 2025-03-31 and day-first 31/03/2025. */
function readDate(raw: string | undefined, notes: string[]): Date | null {
  const value = raw?.trim();
  if (!value) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value);
  const dayFirst = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(value);
  const [y, m, d] = iso
    ? [iso[1], iso[2], iso[3]].map(Number)
    : dayFirst
      ? [dayFirst[3], dayFirst[2], dayFirst[1]].map(Number)
      : [0, 0, 0];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y >= 1990 && y <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d) return date;
  notes.push("Join date left blank: use 31/03/2025 or 2025-03-31");
  return null;
}

export type AccountLookup = (identifier: string) => { membershipId: string | null; email: string | null } | undefined;

/** Read the list and decide what happens to each row. */
export function planMemberImport(input: string, findAccount: AccountLookup): ImportPlan {
  const table = parseTable(input);
  const headingIndex = table.findIndex(r => r.some(Boolean));
  if (headingIndex < 0) return { error: "The list is empty.", columns: [], rows: [] };

  const used = new Set<ImportField>();
  const columns = table[headingIndex].map(heading => {
    const field = fieldFor(heading);
    if (!field || used.has(field)) return { heading, field: null };
    used.add(field);
    return { heading, field };
  });
  const missing = [
    !used.has("membershipId") && "Membership ID",
    !used.has("name") && "Name",
    !used.has("email") && !used.has("personalEmail") && "Email",
  ].filter(Boolean);
  if (missing.length) {
    return {
      error: `The first row must hold the column headings. Missing: ${missing.join(", ")}.`,
      columns,
      rows: [],
    };
  }

  const body = table
    .map((cells, i) => ({ cells, row: i + 1 }))
    .slice(headingIndex + 1)
    .filter(r => r.cells.some(Boolean));
  if (body.length > MAX_IMPORT_ROWS) {
    return { error: `The list has ${body.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`, columns, rows: [] };
  }

  const seenIds = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  const rows = body.map(({ cells, row }): ImportRow => {
    const value: Partial<Record<ImportField, string>> = {};
    columns.forEach((c, i) => { if (c.field) value[c.field] = cells[i]; });
    const notes: string[] = [];
    const problems: string[] = [];
    const member: ImportedMember = {
      membershipId: text(value.membershipId, 50) ?? "",
      name: text(value.name, 150) ?? "",
      email: (text(value.email, 320) ?? text(value.personalEmail, 320) ?? "").toLowerCase(),
      phone: readPhone(value.phone, notes),
      institution: text(value.institution),
      localCouncil: text(value.localCouncil),
      discipline: text(value.discipline, 100),
      yearOfStudy: text(value.yearOfStudy, 50),
      graduationYear: readGraduationYear(value.graduationYear, notes),
      joinDate: readDate(value.joinDate, notes),
    };

    if (!member.membershipId) problems.push("Membership ID is missing");
    if (!member.name) problems.push("Name is missing");
    if (!member.email) problems.push("Email is missing");
    else if (!EMAIL.test(member.email)) problems.push("Email is not valid");
    const status = value.status?.trim();
    if (status && !/^(active|approved)$/i.test(status)) problems.push(`Status is "${status.slice(0, 40)}", not Active`);

    const id = member.membershipId.toLowerCase();
    const firstId = id ? seenIds.get(id) : undefined;
    const firstEmail = member.email ? seenEmails.get(member.email) : undefined;
    if (firstId) problems.push(`Same membership ID as row ${firstId}`);
    else if (id) seenIds.set(id, row);
    if (firstEmail) problems.push(`Same email as row ${firstEmail}`);
    else if (member.email) seenEmails.set(member.email, row);

    const byId = id ? findAccount(member.membershipId) : undefined;
    if (!firstId && byId) return { row, outcome: "exists", notes: ["Already has an account; not changed"], member };
    if (member.email && findAccount(member.email)) problems.push("Email is already used by another account");

    return { row, outcome: problems.length ? "problem" : "create", notes: [...problems, ...notes], member };
  });
  if (!rows.length) return { error: "There are no members under the heading row.", columns, rows };
  return { error: null, columns, rows };
}
