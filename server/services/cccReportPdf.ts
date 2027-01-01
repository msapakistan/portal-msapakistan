/** Report of the Constitution Credential Committee on the letterhead: decisions, voting rights and recommendations. */
import { BOTTOM, closeLetterhead, GREEN, INK, NAVY, openLetterhead, RULE, SOFT, TOP, WIDTH, X } from "./letterhead";

export type ReportTable = { title: string; columns: Array<{ label: string; width: number }>; rows: string[][]; empty: string };
export type ReportContent = {
  kind: string; assembly: string; place: string; on: string; released: string | null;
  committee: string[]; foreword: string; candidatures: ReportTable[]; motions: ReportTable[]; observations: string; interpretations: string; rights: ReportTable; conclusion: string;
};

export async function renderCccReport(r: ReportContent): Promise<Buffer> {
  const { doc, finished, room } = openLetterhead(`${r.assembly}: CCC ${r.kind}`, "Constitution Credential Committee");
  doc.fontSize(9.5).fillColor(INK).text(r.released ? `Released: ${r.released}` : "Not released yet", X, 124, { width: WIDTH, align: "right" });
  doc.font("head").fontSize(19).fillColor(NAVY).text("Constitution Credential Committee", X, 156, { width: WIDTH });
  doc.font("bold").fontSize(13).fillColor(GREEN).text(r.kind, { width: WIDTH });
  doc.font("text").fontSize(10.5).fillColor(SOFT).text([r.assembly, r.on, r.place].filter(Boolean).join("  |  "), { width: WIDTH }).moveDown(1);

  let n = 0;
  const head = (title: string) => { room(80); doc.moveDown(0.6).font("head").fontSize(13.5).fillColor(NAVY).text(`${++n}. ${title}`, X, doc.y, { width: WIDTH }).moveDown(0.35); };
  const words = (body: string) => {
    for (const line of body.replace(/\r/g, "").split("\n")) {
      if (!line.trim()) { doc.y += 6; continue; }
      doc.font("text").fontSize(10.3).fillColor(INK);
      const height = doc.heightOfString(line, { width: WIDTH, lineGap: 2.6 });
      if (height < 60) room(height);
      doc.page.margins.bottom = doc.page.height - BOTTOM;
      doc.text(line, X, doc.y, { width: WIDTH, lineGap: 2.6 });
      doc.page.margins.bottom = 0;
    }
  };
  const table = (t: ReportTable) => {
    const total = t.columns.reduce((s, c) => s + c.width, 0), widths = t.columns.map((c) => (c.width / total) * WIDTH);
    const line = (cells: string[], header = false) => {
      doc.font(header ? "bold" : "text").fontSize(9.2);
      const height = Math.min(Math.max(...cells.map((c, i) => doc.heightOfString(c || " ", { width: widths[i] - 10 }))) + 9, BOTTOM - TOP - 30);
      if (doc.y + height > BOTTOM) { doc.addPage(); doc.y = TOP; if (!header) line(t.columns.map((c) => c.label), true); }
      const y = doc.y;
      if (header) doc.rect(X, y, WIDTH, height).fill("#E7F4F0");
      let x = X;
      cells.forEach((c, i) => {
        doc.font(header || /^(VALID|INVALID)$/.test(c) ? "bold" : "text").fontSize(9.2).fillColor(c === "INVALID" ? "#A3202C" : header || c === "VALID" ? GREEN : INK).text(c, x + 5, y + 4.5, { width: widths[i] - 10, height: height - 6, ellipsis: true });
        x += widths[i];
      });
      doc.moveTo(X, y + height).lineTo(X + WIDTH, y + height).lineWidth(0.5).strokeColor(RULE).stroke();
      doc.x = X;
      doc.y = y + height;
    };
    room(64);
    if (t.title) doc.font("bold").fontSize(10.8).fillColor(INK).text(t.title, X, doc.y, { width: WIDTH }).moveDown(0.25);
    if (t.rows.length) { line(t.columns.map((c) => c.label), true); t.rows.forEach((row) => line(row)); } else words(t.empty);
    doc.y += 10;
  };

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
