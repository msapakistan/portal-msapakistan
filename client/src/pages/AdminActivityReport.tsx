import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Download, FileText } from "lucide-react";
import { toast } from "sonner";
import { activityFigures, councilShort, drawChart, POSTER, posterShapes, type Chart, type Shape } from "@shared/activityReport";
import { LOGO_BOX, LOGO_PATHS } from "@shared/letterArt";
import { PageHeader } from "@/components/PageHeader";
import { TermStory } from "@/components/TermStory";
import { Choose, CouncilSelect, councilsOf, termsOf } from "@/components/TermCouncil";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { download, openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

const PICTURES: Array<[string, string]> = [["committees", "Overview"], ["months", "By month"], ["councils", "Local councils"], ["levels", "Levels"], ["sdgs", "Development goals"], ["terms", "Terms compared"]];
const LOGO = [{ x: POSTER.x, y: 62, w: 320, white: false }, { x: POSTER.x, y: POSTER.h - POSTER.foot + 30, w: 134, white: true }];

const outline = (s: Extract<Shape, { t: "rect" }>) => {
  const r = Math.min(s.r ?? 0, s.w, s.h), [a, b, c, d] = [s.x, s.y, s.x + s.w, s.y + s.h];
  if (s.end === "right") return `M${a} ${b}H${c - r}Q${c} ${b} ${c} ${b + r}V${d - r}Q${c} ${d} ${c - r} ${d}H${a}Z`;
  if (s.end === "top") return `M${a} ${d}V${b + r}Q${a} ${b} ${a + r} ${b}H${c - r}Q${c} ${b} ${c} ${b + r}V${d}Z`;
  return `M${a} ${b}H${c}V${d}H${a}Z`;
};
const Drawn = ({ shapes }: { shapes: Shape[] }) => <>{shapes.map((s, i) => s.t === "rect" ? <path key={i} d={outline(s)} fill={s.fill}>{s.tip && <title>{s.tip}</title>}</path> : <text key={i} x={s.x} y={s.y} fontSize={s.size} fontWeight={s.bold ? 700 : 400} fill={s.fill} textAnchor={s.anchor}>{s.text}</text>)}</>;

async function savePicture(shapes: Shape[], name: string) {
  await Promise.all([document.fonts.load("400 30px Montserrat"), document.fonts.load("700 30px Montserrat")]);
  const canvas = document.createElement("canvas");
  canvas.width = POSTER.w * 2;
  canvas.height = POSTER.h * 2;
  const g = canvas.getContext("2d")!;
  g.scale(2, 2);
  for (const s of shapes) {
    g.fillStyle = s.fill;
    if (s.t === "rect") g.fill(new Path2D(outline(s)));
    else { g.font = `${s.bold ? 700 : 400} ${s.size}px Montserrat, sans-serif`; g.textAlign = s.anchor === "middle" ? "center" : s.anchor ?? "start"; g.fillText(s.text, s.x, s.y); }
  }
  for (const l of LOGO) {
    g.save();
    g.translate(l.x, l.y);
    g.scale(l.w / LOGO_BOX.w, l.w / LOGO_BOX.w);
    g.translate(-LOGO_BOX.x, -LOGO_BOX.y);
    for (const [colour, p] of LOGO_PATHS) { g.fillStyle = l.white ? "#FFFFFF" : colour; g.fill(new Path2D(p)); }
    g.restore();
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("The picture could not be made in this browser.");
  download(blob, "image/png", name);
}

/** The activity report of a term: figures, charts, pictures for social media and the PDF. */
export default function AdminActivityReport() {
  const query = trpc.admin.activities.report.rows.useQuery(), utils = trpc.useUtils();
  const [picked, setPicked] = useState(""), [council, setCouncil] = useState(""), [list, setList] = useState(true), [busy, setBusy] = useState(false);
  const rows = query.data?.rows ?? [], terms = useMemo(() => termsOf([...rows.map((r) => r.term), ...(query.data?.written ?? [])]), [rows, query.data]), councils = useMemo(() => councilsOf(rows.flatMap((r) => r.councils)), [rows]);
  // The running term, or the newest one that has activities.
  const term = picked || (query.data && terms.includes(query.data.now) ? query.data.now : terms[0]) || "";
  const f = useMemo(() => activityFigures(rows, term, council), [rows, term, council]);
  const pdf = async () => { setBusy(true); try { await openDataUrl(() => utils.admin.activities.report.pdf.fetch({ term, council, list }, { staleTime: 0 })); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const file = (id: string) => `msap-${term}${council ? `-${councilShort(council)}` : ""}-${id}.png`.replace(/[^\w.-]+/g, "-").toLowerCase();

  return (
    <div className="space-y-6 py-6">
      <PageHeader title="Activity report" description="What a term achieved, in numbers, charts and pictures ready to share." action={<Button disabled={(!f.rows.length && !query.data?.written.includes(term)) || busy} className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => void pdf()}><FileText className="mr-1 h-4 w-4" aria-hidden /> {busy ? "Preparing" : "Open PDF report"}</Button>} />
      <div className="flex flex-wrap items-center gap-2">
        <Choose label="Term" all={null} value={term} onChange={setPicked} options={terms.map((t) => [t, t])} />
        <CouncilSelect councils={councils} value={council} onChange={setCouncil} />
        <label className="ml-1 flex items-center gap-2 text-sm text-[#1B355E]"><input type="checkbox" className="h-4 w-4 accent-[#138A73]" checked={list} onChange={(e) => setList(e.target.checked)} /> List every activity in the PDF</label>
      </div>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {query.data && !f.rows.length && <div className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{term ? "No completed activity here for this term." : "Add or import activities first."} <Link href="/admin/activities" className="font-semibold text-[#106E5B] underline">Open Activities</Link></div>}
      {f.rows.length > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#D9E4E1] bg-[#D9E4E1] lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
            {f.tiles.map((t) => <div key={t.label} className="flex flex-col-reverse justify-end bg-white p-4"><dt className="text-sm text-[#5D7086]">{t.label}</dt><dd className="text-3xl font-bold text-[#1B355E]">{t.value}</dd></div>)}
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">{f.charts.map((c) => <ChartCard key={c.id} chart={c} />)}</div>
          {f.left.length > 0 && <ul className="space-y-1 text-sm text-[#5D7086]">{f.left.map((l) => <li key={l}>{l}</li>)}</ul>}
        </>
      )}
      {query.data && term && <>
          <Introduction key={`${term}|${council}`} term={term} council={council} />
          <TermStory key={`story ${term}|${council}`} term={term} council={council} figures={f} />
      </>}
      {f.rows.length > 0 && (
        <>
          <section className="space-y-3">
            <div><h2 className="text-lg font-bold text-[#1B355E]">Pictures to share</h2><p className="text-sm text-[#5D7086]">Made from the same numbers, sized for Instagram and Facebook posts.</p></div>
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
              {PICTURES.map(([id, label]) => { const shapes = posterShapes(f, id); return shapes && (
                <li key={id} className="overflow-hidden rounded-xl border border-[#D9E4E1] bg-white">
                  <svg viewBox={`0 0 ${POSTER.w} ${POSTER.h}`} role="img" aria-label={`${label}, term ${term}`} className="block w-full" fontFamily="Montserrat, sans-serif">
                    <Drawn shapes={shapes} />
                    {LOGO.map((l, i) => <g key={i} transform={`translate(${l.x} ${l.y}) scale(${l.w / LOGO_BOX.w}) translate(${-LOGO_BOX.x} ${-LOGO_BOX.y})`}>{LOGO_PATHS.map(([colour, p], n) => <path key={n} d={p} fill={l.white ? "#FFFFFF" : colour} />)}</g>)}
                  </svg>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7EFEC] p-3 text-sm"><span className="font-semibold text-[#1B355E]">{label}</span><Button size="sm" variant="outline" aria-label={`Download ${label}`} onClick={() => void savePicture(shapes, file(id)).catch((e: Error) => toast.error(e.message))}><Download className="mr-1 h-4 w-4" aria-hidden /> Download</Button></div>
                </li>); })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function ChartCard({ chart }: { chart: Chart }) {
  const [table, setTable] = useState(false), { shapes, h } = drawChart(chart, 520, 13, 230);
  return (
    <section className="rounded-xl border border-[#D9E4E1] bg-white p-4">
      <div className="mb-3 flex items-start justify-between gap-3"><h2 className="font-bold text-[#1B355E]">{chart.title}</h2><button type="button" className="shrink-0 text-sm font-semibold text-[#106E5B] underline-offset-2 hover:underline" onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</button></div>
      {table
        ? <table className="w-full text-sm"><tbody>{chart.bars.map((b, i) => <tr key={i} className="border-b border-[#E7EFEC]"><th scope="row" className="py-1.5 text-left font-normal">{b.label}</th><td className="text-right font-semibold tabular-nums">{b.value}</td></tr>)}</tbody></table>
        : <svg viewBox={`0 0 520 ${h}`} role="img" aria-label={`${chart.title}: ${chart.bars.map((b) => `${b.label} ${b.value}`).join(", ")}`} className="block w-full" fontFamily="Montserrat, sans-serif"><Drawn shapes={shapes} /></svg>}
      {chart.note && <p className="mt-2 text-xs text-[#5D7086]">{chart.note}</p>}
    </section>
  );
}

function Introduction({ term, council }: { term: string; council: string }) {
  const utils = trpc.useUtils(), note = trpc.admin.activities.report.note.useQuery({ term, council }), [text, setText] = useState<string | null>(null);
  const save = trpc.admin.activities.report.saveNote.useMutation({ onSuccess: async () => { await utils.admin.activities.report.note.invalidate(); setText(null); toast.success("Saved. It is in the PDF report."); }, onError: (e) => toast.error(e.message) });
  const saved = note.data?.text ?? "";
  useEffect(() => setText(null), [term, council]);
  return (
    <section className="space-y-2">
      <label htmlFor="intro" className="block text-lg font-bold text-[#1B355E]">Introduction for the PDF</label>
      <Textarea id="intro" rows={5} maxLength={6000} className="bg-white" placeholder="A few lines about the term: what went well, what changed, who to thank." value={text ?? saved} onChange={(e) => setText(e.target.value)} />
      <div className="flex items-center gap-3"><Button variant="outline" disabled={text === null || text.trim() === saved || save.isPending} onClick={() => save.mutate({ term, council, text: text ?? "" })}>Save introduction</Button>{note.data && <span className="text-sm text-[#5D7086]">Last saved by {note.data.by}</span>}</div>
    </section>
  );
}
