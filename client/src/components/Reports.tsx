import { useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { showPartialDate } from "@shared/councilProfile";
import { REPORT_KEYS, reportType, STANDING, type ReportKey, type Standing } from "@shared/reports";
import type { AppRouter } from "../../../server/routers";
import { FilePick } from "@/components/Departures";
import { Field, primary, selectClass } from "@/components/registry/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Home = inferRouterOutputs<AppRouter>["bylawReports"]["home"];
type Mine = Home["mine"][number];
const soft = "text-[#5D7086]", card = "rounded-xl border border-[#D9E4E1] bg-white p-5";
const TONE: Record<Standing, string> = { sent: "bg-emerald-100 text-emerald-900", draft: "bg-slate-200 text-slate-800", back: "bg-amber-100 text-amber-900", open: "bg-sky-100 text-sky-900", late: "bg-red-100 text-red-900" };
const fromServer = (e: { message: string }) => { toast.error(e.message); };

export function Reports() {
  const query = trpc.bylawReports.home.useQuery(undefined, { retry: false });
  const [write, setWrite] = useState<Mine | null>(null), [read, setRead] = useState<number | null>(null);
  const d = query.data;
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  return (
    <div className="space-y-5 text-sm text-[#1B355E]">
      {d.desk && <MyReports home={d} onWrite={setWrite} onRead={setRead} />}
      {d.overdue && <Overdue list={d.overdue} />}
      <HandedIn home={d} onRead={setRead} />
      {write && <WriteReport key={`${write.type}${write.period}`} item={write} onClose={() => setWrite(null)} />}
      {read !== null && <ReadReport id={read} onClose={() => setRead(null)} />}
    </div>
  );
}

function MyReports({ home, onWrite, onRead }: { home: Home; onWrite: (m: Mine) => void; onRead: (id: number) => void }) {
  const order: Standing[] = ["late", "back", "draft", "open"], open = home.mine.filter((m) => m.state !== "sent").sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || (a.due ?? "9").localeCompare(b.due ?? "9")), done = home.mine.filter((m) => m.state === "sent");
  const when = (m: Mine) => (m.due ? `Due ${showPartialDate(m.due)}` : home.nga ? "" : `Due ${reportType(m.type).days} days before the NGA. Its date is not set yet.`);
  return (
    <section className={card}>
      <h2 className="text-base font-bold">{home.desk!.council ? "Your council's reports" : "Your reports"}</h2>
      <p className={soft}>{home.desk!.title}</p>
      {!open.length && <p className="pt-3">Everything is handed in.</p>}
      <ul className="divide-y divide-[#E7EFEC]">{open.map((m) => (
        <li key={m.type + m.period} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0"><p className="break-words font-semibold">{reportType(m.type).label}</p><p className={soft}>{m.label}. {when(m)}</p>{m.back && <p className="break-words text-amber-900">To correct: {m.back}</p>}</div>
          <div className="flex items-center gap-2"><Badge className={TONE[m.state]}>{STANDING[m.state]}</Badge><Button size="sm" className={m.running ? "" : primary} variant={m.running ? "outline" : "default"} aria-label={`Write ${reportType(m.type).label}, ${m.label}`} onClick={() => onWrite(m)}>{m.id ? "Continue" : "Write"}</Button></div>
        </li>))}</ul>
      {done.length > 0 && <p className={`pt-3 ${soft}`}>Handed in: {done.map((m, i) => <span key={m.type + m.period}>{i > 0 && ", "}<button className="font-semibold text-[#106E5B] underline" onClick={() => onRead(m.id!)}>{reportType(m.type).label}, {m.label}</button></span>)}</p>}
    </section>
  );
}

