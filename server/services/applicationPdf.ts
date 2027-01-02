/** The applicant's own copy of the membership form, on the letterhead. */
import { ADULT, ageOn, CONSENTS, GUARDIAN_TEXT, type ConsentAnswers, type Guardian } from "@shared/consents";
import { agreementPoints, conductSections } from "@shared/membershipAgreement";
import { BOTTOM, closeLetterhead, GREEN, INK, NAVY, openLetterhead, RULE, SOFT, WIDTH, X } from "./letterhead";

/** The fields that an application has both when it is sent and when it is read from the database. */
export type ApplicationFields = {
  email: string; fullName: string; contactNumber: string; dateOfBirth: string; cnic: string; gender: string; cityOfResidence: string; address: string; reasonForJoining: string;
  courseLevel: string; courseOfStudy: string; otherCourse?: string | null; yearOfStudy: string; institute: string; otherInstitute?: string | null; collegeRollNumber: string; graduationDate?: string | null;
  discoverySources: string[] | null; otherDiscoverySource?: string | null; paymentAccountName: string;
  conflictOfInterest: string | null; conflictOrganization?: string | null; conflictRole?: string | null;
  recruitmentLocalCouncil?: string | null; recruitmentPosition?: string | null; motivationLetter?: string | null; planOfAction?: string | null;
};
export type ApplicationPdf = {
  number: string; submittedAt: Date; fields: ApplicationFields; photo: Buffer | null;
  files: { cnic: boolean; receipt: boolean; cv: boolean };
  consent: { answers: Partial<ConsentAnswers>; guardian?: Guardian; version: string } | null;
  /** The emailed copy hides the middle of the CNIC number, because an address can be mistyped. */
  hideCnic?: boolean;
};

const TINT = "#F3F9F7";
const day = (d: string | null | undefined) => {
  const at = d && /^\d{4}-\d{2}-\d{2}/.test(d) ? new Date(d.slice(0, 10)) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : d || "—";
};
const masked = (cnic: string) => { const d = cnic.replace(/\D/g, ""); return d.length === 13 ? `${d.slice(0, 2)}•••-•••••${d.slice(10, 12)}-${d[12]}` : "•••••"; };

