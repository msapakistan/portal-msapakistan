/** Figures, charts and pictures of a term's activities. The page, the pictures and the PDF all draw from here, so they always agree. */
import { ACTIVITY_LEVELS, COMMITTEE_IDS, COMMITTEES } from "./activities";

export type ReportRow = { id: number; title: string; on: string | null; monthOnly: boolean; term: string | null; status: string; level: string; committee: string | null; councils: string[]; sdgs: number[]; participants: number | null };
export type Bar = { label: string; value: number; /** Smaller line under a column. */ under?: string; /** Drawn in grey beside the one the chart is about. */ quiet?: boolean };
export type Chart = { id: string; title: string; note: string; kind: "bars" | "columns"; bars: Bar[] };
export type Figures = { term: string; council: string; rows: ReportRow[]; tiles: Array<{ label: string; value: string }>; charts: Chart[]; councils: Array<{ name: string; activities: number; participants: number | null }>; left: string[] };

export const SDGS = ["No poverty", "Zero hunger", "Good health", "Quality education", "Gender equality", "Clean water", "Clean energy", "Decent work", "Industry, innovation", "Reduced inequalities", "Sustainable cities", "Responsible consumption", "Climate action", "Life below water", "Life on land", "Peace and justice", "Partnerships"];
const HELD = ["completed", "reporting", "evaluation"], DROPPED = ["cancelled", "rejected"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const councilShort = (c: string) => c.replace(/^MSA-Pakistan (.+) LC$/, "$1");
const number = (n: number) => n.toLocaleString("en-US");
const many = (n: number, one: string, more: string) => `${number(n)} ${n === 1 ? one : more}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** `council` empty stands for every council. */
export function activityFigures(all: ReportRow[], term: string, council: string): Figures {
  const ours = council ? all.filter((r) => r.councils.includes(council)) : all;
  const inTerm = ours.filter((r) => r.term === term), rows = inTerm.filter((r) => HELD.includes(r.status)).sort((a, b) => a.on!.localeCompare(b.on!) || a.title.localeCompare(b.title));
  const count = <T,>(list: T[], of: (r: ReportRow) => T[]) => list.map((k) => rows.filter((r) => of(r).includes(k)).length);
  const ranked = (bars: Bar[]) => bars.filter((b) => b.value).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  const names = Array.from(new Set(rows.flatMap((r) => r.councils)));
  const councils = names.map((name) => {
    const theirs = rows.filter((r) => r.councils.includes(name)), told = theirs.filter((r) => r.participants !== null);
    return { name, activities: theirs.length, participants: told.length ? told.reduce((s, r) => s + r.participants!, 0) : null };
  }).sort((a, b) => b.activities - a.activities || councilShort(a.name).localeCompare(councilShort(b.name)));
  const told = rows.filter((r) => r.participants !== null), people = told.reduce((s, r) => s + r.participants!, 0);

  const months: Bar[] = [];
  if (rows.length) {
    const at = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
    for (let m = at(rows[0].on!), last = at(rows[rows.length - 1].on!), first = m; m <= last; m++)
      months.push({ label: MONTHS[m % 12], under: m === first || m % 12 === 0 ? String(Math.floor(m / 12)) : undefined, value: rows.filter((r) => at(r.on!) === m).length });
  }
  const terms = Array.from(new Set(ours.filter((r) => HELD.includes(r.status) && r.term).map((r) => r.term!))).sort();
  const withCommittee = rows.filter((r) => r.committee).length, withSdg = rows.filter((r) => r.sdgs.length).length;
  const wider = rows.filter((r) => r.level !== "local").length;
  const charts: Chart[] = [
    { id: "months", title: "Activities by month", note: "", kind: "columns", bars: months },
    { id: "committees", title: "Activities by standing committee", note: withCommittee < rows.length ? `${many(rows.length - withCommittee, "activity has", "activities have")} no standing committee.` : "", kind: "bars", bars: ranked(count<string>([...COMMITTEE_IDS], (r) => (r.committee ? [r.committee] : [])).map((value, i) => ({ label: `${COMMITTEE_IDS[i]}, ${COMMITTEES[COMMITTEE_IDS[i]]}`, value }))) },
    { id: "levels", title: "Activities by level", note: "", kind: "bars", bars: count<string>([...ACTIVITY_LEVELS], (r) => [r.level]).map((value, i) => ({ label: capital(ACTIVITY_LEVELS[i]), value })).filter((b) => b.value) },
    { id: "councils", title: council ? "Councils that took part with them" : "Most active local councils", note: [councils.length > 10 && `The first 10 of ${councils.length} councils.`, "A joint activity counts for each council."].filter(Boolean).join(" "), kind: "bars", bars: councils.filter((c) => c.name !== council).slice(0, 10).map((c) => ({ label: councilShort(c.name), value: c.activities })) },
    { id: "sdgs", title: "Sustainable Development Goals", note: [withSdg < rows.length && `${many(rows.length - withSdg, "activity has", "activities have")} no goal recorded.`, "An activity can serve more than one goal."].filter(Boolean).join(" "), kind: "bars", bars: ranked(count(SDGS.map((_, i) => i + 1), (r) => r.sdgs).map((value, i) => ({ label: `${i + 1}. ${SDGS[i]}`, value }))).slice(0, 10) },
    { id: "terms", title: "Compared with other terms", note: "Activities held in each term.", kind: "columns", bars: terms.length > 1 ? terms.map((t) => ({ label: t, value: ours.filter((r) => r.term === t && HELD.includes(r.status)).length, quiet: t !== term })) : [] },
  ];
  const open = inTerm.filter((r) => !HELD.includes(r.status) && !DROPPED.includes(r.status)).length, dropped = inTerm.filter((r) => DROPPED.includes(r.status)).length, undated = ours.filter((r) => !r.on).length;
  return {
    term, council, rows, councils, charts: charts.filter((c) => c.bars.length),
    tiles: [
      { label: "Activities held", value: number(rows.length) },
      { label: "Local councils took part", value: number(councils.length) },
      { label: "National or international", value: number(wider) },
      ...(told.length ? [{ label: told.length < rows.length ? `Participants, from ${many(told.length, "report", "reports")}` : "Participants", value: number(people) }] : []),
    ],
    left: [open > 0 && `${many(open, "activity is", "activities are")} planned or not marked completed yet, so not counted.`, dropped > 0 && `${many(dropped, "activity was", "activities were")} cancelled or rejected.`, undated > 0 && `${many(undated, "activity has", "activities have")} no date, so no term can count ${undated === 1 ? "it" : "them"}.`].filter((s): s is string => Boolean(s)),
  };
}

// ---- Drawing: plain shapes, drawn as SVG on the page, on a canvas for pictures and by the PDF writer.
export type Shape =
  | { t: "rect"; x: number; y: number; w: number; h: number; fill: string; /** The rounded end, away from the baseline. */ end?: "right" | "top" | "all"; r?: number; tip?: string }
  | { t: "text"; x: number; y: number; size: number; bold?: boolean; fill: string; anchor?: "start" | "middle" | "end"; text: string };
export const CHART = { bar: "#138A73", quiet: "#B4C3BF", ink: "#1B355E", soft: "#5D7086", rule: "#D9E4E1" };
/** Montserrat is about this wide for each point of its size. */
const wide = (s: string, size: number) => Array.from(s).reduce((n, c) => n + (/[A-Z&]/.test(c) ? 0.77 : /[\d]/.test(c) ? 0.62 : /[mw]/.test(c) ? 0.9 : 0.55), 0) * size;
export function fit(s: string, size: number, room: number): string {
  let cut = s;
  while (cut.length > 1 && wide(cut === s ? s : `${cut}…`, size) > room) cut = cut.slice(0, -1);
  return cut === s ? s : `${cut.trimEnd()}…`;
}

/** A chart at the width and text size given, with the height it takes. */
export function drawChart(c: Chart, w: number, size: number, tall = size * 15): { shapes: Shape[]; h: number } {
  const max = Math.max(1, ...c.bars.map((b) => b.value)), shapes: Shape[] = [];
  if (c.kind === "bars") {
    const row = size * 2.3, thick = Math.min(size * 1.25, 24 * (size > 20 ? 2 : 1));
    const left = Math.min(w * 0.6, Math.max(...c.bars.map((b) => wide(b.label, size))) + size), room = w - left - size * 3.2;
    c.bars.forEach((b, i) => {
      const y = i * row + (row - thick) / 2, text = y + thick / 2 + size * 0.35, long = Math.max(2, (b.value / max) * room);
      shapes.push({ t: "text", x: 0, y: text, size, fill: CHART.ink, text: fit(b.label, size, left - size * 0.6) }, { t: "rect", x: left, y, w: long, h: thick, fill: b.quiet ? CHART.quiet : CHART.bar, end: "right", r: size / 3, tip: `${b.label}: ${number(b.value)}` }, { t: "text", x: left + long + size * 0.55, y: text, size, bold: true, fill: CHART.ink, text: number(b.value) });
    });
    shapes.push({ t: "rect", x: left, y: 0, w: size / 12, h: c.bars.length * row, fill: CHART.rule });
    return { shapes, h: c.bars.length * row };
  }
  const slot = w / c.bars.length, thick = Math.min(slot * 0.62, size * 4), base = tall - size * 3, room = base - size * 1.8;
  const small = Math.min(size, slot / (Math.max(...c.bars.map((b) => b.label.length)) * 0.68));
  c.bars.forEach((b, i) => {
    const high = b.value ? Math.max(2, (b.value / max) * room) : 0, mid = slot * (i + 0.5);
    if (b.value) shapes.push({ t: "rect", x: mid - thick / 2, y: base - high, w: thick, h: high, fill: b.quiet ? CHART.quiet : CHART.bar, end: "top", r: Math.min(size / 3, thick / 2, high), tip: `${b.label}: ${number(b.value)}` }, { t: "text", x: mid, y: base - high - size * 0.5, size, bold: true, fill: CHART.ink, anchor: "middle", text: number(b.value) });
    shapes.push({ t: "text", x: mid, y: base + size * 1.3, size: small, fill: CHART.soft, anchor: "middle", text: b.label });
    if (b.under) shapes.push({ t: "text", x: mid, y: base + size * 2.6, size: small, fill: CHART.soft, anchor: "middle", text: b.under });
  });
  shapes.push({ t: "rect", x: 0, y: base, w, h: size / 12, fill: CHART.rule });
  return { shapes, h: tall };
}

export const POSTER = { w: 1080, h: 1350, x: 76, foot: 118 };
/** One picture for social media: a heading, the main numbers or one number, and a chart. The logo is added where it is drawn. */
export function posterShapes(f: Figures, id: string): Shape[] | null {
  const chart = f.charts.find((c) => c.id === id);
  if (!chart) return null;
  const { w, h, x, foot } = POSTER, wide = w - 2 * x, lead = id === "committees";
  const out: Shape[] = [{ t: "rect", x: 0, y: 0, w, h, fill: "#FFFFFF" }, { t: "rect", x: 0, y: 0, w, h: 18, fill: "#1B355E" }];
  const say = (text: string, y: number, size: number, bold = false, fill = CHART.ink, at = x) => out.push({ t: "text", x: at, y, size, bold, fill, text });
  const title = lead ? "Our activities" : chart.title;
  say(title, 288, title.length > 28 ? 46 : 56, true);
  say(fit(f.council ? `Term ${f.term}, ${councilShort(f.council)}` : `Term ${f.term}`, 32, wide), 340, 32, false, CHART.soft);
  let top = 400;
  if (lead) {
    const tiles = f.tiles.slice(0, 4), step = wide / 2;
    tiles.forEach((t, i) => { const y = 440 + Math.floor(i / 2) * 150, at = x + (i % 2) * step; say(t.value, y, 76, true, "#106E5B", at); say(fit(t.label, 24, step - 20), y + 40, 24, false, CHART.soft, at); });
    top = 440 + Math.ceil(tiles.length / 2) * 150;
    say("By standing committee", top, 32, true);
    top += 30;
  }
  const size = 27, room = h - foot - 70 - top, high = chart.kind === "columns" ? 700 : chart.bars.length * size * 2.3, k = Math.min(1, room / high);
  const { shapes } = drawChart(chart, wide / k, chart.kind === "columns" ? 26 : size, 700);
  for (const s of shapes) out.push(s.t === "rect" ? { ...s, x: x + s.x * k, y: top + s.y * k, w: s.w * k, h: s.h * k } : { ...s, x: x + s.x * k, y: top + s.y * k, size: s.size * k });
  if (chart.note) say(fit(chart.note, 21, wide), h - foot - 30, 21, false, CHART.soft);
  out.push({ t: "rect", x: 0, y: h - foot, w, h: foot, fill: "#106E5B" });
  out.push({ t: "text", x: w - x, y: h - foot + 54, size: 27, bold: true, fill: "#FFFFFF", anchor: "end", text: "Medical Students Nationwide" }, { t: "text", x: w - x, y: h - foot + 90, size: 23, fill: "#FFFFFF", anchor: "end", text: "msapakistan.org" });
  return out;
}
