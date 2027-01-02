/** Report of the Constitution Credential Committee on the letterhead: decisions, voting rights and recommendations. */
import { closeLetterhead, GREEN, INK, NAVY, openLetterhead, type ReportTable, reportWriter, SOFT, WIDTH, X } from "./letterhead";
import { bookPages, termOfDay, todayIs } from "./publicationService";

export type { ReportTable };
export type ReportContent = {
  kind: string; assembly: string; place: string; on: string; released: string | null;
  committee: string[]; foreword: string; candidatures: ReportTable[]; motions: ReportTable[]; observations: string; interpretations: string; rights: ReportTable; conclusion: string;
};

export async function renderCccReport(r: ReportContent): Promise<Buffer> {
  const { doc, finished, room } = openLetterhead(`${r.assembly}: CCC ${r.kind}`, "Constitution Credential Committee", bookPages("ccc", { title: `CCC ${r.kind}`, subtitle: [r.assembly, r.place].filter(Boolean).join(", "), term: termOfDay(todayIs()), on: todayIs(), preparedBy: "Constitution Credential Committee", draft: !r.released }));
  doc.fontSize(9.5).fillColor(INK).text(r.released ? `Released: ${r.released}` : "Not released yet", X, 124, { width: WIDTH, align: "right" });
  doc.font("head").fontSize(19).fillColor(NAVY).text("Constitution Credential Committee", X, 156, { width: WIDTH });
  doc.font("bold").fontSize(13).fillColor(GREEN).text(r.kind, { width: WIDTH });
  doc.font("text").fontSize(10.5).fillColor(SOFT).text([r.assembly, r.on, r.place].filter(Boolean).join("  |  "), { width: WIDTH }).moveDown(1);

  const { head, words, table } = reportWriter(doc, room);

  head("Foreword");
  words(r.foreword);
  head("Members of the committee");
  words(r.committee.length ? r.committee.map((m) => `•  ${m}`).join("\n") : "Not entered.");
  if (r.candidatures.length) { head("Review of candidatures"); r.candidatures.forEach(table); }
  if (r.motions.length) { head("Applications and proposals"); r.motions.forEach(table); }
  if (r.observations) { head("Observations and recommendations"); words(r.observations); }
  if (r.interpretations) { head("Interpretations of the bylaws"); words(r.interpretations); }
  head("Voting rights of the local councils");
  table(r.rights);
  head("Conclusion");
  words(r.conclusion);
  closeLetterhead(doc, `CCC ${r.kind.toLowerCase()}`, r.released ? null : "DRAFT");
  return finished;
}