export async function renderApplicationPdf(a: ApplicationPdf): Promise<Buffer> {
  const f = a.fields, recruitment = Boolean(f.recruitmentPosition);
  const { doc, finished, room } = openLetterhead(recruitment ? "Membership and recruitment application" : "Membership application", a.number);

  // ---------- Title, number and photo ----------
  const PHOTO_W = 82, PHOTO_H = 100, top = 126;
  doc.roundedRect(X, top, WIDTH, PHOTO_H + 24, 10).fill(TINT);
  doc.rect(X, top + 12, 3.5, PHOTO_H).fill(GREEN);
  const px = X + WIDTH - PHOTO_W - 12, py = top + 12, tw = WIDTH - PHOTO_W - 50;
  doc.save().roundedRect(px, py, PHOTO_W, PHOTO_H, 6).clip();
  doc.rect(px, py, PHOTO_W, PHOTO_H).fill("#FFFFFF");
  let drawn = false;
  // pdfkit reads only PNG and JPEG; the form turns every photo into JPEG.
  if (a.photo) try { doc.image(a.photo, px, py, { cover: [PHOTO_W, PHOTO_H], align: "center", valign: "center" }); drawn = true; } catch { /* the frame stays empty */ }
  doc.restore();
  if (!drawn) doc.font("text").fontSize(8).fillColor(SOFT).text("Photo", px, py + PHOTO_H / 2 - 5, { width: PHOTO_W, align: "center" });
  doc.roundedRect(px, py, PHOTO_W, PHOTO_H, 6).lineWidth(0.8).strokeColor(RULE).stroke();
  doc.font("bold").fontSize(8).fillColor(GREEN).text("APPLICANT'S COPY", X + 18, top + 16, { width: tw, characterSpacing: 1.2 });
  doc.font("head").fontSize(18).fillColor(NAVY).text(recruitment ? "Membership and Recruitment Application" : "National Membership Application", { width: tw, lineGap: 1 });
  let size = 12;
  while (size > 8 && doc.font("bold").fontSize(size).widthOfString(f.fullName) > tw) size -= 0.5;
  doc.fillColor(INK).text(f.fullName, X + 18, doc.y + 5, { width: tw, height: 30, ellipsis: true });
  doc.font("text").fontSize(9).fillColor(SOFT).text(`Application number: ${a.number}`, { width: tw }).text(`Submitted: ${a.submittedAt.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Karachi" })} (Pakistan time)`, { width: tw });
  doc.y = top + PHOTO_H + 30;

  // ---------- Building blocks ----------
  const head = (title: string, after = 60) => {
    room(26 + after);
    const y = doc.y + 4;
    doc.font("head").fontSize(11.5).fillColor(NAVY).text(title, X, y, { width: WIDTH, lineBreak: false });
    doc.moveTo(X, y + 18).lineTo(X + WIDTH, y + 18).lineWidth(0.8).strokeColor(GREEN).stroke();
    doc.y = y + 25;
  };
  const COL = (WIDTH - 18) / 2;
  type Cell = [label: string, value: string, wide?: boolean];
  const cellHeight = ([, value, wide]: Cell) => 11 + doc.font("bold").fontSize(9.5).heightOfString(value || "—", { width: wide ? WIDTH : COL, lineGap: 1.5 }) + 5;
  const cells = (list: Cell[]) => {
    const rows: Cell[][] = [];
    for (const c of list) { const last = rows[rows.length - 1]; if (!c[2] && last?.length === 1 && !last[0][2]) last.push(c); else rows.push([c]); }
    for (const row of rows) {
      const height = Math.max(...row.map(cellHeight));
      room(height);
      const y = doc.y;
      row.forEach(([label, value, wide], i) => {
        const x = X + i * (COL + 18), width = wide ? WIDTH : COL;
        doc.font("text").fontSize(7.5).fillColor(SOFT).text(label, x, y, { width });
        doc.font("bold").fontSize(9.5).fillColor(INK).text(value || "—", x, y + 11, { width, lineGap: 1.5 });
      });
      doc.y = y + height;
    }
  };
  /** Long answers may go on to the next page. */
  const words = (label: string, text: string) => {
    room(40);
    doc.font("text").fontSize(7.5).fillColor(SOFT).text(label, X, doc.y, { width: WIDTH });
    doc.page.margins.bottom = doc.page.height - BOTTOM;
    doc.font("text").fontSize(9.5).fillColor(INK).text(text || "—", X, doc.y + 2, { width: WIDTH, lineGap: 2 });
    doc.page.margins.bottom = 0;
    doc.y += 8;
  };
  const tick = (x: number, y: number, on: boolean) => {
    doc.roundedRect(x, y, 11, 11, 2.5).lineWidth(0.9);
    if (on) { doc.fillAndStroke(GREEN, GREEN); doc.moveTo(x + 2.8, y + 5.8).lineTo(x + 4.8, y + 8).lineTo(x + 8.4, y + 3.4).lineWidth(1.4).strokeColor("#FFFFFF").stroke(); }
    else doc.strokeColor(SOFT).stroke();
  };
  const statement = (title: string, text: string, on: boolean, note = "") => {
    const x = X + 20, width = WIDTH - 20;
    const height = 13 + doc.font("text").fontSize(8.6).heightOfString(text, { width, lineGap: 1.4 }) + 7;
    room(height);
    const y = doc.y;
    tick(X, y, on);
    doc.font("bold").fontSize(9.3).fillColor(INK).text(title, x, y, { width, continued: Boolean(note) });
    if (note) doc.font("text").fontSize(8.6).fillColor(on ? GREEN : SOFT).text(`  ${note}`);
    doc.font("text").fontSize(8.6).fillColor(SOFT).text(text, x, y + 13, { width, lineGap: 1.4 });
    doc.y = y + height;
  };

  // ---------- Answers ----------
  head("Personal details");
  const age = ageOn(f.dateOfBirth, a.submittedAt);
  cells([
    ["Full name", f.fullName], ["CNIC number", a.hideCnic ? masked(f.cnic) : f.cnic],
    ["Email", f.email], ["Contact number", f.contactNumber],
    ["Date of birth", `${day(f.dateOfBirth)}${age === null ? "" : ` (age ${age})`}`], ["Gender", f.gender],
    ["City", f.cityOfResidence], ["Address", f.address],
  ]);
  head("Academic details");
  cells([
    ["Institute", f.institute === "Other" ? f.otherInstitute || "Other" : f.institute, true],
    ["Course", f.courseOfStudy === "Other" ? f.otherCourse || "Other" : f.courseOfStudy], ["Level", f.courseLevel],
    ["Year of study", f.yearOfStudy], ["College roll number", f.collegeRollNumber],
    ["Expected final result", day(f.graduationDate)],
  ]);
  words("Why I want to join MSA-Pakistan", f.reasonForJoining);
  if (recruitment) {
    head("Local Council recruitment");
    cells([["Local Council", f.recruitmentLocalCouncil ?? ""], ["Position applied for", f.recruitmentPosition ?? ""]]);
    words("Motivation letter", f.motivationLetter ?? "");
    words("Plan of action", f.planOfAction ?? "");
  }
  head("Payment, documents and other memberships");
  const given = (yes: boolean) => (yes ? "Attached" : "Not attached");
  cells([
    ["Membership fee", "PKR 1,000"], ["Paid from the account of", f.paymentAccountName],
    ["Fee receipt", given(a.files.receipt)], ["CNIC copy", given(a.files.cnic)],
    ...(recruitment ? [["CV", given(a.files.cv)] as Cell] : []),
    ["Heard about MSA-Pakistan from", [...(f.discoverySources ?? []).filter((s) => s !== "Other"), f.otherDiscoverySource].filter(Boolean).join(", ")],
    ["Member of another organisation", f.conflictOfInterest === "Yes" ? `Yes: ${f.conflictOrganization || "not named"} (${f.conflictRole || "role not given"})` : "No"],
  ]);

  // ---------- Consents and declarations ----------
  head("My consents");
  if (a.consent) {
    for (const c of CONSENTS) statement(c.title, c.text, a.consent.answers[c.key] === true, c.required ? "" : a.consent.answers[c.key] ? "Yes" : "No");
    if (a.consent.guardian) statement("Parent or guardian", `${GUARDIAN_TEXT} ${a.consent.guardian.name}, ${a.consent.guardian.contact}.`, true);
    doc.font("text").fontSize(8).fillColor(SOFT).text(`Privacy Policy version of ${day(a.consent.version)}: portal.msapakistan.org/privacy-policy`, X, doc.y, { width: WIDTH });
    doc.y += 8;
  } else words("", "The consents were added to the form after this application was sent.");
  head("My declarations");
  statement("Membership agreement", "I have read and accept the membership agreement printed below.", true);
  statement("Code of Conduct", "I commit myself to the Members Pledge to the Code of Conduct (Annex 1), printed below.", true);
  statement("Complete application", "I understand that my application is incomplete until my documents and payment have been checked.", true);
  statement("Accurate information", "The information I have given is accurate and complete, and membership is subject to verification and approval.", true);

  const small = (text: string, mark: string | null) => {
    doc.font("text").fontSize(7.8);
    const height = doc.heightOfString(text, { width: WIDTH - 18, lineGap: 1.3 });
    room(height);
    const y = doc.y;
    if (mark) doc.fillColor(GREEN).text(mark, X, y, { width: 16, lineBreak: false }); else doc.circle(X + 6, y + 5.2, 1.4).fill(GREEN);
    doc.font("text").fontSize(7.8).fillColor(INK).text(text, X + 18, y, { width: WIDTH - 18, lineGap: 1.3 });
    doc.y = y + height + 2.4;
  };
  head("Membership agreement");
  agreementPoints.forEach((p, i) => small(p, `${i + 1}.`));
  doc.y += 6;
  head("Annex 1: Members Pledge to the Code of Conduct");
  for (const s of conductSections) {
    room(40);
    doc.font("bold").fontSize(8.8).fillColor(NAVY).text(s.title, X, doc.y, { width: WIDTH });
    doc.y += 3;
    s.items.forEach((item) => small(item, null));
    doc.y += 3;
  }
  closeLetterhead(doc, `${a.number} · Sent online; no signature is needed. This is not proof of membership.`, null);
  return finished;
}
export const isMinor = (dateOfBirth: string, on = new Date()): boolean => { const age = ageOn(dateOfBirth, on); return age !== null && age < ADULT; };