function Overdue({ list }: { list: NonNullable<Home["overdue"]> }) {
  const [who, setWho] = useState<"" | "council" | "official">(""), [all, setAll] = useState(false);
  const shown = list.filter((x) => !who || (who === "council") === x.council), risk = list.filter((x) => x.atRisk).length;
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">Overdue reports</h2>{list.length > 0 && <select aria-label="Show overdue reports of" className={`${selectClass} sm:w-44`} value={who} onChange={(e) => setWho(e.target.value as typeof who)}><option value="">Everyone</option><option value="council">Local councils</option><option value="official">National officials</option></select>}</div>
      {risk > 0 && <p className="text-red-800">{risk === 1 ? "One council has" : `${risk} councils have`} missed three membership reports in a row and can lose voting rights (Annex 2.6). The portal does not take the vote away by itself.</p>}
      {!shown.length ? <p className={`pt-2 ${soft}`}>Nothing is overdue.</p> : <ul className="divide-y divide-[#E7EFEC]">{(all ? shown : shown.slice(0, 10)).map((x) => <li key={x.owner} className="py-2"><p className="break-words"><strong>{x.title}</strong>{x.atRisk && <Badge className="ml-2 bg-red-100 text-red-900">Voting rights at risk</Badge>}</p>{REPORT_KEYS.filter((k) => x.late.some((l) => l.type === k)).map((k) => <p key={k} className={`break-words ${soft}`}>{reportType(k).label}: {x.late.filter((l) => l.type === k).map((l) => `${l.label}, due ${showPartialDate(l.due)}`).join("; ")}</p>)}</li>)}</ul>}
      {shown.length > 10 && <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${shown.length}`}</Button>}
    </section>
  );
}

function HandedIn({ home, onRead }: { home: Home; onRead: (id: number) => void }) {
  const [type, setType] = useState<"" | ReportKey>(""), [term, setTerm] = useState(""), [who, setWho] = useState(""), [find, setFind] = useState("");
  const terms = Array.from(new Set(home.sent.map((r) => r.term))).sort().reverse(), writers = Array.from(new Set(home.sent.map((r) => r.title))).sort(), q = find.trim().toLowerCase();
  const list = home.sent.filter((r) => (!type || r.type === type) && (!term || r.term === term) && (!who || r.title === who) && `${r.title} ${r.by} ${r.label} ${reportType(r.type).label}`.toLowerCase().includes(q));
  return (
    <section className={card}>
      <h2 className="text-base font-bold">Handed in</h2>
      {home.sent.length > 0 && <div className="grid gap-2 pt-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input aria-label="Search reports" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} />
        <select aria-label="Kind of report" className={selectClass} value={type} onChange={(e) => setType(e.target.value as typeof type)}><option value="">All reports</option>{REPORT_KEYS.map((k) => <option key={k} value={k}>{reportType(k).label}</option>)}</select>
        <select aria-label="Term" className={selectClass} value={term} onChange={(e) => setTerm(e.target.value)}><option value="">All terms</option>{terms.map((t) => <option key={t}>{t}</option>)}</select>
        <select aria-label="Council or position" className={selectClass} value={who} onChange={(e) => setWho(e.target.value)}><option value="">All councils and positions</option>{writers.map((w) => <option key={w}>{w}</option>)}</select>
      </div>}
      {!list.length && <p className={`pt-2 ${soft}`}>{home.sent.length ? "No report matches." : "No report has been handed in yet."}</p>}
      <ul className="divide-y divide-[#E7EFEC]">{list.slice(0, 200).map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words font-semibold">{reportType(r.type).label}, {r.label}</p><p className={`break-words ${soft}`}>{r.title}, {r.by}. Handed in {showPartialDate(r.sentOn)}{r.late && ", after the deadline"}.</p></div><Button size="sm" variant="outline" aria-label={`Read ${reportType(r.type).label}, ${r.label}, ${r.title}`} onClick={() => onRead(r.id)}>Read</Button></li>)}</ul>
    </section>
  );
}

const Figures = ({ rows }: { rows: Array<[string, string]> }) => rows.length ? <dl className="grid gap-2 sm:grid-cols-2">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 rounded-lg bg-[#F3F8F6] px-3 py-2"><dt>{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl> : null;

function WriteReport({ item, onClose }: { item: Mine; onClose: () => void }) {
  const q = trpc.bylawReports.open.useQuery({ type: item.type, period: item.period }, { retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
  const t = reportType(item.type);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{t.label}</DialogTitle><DialogDescription>{item.label}. {t.rule}.</DialogDescription></DialogHeader>
        {q.error ? <p role="alert" className="text-red-700">{q.error.message}</p> : q.data ? <WriteForm item={item} data={q.data} onClose={onClose} /> : <div className="h-64 animate-pulse rounded-xl bg-[#F3F8F6]" />}
      </DialogContent>
    </Dialog>
  );
}

function WriteForm({ item, data, onClose }: { item: Mine; data: inferRouterOutputs<AppRouter>["bylawReports"]["open"]; onClose: () => void }) {
  const utils = trpc.useUtils(), t = reportType(item.type);
  const [text, setText] = useState<Record<string, string>>(data.text), [files, setFiles] = useState<Array<{ name: string; data: string }>>([]), [drop, setDrop] = useState<number[]>([]), [error, setError] = useState("");
  const save = trpc.bylawReports.save.useMutation({ onSuccess: (_, v) => { toast.success(v.send ? "Report handed in." : "Draft saved."); void utils.bylawReports.invalidate(); void utils.admin.attention.invalidate(); onClose(); }, onError: (e) => setError(e.message) });
  const go = (send: boolean) => { setError(""); save.mutate({ type: item.type, period: item.period, text, files, drop, send }); };
  const early = item.running && t.every !== "term";
  return (
    <form className="grid gap-4 text-sm text-[#1B355E]" onSubmit={(e) => { e.preventDefault(); go(true); }}>
      <Figures rows={data.figures} />
      {t.sections.map((s) => <Field key={s.id} id={`rp-${s.id}`} label={s.label}><Textarea id={`rp-${s.id}`} rows={4} maxLength={10_000} placeholder={s.hint} value={text[s.id] ?? ""} onChange={(e) => setText({ ...text, [s.id]: e.target.value })} /></Field>)}
      {data.files.some((_, i) => !drop.includes(i)) && <ul className="space-y-1">{data.files.map((f, i) => !drop.includes(i) && <li key={i} className="flex items-center justify-between gap-2"><span className="min-w-0 break-all">{f}</span><Button type="button" size="sm" variant="ghost" onClick={() => setDrop([...drop, i])}>Remove</Button></li>)}</ul>}
      <FilePick id="rp-files" files={files} onFiles={setFiles} />
      {early && <p className={soft}>This period is still running. Save a draft now and hand the report in when it has ended.</p>}
      {!data.sends && <p className={soft}>Save your draft. Your council's President or Coordinator hands it in.</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">{!early && data.sends && <Button type="submit" className={primary} disabled={save.isPending}>Hand in</Button>}<Button type="button" variant="outline" disabled={save.isPending} onClick={() => go(false)}>Save draft</Button><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button></div>
    </form>
  );
}

function ReadReport({ id, onClose }: { id: number; onClose: () => void }) {
  const utils = trpc.useUtils(), q = trpc.bylawReports.read.useQuery({ id }, { retry: false }), r = q.data, [note, setNote] = useState("");
  const back = trpc.bylawReports.sendBack.useMutation({ onSuccess: () => { toast.success("Sent back to its writer."); void utils.bylawReports.invalidate(); onClose(); }, onError: fromServer });
  const show = async (read: () => Promise<string>) => { try { await openDataUrl(read); } catch (e) { toast.error((e as Error).message); } };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{r ? `${reportType(r.type).label}, ${r.label}` : "Report"}</DialogTitle><DialogDescription>{r ? `${r.title}. Written by ${r.by}.` : "Opening"}</DialogDescription></DialogHeader>
        {q.error && <p role="alert" className="text-red-700">{q.error.message}</p>}
        {r && <div className="space-y-4 text-sm text-[#1B355E]">
          <Button size="sm" variant="outline" onClick={() => void show(() => utils.client.bylawReports.pdf.mutate({ id }))}>Open as PDF</Button>
          <Figures rows={r.figures} />
          {reportType(r.type).sections.map((s) => <section key={s.id}><h3 className="font-bold">{s.label}</h3><p className="whitespace-pre-line break-words">{r.text[s.id] || "Nothing to report."}</p></section>)}
          {r.files.length > 0 && <p className="flex flex-wrap gap-x-4">{r.files.map((n, i) => <button key={i} className="break-all font-semibold text-[#106E5B] underline" onClick={() => void show(() => utils.client.bylawReports.file.mutate({ id, index: i }))}>{n}</button>)}</p>}
          <ol className={`space-y-1 border-l-2 border-[#B9D8CF] pl-3 ${soft}`}>{r.log.map((l, i) => <li key={i} className="break-words">{showPartialDate(l.at.slice(0, 10))}, {l.by}: {l.what}</li>)}</ol>
          {r.mayReturn && <form className="space-y-2 border-t border-[#E7EFEC] pt-4" onSubmit={(e) => { e.preventDefault(); back.mutate({ id, note }); }}><Field id="rp-back" label="Send back for a correction"><Textarea id="rp-back" rows={2} maxLength={1000} placeholder="What has to be corrected" value={note} onChange={(e) => setNote(e.target.value)} /></Field><Button type="submit" size="sm" variant="outline" disabled={back.isPending || note.trim().length < 5}>Send back</Button></form>}
        </div>}
      </DialogContent>
    </Dialog>
  );
}
