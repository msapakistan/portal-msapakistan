import { Fragment, useMemo, useState } from "react";
import { Download, History, PenLine, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import maze from "@/assets/msap/motion-and-debate-maze.png";
import { BOOKS, carried, CLAUSE_PICTURES, compare, KIND_DONE, KINDS, levelsOf, maySuspend, nextPlace, PROPOSERS, proposalInput, readClause, readRow, TABLES, under, type Book, type Kind, type Level } from "@shared/bylaws";
import { showPartialDate } from "@shared/councilProfile";
import type { AppRouter } from "../../../server/routers";
import { Field, primary, selectClass } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Home = inferRouterOutputs<AppRouter>["bylaws"]["book"];
type Clause = Home["clauses"][number];
type Change = Home["changes"][number];
const PICTURES: Record<string, string> = { "motion-and-debate-maze.png": maze };
const soft = "text-[#5D7086]", card = "rounded-xl border border-[#D9E4E1] bg-white";
const STATE = { asked: ["Waiting for the other council", "bg-sky-100 text-sky-900"], declined: ["Declined by the council", "bg-slate-200 text-slate-800"], proposed: ["Waiting for the vote", "bg-amber-100 text-amber-900"], passed: ["Passed", "bg-emerald-100 text-emerald-900"], failed: ["Did not pass", "bg-slate-200 text-slate-800"], withdrawn: ["Withdrawn", "bg-slate-200 text-slate-800"] } as const;
const chapterOf = (c: Pick<Clause, "book" | "no">) => `${c.book}${c.no.split(".")[0]}`;
const sentence = (s: string) => (s === s.toUpperCase() && !/^\W*$/.test(s) ? s.charAt(0) + s.slice(1).toLowerCase().replace(/\b(nga|ebtos)\b/g, (w) => w === "nga" ? "NGA" : "EBTOs") : s);

/** Size and weight by level: number, then text. */
const LOOK: Record<Level, [string, string]> = {
  article: ["text-xl font-extrabold sm:text-2xl", "text-xl font-extrabold sm:text-2xl"],
  section: ["text-base font-bold text-[#106E5B] sm:text-lg", "text-base font-bold sm:text-lg"],
  subsection: ["text-[15px] font-semibold text-[#106E5B]", "text-[15px] font-semibold"],
  text: ["pt-px text-sm font-semibold text-[#106E5B]", "text-[15px] leading-relaxed text-[#23344E]"],
};
function ClauseText({ c, level }: { c: Clause; level: Level }) {
  const Title = level === "article" ? "h2" : level === "section" ? "h3" : "h4";
  const row = readRow(c);
  if (row) return <div className="grid gap-x-4 gap-y-1 text-[15px] leading-relaxed text-[#23344E] sm:grid-cols-[minmax(0,1fr)_9.75rem_9.75rem]">
    <div className={`min-w-0 break-words ${!row.cells && !row.rest.length ? "sm:col-span-3" : "font-medium text-[#1B355E]"}`}>{row.title}{row.cells && row.rest.map((r, i) => <p key={i} className={`font-normal ${soft}`}>{r}</p>)}</div>
    {row.cells ? row.cells.map((v, i) => <div key={i} className={v ? "" : "hidden sm:block"}><span className={`mr-1.5 sm:sr-only ${soft}`}>{TABLES[row.table].columns[i]}:</span>{v}</div>) : row.rest.length > 0 && <div className="sm:col-span-2">{row.rest.map((r, i) => <p key={i}>{r}</p>)}</div>}
  </div>;
  if (level !== "text") return <Title className={`break-words ${LOOK[level][1]}`}>{level === "article" ? sentence(c.text) : c.text.replace(/\s*:\s*$/, "")}</Title>;
  return <div className={`space-y-1 break-words ${LOOK.text[1]}`}>{readClause(c.text).map((l, i) => l.label
    ? <div key={i} className={`flex gap-2 ${l.depth ? "pl-7" : ""}`}><span className={`shrink-0 ${l.kind === "term" ? "w-20 font-semibold text-[#1B355E]" : "min-w-6 font-medium text-[#106E5B]"}`}>{l.label}</span><span className="min-w-0">{l.text}</span></div>
    : <p key={i} className={l.kind === "lead" ? "font-semibold text-[#1B355E]" : ""}>{l.text}</p>)}</div>;
}

const useAct = () => {
  const utils = trpc.useUtils();
  return (words: string | ((r: never) => string), then?: () => void) => ({ onSuccess: (r: unknown) => { toast.success(typeof words === "string" ? words : words(r as never)); void utils.bylaws.invalidate(); then?.(); }, onError: (e: { message: string }) => { toast.error(e.message); } });
};

/** The Constitution and Bylaws to read and search, with the changes; officials of the NGA also record motions here. */
export function BylawsBook() {
  const [on, setOn] = useState<string | null>(null), query = trpc.bylaws.book.useQuery({ on }, { retry: false, placeholderData: (old) => old }), utils = trpc.useUtils();
  const [tab, setTab] = useState<Book | "changes">(() => (new URLSearchParams(window.location.search).get("tab") === "changes" ? "changes" : "B")), [chapter, setChapter] = useState("B1"), [text, setText] = useState(""), [edit, setEdit] = useState<{ clause: Clause; kind: Kind; no?: string } | null>(null), [past, setPast] = useState<Clause | null>(null), [busy, setBusy] = useState(false);
  const d = query.data;
  const chapters = useMemo(() => (d?.clauses ?? []).filter((c) => !c.no.includes(".")), [d]);
  const levels = useMemo(() => levelsOf(d?.clauses ?? []), [d]);
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-96 animate-pulse rounded-xl bg-white" />;
  const find = text.trim().toLowerCase(), asNumber = /^§?\s*[\d.]+$/.test(find) ? find.replace(/[§\s]/g, "").replace(/\.$/, "") : null;
  const hits = find.length >= 2 || asNumber ? d.clauses.filter((c) => (asNumber ? c.no === asNumber || c.no.startsWith(`${asNumber}.`) : c.text.toLowerCase().includes(find))) : null;
  const shown = hits ? hits.slice(0, 100) : d.clauses.filter((c) => chapterOf(c) === chapter);
  const waiting = d.changes.filter((c) => c.state === "proposed" || c.state === "asked").length, proposes = d.may.work || Boolean(d.may.council && d.may.permanent);
  const now = d.on === d.today;
  const open = (t: typeof tab) => { setTab(t); setText(""); if (t !== "changes") setChapter(chapters.find((c) => c.book === t)?.id ?? ""); };
  const pdf = async () => { setBusy(true); try { await openDataUrl(() => utils.bylaws.pdf.fetch({ on }, { staleTime: 0 })); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const at = tab === "changes" ? undefined : chapters.find((c) => c.id === chapter);
  const add = (parent: string | null) => { const place = tab === "changes" ? null : nextPlace(d.clauses, tab, parent); if (place) setEdit({ clause: place.after, kind: "add", no: place.no }); };
  const line = (c: Clause, i: number) => {
    const row = readRow(c), before = i > 0 ? readRow(shown[i - 1]) : null, head = row && before?.table !== row.table ? TABLES[row.table] : null;
    const level = levels.get(c.id) ?? "text", heading = level === "article", changed = d.changes.filter((x) => x.clause === c.id && x.kind !== "add" && x.state === "passed" || (x.kind === "add" && c.id === `n${x.id}`)), paused = d.suspended.find((s) => s.clause === c.id);
    const actions = now && (proposes || d.may.council || d.may.correct);
    return (<Fragment key={c.id}>
      {head && <li aria-hidden className="hidden gap-x-4 bg-[#E7F4F0] px-5 py-2 font-semibold sm:flex"><span className="w-16 shrink-0">No.</span><div className="grid min-w-0 flex-1 gap-x-4 sm:grid-cols-[minmax(0,1fr)_9.75rem_9.75rem]"><span>{head.first}</span>{head.columns.map((name) => <span key={name}>{name}</span>)}</div>{actions && <span className={proposes ? "w-[8.9rem] shrink-0" : "w-[5.5rem] shrink-0"} />}</li>}
      <li className={`group flex flex-wrap gap-x-4 gap-y-1 px-4 py-3 sm:flex-nowrap sm:px-5 ${level === "section" ? "bg-[#F3F8F6]" : ""}`}>
        <span className={`w-16 shrink-0 tabular-nums ${LOOK[level][0]}`}>{c.no}</span>
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          {hits && <p className={`text-xs ${soft}`}>{BOOKS[c.book]}, {sentence(chapters.find((x) => x.id === chapterOf(c))?.text ?? "")}</p>}
          <ClauseText c={c} level={level} />
          {CLAUSE_PICTURES[c.id] && PICTURES[CLAUSE_PICTURES[c.id].file] && <a href={PICTURES[CLAUSE_PICTURES[c.id].file]} target="_blank" rel="noreferrer" className="mt-3 block"><img src={PICTURES[CLAUSE_PICTURES[c.id].file]} alt={CLAUSE_PICTURES[c.id].alt} className="h-auto w-full max-w-3xl rounded-lg border border-[#D9E4E1] bg-white" /></a>}
          {(paused || changed.length > 0) && <p className="mt-1.5 flex flex-wrap gap-2 text-xs font-semibold">
            {paused && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">Suspended until {showPartialDate(paused.until)}</span>}
            {changed.length > 0 && <button type="button" onClick={() => setPast(c)} className="rounded-full bg-[#E7F4F0] px-2 py-0.5 text-[#106E5B] hover:underline">{changed[0].kind === "add" ? "Added" : "Changed"} {showPartialDate(changed[0].startsOn!)}, see history</button>}
          </p>}
        </div>
        {actions && <Button size="sm" variant="ghost" className="h-8 shrink-0 text-[#106E5B]" aria-label={`Change ${BOOKS[c.book]} ${c.no}`} onClick={() => setEdit({ clause: c, kind: proposes ? "amend" : d.may.council ? "suspend" : "wording" })}><PenLine className="h-4 w-4" aria-hidden /> Change</Button>}
        {now && proposes && <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-red-700" aria-label={`Remove ${BOOKS[c.book]} ${c.no}`} title={heading ? "Remove this article" : "Remove this paragraph"} onClick={() => setEdit({ clause: c, kind: "remove" })}><Trash2 className="h-4 w-4" aria-hidden /></Button>}
      </li>
    </Fragment>);
  };
  return (
    <div className="space-y-4 text-sm text-[#1B355E]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Parts" className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-[#D9E4E1] bg-white p-1">
          {([...Object.entries(BOOKS).sort(([a], [b]) => "BCA".indexOf(a) - "BCA".indexOf(b)), ["changes", waiting ? `Changes (${waiting} open)` : "Changes"]] as Array<[typeof tab, string]>).map(([t, label]) => <button key={t} role="tab" aria-selected={tab === t && !hits} onClick={() => open(t)} className={`whitespace-nowrap rounded-md px-3 py-1.5 font-semibold ${tab === t && !hits ? "bg-[#138A73] text-white" : "hover:bg-[#F3F8F6]"}`}>{label}</button>)}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-72"><Search className={`absolute left-3 top-2.5 h-4 w-4 ${soft}`} aria-hidden /><Input aria-label="Search the text or a number" placeholder="Search words or a number" className="bg-white pl-9" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <Button variant="outline" disabled={busy} onClick={() => void pdf()}><Download className="h-4 w-4" aria-hidden /> {busy ? "Preparing" : "PDF"}</Button>
        </div>
      </div>
      {!now && <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-4 py-2 text-amber-900">This is the text as it stood on {showPartialDate(d.on)}.<Button size="sm" variant="outline" onClick={() => setOn(null)}>Show today&apos;s text</Button></p>}
      {hits ? (
        <section className="space-y-2"><p className={soft} role="status">{hits.length === 0 ? "Nothing found." : `${hits.length} paragraph${hits.length === 1 ? "" : "s"} found${hits.length > 100 ? ", showing the first 100" : ""}.`}</p>{hits.length > 0 && <ul className={`${card} divide-y divide-[#E7EFEC]`}>{shown.map(line)}</ul>}</section>
      ) : tab === "changes" ? <Changes d={d} onDay={(day) => { setOn(day); open("B"); }} /> : (
        <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
          <nav aria-label="Articles" className="hidden lg:block"><ol className="sticky top-20 max-h-[calc(100vh-6rem)] space-y-0.5 overflow-y-auto pr-1">{chapters.filter((c) => c.book === tab).map((c) => <li key={c.id}><button type="button" aria-current={chapter === c.id} onClick={() => setChapter(c.id)} className={`flex w-full gap-2 rounded-md px-3 py-1.5 text-left ${chapter === c.id ? "bg-[#E7F4F0] font-bold text-[#106E5B]" : "hover:bg-white"}`}><span className="w-5 shrink-0 tabular-nums">{c.no}</span><span>{sentence(c.text)}</span></button></li>)}</ol></nav>
          <select aria-label="Article" className={`${selectClass} lg:hidden`} value={chapter} onChange={(e) => setChapter(e.target.value)}>{chapters.filter((c) => c.book === tab).map((c) => <option key={c.id} value={c.id}>{c.no}. {sentence(c.text)}</option>)}</select>
          <div className="min-w-0 space-y-3">
            {now && proposes && <div className="flex flex-wrap gap-2"><Button size="sm" className={primary} onClick={() => add(null)}><Plus className="h-4 w-4" aria-hidden /> Add article</Button>{at && <Button size="sm" variant="outline" className="bg-white" onClick={() => add(at.no)}><Plus className="h-4 w-4" aria-hidden /> Add paragraph to {at.no}</Button>}{at && <Button size="sm" variant="outline" className="bg-white text-red-700" onClick={() => setEdit({ clause: at, kind: "remove" })}><Trash2 className="h-4 w-4" aria-hidden /> Remove article {at.no}</Button>}</div>}
            <ul className={`${card} divide-y divide-[#E7EFEC]`}>{shown.map(line)}</ul>
          </div>
        </div>
      )}
      {edit && <EditDialog key={`${edit.clause.id}${edit.kind}${edit.no}`} d={d} clause={edit.clause} first={edit.kind} newNo={edit.no} onClose={() => setEdit(null)} />}
      {past && <Dialog open onOpenChange={(o) => !o && setPast(null)}><DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{BOOKS[past.book]} {past.no}: history</DialogTitle><DialogDescription>Newest first. Words taken out are struck through, words put in are underlined.</DialogDescription></DialogHeader><ul className="space-y-3">{d.changes.filter((c) => c.clause === past.id && c.kind !== "add" || `n${c.id}` === past.id).map((c) => <ChangeCard key={c.id} c={c} d={d} plain />)}</ul></DialogContent></Dialog>}
    </div>
  );
}

const Compared = ({ c }: { c: Pick<Change, "kind" | "no" | "text" | "before" | "also"> }) => {
  const rest = (c.also ?? []).map((p) => `\n${p.no} ${p.text}`).join("");
  const before = c.before ? c.before.text + (c.kind === "remove" ? rest : "") : "", after = c.kind === "remove" ? "" : c.kind === "suspend" ? before : c.text + (c.kind === "add" ? rest : "");
  return <div className="space-y-1 rounded-lg bg-[#F7FAF9] p-3 leading-relaxed text-[#23344E]">{c.before && c.before.no !== c.no && c.kind !== "remove" && <p className="font-semibold">Number: <del className="text-red-800">{c.before.no}</del> <ins className="text-emerald-800">{c.no}</ins></p>}<p className="whitespace-pre-line break-words">{compare(before, after).map((p, i) => p.kind === "same" ? <span key={i}>{p.text}</span> : p.kind === "out" ? <del key={i} className="bg-red-50 px-0.5 text-red-800">{p.text}</del> : <ins key={i} className="bg-emerald-50 px-0.5 text-emerald-800">{p.text}</ins>)}</p></div>;
};

function Changes({ d, onDay }: { d: Home; onDay: (day: string) => void }) {
  const [show, setShow] = useState(""), [day, setDay] = useState("");
  const list = d.changes.filter((c) => !show || (show === "wording" ? c.kind === "wording" : c.state === show));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <select aria-label="Show changes" className={`${selectClass} sm:w-56`} value={show} onChange={(e) => setShow(e.target.value)}><option value="">All changes</option>{(d.may.work || d.may.council) && <><option value="asked">Waiting for the other council</option><option value="proposed">Waiting for the vote</option><option value="declined">Declined by the council</option></>}<option value="passed">Passed</option>{d.may.work && <option value="failed">Did not pass</option>}<option value="wording">Wording corrections</option></select>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (day) onDay(day); }}><Field id="by-day" label="Show the text of a day"><Input id="by-day" type="date" className="bg-white" min="2026-10-25" max={d.today} value={day} onChange={(e) => setDay(e.target.value)} /></Field><Button variant="outline" disabled={!day}>Show</Button></form>
      </div>
      {d.may.work && <p className={soft}>To propose a change, open the article and press Add, Change or Remove. Once two thirds voted in favour, the text changes by itself.</p>}
      {d.may.council && !d.may.work && <p className={soft}>To propose a change, open the article, press Add, Change or Remove, and choose a second council. It goes to the Executive Board and the Supervising Council when that council accepts.</p>}
      {!list.length && <p className={`${card} p-5 ${soft}`}>{d.changes.length ? "No change matches." : "No change has been recorded since the 2026-27 edition."}</p>}
      <ul className="space-y-3">{list.map((c) => <ChangeCard key={`${c.id}-${c.state}-${c.sentOn}-${c.adopted}`} c={c} d={d} />)}</ul>
      <section className={`${card} p-5`}><h2 className="flex items-center gap-2 text-base font-bold"><History className="h-4 w-4" aria-hidden /> Earlier editions</h2><ul className="mt-2 divide-y divide-[#E7EFEC]">{[...d.editions].reverse().map(([on, what]) => <li key={on} className="flex flex-wrap justify-between gap-x-4 py-2"><span>{what}</span><span className={soft}>{showPartialDate(on)}</span></li>)}</ul></section>
    </div>
  );
}

const asked = (r: { waitsFor: string[]; unreached: string[] }) => `Sent to ${r.waitsFor.join(" and ")} to accept.${r.unreached.length ? ` ${r.unreached.join(" and ")} has no President account in the portal yet, so nobody was notified.` : ""}`;
function ChangeCard({ c, d, plain }: { c: Change; d: Home; plain?: boolean }) {
  const act = useAct(), [vote, setVote] = useState(false), [note, setNote] = useState(""), [other, setOther] = useState("");
  const answer = trpc.bylaws.answer.useMutation(act((r: { submitted: boolean; late: boolean }) => (r.submitted ? `Accepted. The proposal went to the Executive Board and the Supervising Council${r.late ? ", less than three weeks before the meeting" : ""}.` : "Your answer was saved."))), askOther = trpc.bylaws.askOther.useMutation(act((r: { waitsFor: string[]; unreached: string[] }) => asked(r)));
  const withdraw = trpc.bylaws.withdraw.useMutation(act("Withdrawn.")), resume = trpc.bylaws.resume.useMutation(act("The paragraph applies again.")), sent = trpc.bylaws.sent.useMutation(act("Marked as sent.")), adopt = trpc.bylaws.adopt.useMutation(act("Saved."));
  const busy = [withdraw, resume, sent, adopt, answer, askOther].some((m) => m.isPending), [label, tone] = c.adopted === false ? ["Not adopted", STATE.failed[1]] : c.kind === "wording" ? [c.adopted ? "Adopted" : "For the next NGA", c.adopted ? STATE.passed[1] : STATE.proposed[1]] : STATE[c.state];
  return (
    <li className={`${plain ? "rounded-lg border border-[#E7EFEC] p-4" : `${card} p-5`} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="text-base font-bold">{c.name}. {c.state === "passed" ? KIND_DONE[c.kind] : KINDS[c.kind]}: {BOOKS[c.book]} {c.no}</h3><p className={soft}>{[`Proposed by ${c.by}`, c.meeting && `${c.meeting}, ${showPartialDate(c.meetingOn)}`].filter(Boolean).join(". ")}</p></div><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{label}</span></div>
      {c.votes && <p><strong>{c.votes.for}</strong> in favour, <strong>{c.votes.against}</strong> against, <strong>{c.votes.abstain}</strong> abstained on {showPartialDate(c.decidedOn!)}.{c.startsOn && (c.kind === "suspend" ? ` Suspended from ${showPartialDate(c.startsOn)} to ${showPartialDate(c.until!)}.` : ` In force from ${showPartialDate(c.startsOn)}.`)}</p>}
      <Compared c={c} />
      <p className="whitespace-pre-line break-words"><strong>Why:</strong> {c.reason}</p>
      {c.councils.length > 0 && c.accepted && <ul className="flex flex-wrap gap-x-5 gap-y-1">{c.councils.map((n) => <li key={n}><strong>{n}</strong>: {c.accepted!.includes(n) ? "stands behind it" : c.state === "declined" ? "declined" : "has not answered"}</li>)}</ul>}
      {(c.state === "asked" || c.state === "proposed") && c.dueOn && !c.late && <p className={soft}>{c.state === "asked" ? `The other council must accept by ${showPartialDate(c.dueOn)}, three weeks before the meeting (17.2.2). ` : ""}All councils get the proposals by {showPartialDate(c.shareOn!)} (Annex 1.6).</p>}
      {!plain && c.answersFor.map((n) => <form key={n} className="space-y-3 rounded-lg border border-[#B9CBC6] p-4" onSubmit={(e) => { e.preventDefault(); answer.mutate({ id: c.id, council: n, yes: true, note }); }}>
        <p className="font-semibold">{d.may.council === n ? `Does ${n} propose this together with ${c.councils.find((x) => x !== n)}?` : `Answer for ${n}. This is recorded as done by the super admin in its place.`}</p>
        <Field id={`an-${c.id}-${n}`} label="Note, needed when you decline"><Textarea id={`an-${c.id}-${n}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex flex-wrap gap-2"><Button size="sm" className={primary} disabled={busy}>Accept</Button><Button size="sm" type="button" variant="outline" disabled={busy || note.trim().length < 5} onClick={() => answer.mutate({ id: c.id, council: n, yes: false, note })}>Decline</Button></div>
      </form>)}
      {!plain && c.mayAskOther && <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (other) askOther.mutate({ id: c.id, council: other }); }}><div className="w-full sm:w-72"><Field id={`ot-${c.id}`} label="Ask another council instead"><select id={`ot-${c.id}`} className={selectClass} value={other} onChange={(e) => setOther(e.target.value)}><option value="">Choose a council</option>{d.councils.filter((x) => !c.councils.includes(x.name) && (c.kind === "suspend" || !x.status || x.status === "permanent")).map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</select></Field></div><Button size="sm" variant="outline" className="h-10" disabled={!other || busy}>Ask</Button></form>}
      {c.state === "proposed" && c.late && <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">This was recorded less than three weeks before the meeting (17.2.2). The plenary decides if it can still be taken up.</p>}
      {c.sendBy && d.may.correct && <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">Send this correction to SupCo, the EBTO, Local Councils and Coordinator Institutes by {showPartialDate(c.sendBy)} (17.2.9).</p>}
      {!plain && <div className="flex flex-wrap gap-2">
        {c.state === "proposed" && d.may.work && !vote && <Button size="sm" className={primary} onClick={() => setVote(true)}>Record the vote</Button>}
        {c.mayWithdraw && !vote && <Button size="sm" variant="outline" disabled={busy} onClick={() => withdraw.mutate({ id: c.id })}>Withdraw the proposal</Button>}
        {c.kind === "suspend" && c.state === "passed" && c.until! >= d.today && c.startsOn! <= d.today && d.may.work && <Button size="sm" variant="outline" disabled={busy} onClick={() => resume.mutate({ id: c.id })}>Resume this paragraph</Button>}
        {c.kind === "wording" && !c.sentOn && d.may.correct && <Button size="sm" variant="outline" disabled={busy} onClick={() => sent.mutate({ id: c.id })}>Mark as sent</Button>}
        {c.kind === "wording" && c.adopted === null && d.may.work && <><Button size="sm" variant="outline" disabled={busy} onClick={() => adopt.mutate({ id: c.id, yes: true })}>Adopted by the NGA</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => adopt.mutate({ id: c.id, yes: false })}>Not adopted</Button></>}
      </div>}
      {vote && <VoteForm c={c} today={d.today} onClose={() => setVote(false)} />}
      {c.log.length > 0 && <details><summary className={`cursor-pointer ${soft}`}>Record ({c.log.length})</summary><ul className={`mt-1 space-y-1 ${soft}`}>{c.log.map((l, i) => <li key={i}>{new Date(l.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" })}: {l.what}, by {l.by}</li>)}</ul></details>}
    </li>
  );
}

function VoteForm({ c, today, onClose }: { c: Change; today: string; onClose: () => void }) {
  const act = useAct(), past = c.meetingOn <= today ? c.meetingOn : today;
  const [n, setN] = useState({ for: "", against: "", abstain: "" }), [on, setOn] = useState(past), [starts, setStarts] = useState(past), [until, setUntil] = useState(c.meetingOn >= past ? c.meetingOn : past), [quorum, setQuorum] = useState(false);
  const save = trpc.bylaws.vote.useMutation(act((r: { ok: boolean }) => (r.ok ? "Passed. The text was changed." : "Two thirds were not reached. The text stays as it is."), onClose));
  const votes = { for: Number(n.for || 0), against: Number(n.against || 0), abstain: Number(n.abstain || 0) }, any = votes.for + votes.against > 0;
  return (
    <form className="grid gap-3 rounded-lg border border-[#B9CBC6] p-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save.mutate({ id: c.id, ...votes, quorum: true, decidedOn: on, startsOn: starts < on ? on : starts, until: c.kind === "suspend" ? until : null }); }}>
      {([["for", "In favour"], ["against", "Against"], ["abstain", "Abstained"]] as const).map(([k, label]) => <Field key={k} id={`v-${c.id}-${k}`} label={label}><Input id={`v-${c.id}-${k}`} type="number" min={0} required value={n[k]} onChange={(e) => setN({ ...n, [k]: e.target.value })} /></Field>)}
      <Field id={`v-${c.id}-on`} label="Day of the vote"><Input id={`v-${c.id}-on`} type="date" max={today} required value={on} onChange={(e) => { setOn(e.target.value); if (starts < e.target.value) setStarts(e.target.value); }} /></Field>
      <Field id={`v-${c.id}-from`} label="In force from"><Input id={`v-${c.id}-from`} type="date" min={on} required value={starts} onChange={(e) => setStarts(e.target.value)} /></Field>
      {c.kind === "suspend" && <Field id={`v-${c.id}-until`} label="Last day of the meeting"><Input id={`v-${c.id}-until`} type="date" min={starts} required value={until} onChange={(e) => setUntil(e.target.value)} /></Field>}
      <label className="flex items-center gap-2 sm:col-span-3"><input type="checkbox" className="h-4 w-4 accent-[#138A73]" checked={quorum} onChange={(e) => setQuorum(e.target.checked)} /> The quorum was present: one third of Permanent and Temporary LCs</label>
      {any && <p className="font-semibold sm:col-span-3" role="status">{carried(votes) ? "Passes: at least twice as many in favour as against." : "Does not pass: two thirds are needed, so at least twice as many in favour as against."}</p>}
      <div className="flex gap-2 sm:col-span-3"><Button size="sm" className={primary} disabled={!quorum || !any || save.isPending}>Save the result</Button><Button size="sm" type="button" variant="outline" onClick={onClose}>Cancel</Button></div>
    </form>
  );
}

function EditDialog({ d, clause, first, newNo, onClose }: { d: Home; clause: Clause; first: Kind; newNo?: string; onClose: () => void }) {
  const act = useAct(), [kind, setKind] = useState<Kind>(first), [no, setNo] = useState(newNo ?? clause.no), [text, setText] = useState(first === "add" ? "" : clause.text), [body, setBody] = useState(""), [reason, setReason] = useState("");
  const [from, setFrom] = useState<keyof typeof PROPOSERS>(d.may.work ? "ebto" : "councils"), mine = d.may.work ? null : d.may.council, [one, setOne] = useState(d.may.council ?? ""), [two, setTwo] = useState(""), [meeting, setMeeting] = useState(d.meeting?.title ?? ""), [meetingOn, setMeetingOn] = useState(d.meeting?.on ?? "");
  const propose = trpc.bylaws.propose.useMutation(act((r: { late: boolean; waitsFor: string[]; unreached: string[] }) => (r.waitsFor.length ? asked(r) : r.late ? "Recorded. It is less than three weeks before the meeting." : "Recorded. Enter the vote under Changes."), onClose));
  const correct = trpc.bylaws.correct.useMutation(act((r: { sendBy: string }) => `Corrected. Send it to SupCo, EBTO, LCs and CIs by ${showPartialDate(r.sendBy)}.`, onClose));
  const kinds = (Object.keys(KINDS) as Kind[]).filter((k) => (k === "wording" ? d.may.correct : d.may.work || Boolean(d.may.council && (k === "suspend" || d.may.permanent))) && (k !== "suspend" || maySuspend(clause)));
  const change = (k: Kind) => { setKind(k); setNo(k === "add" ? clause.no.includes(".") ? clause.no.replace(/\d+$/, (n) => String(Number(n) + 1)) : nextPlace(d.clauses, clause.book, clause.no)!.no : clause.no); setText(k === "add" ? "" : clause.text); if (k === "suspend") setFrom("councils"); };
  const writes = kind === "amend" || kind === "add" || kind === "wording", councils = d.councils.filter((c) => kind === "suspend" || !c.status || c.status === "permanent");
  const article = kind === "add" && /^\d+$/.test(no), goes = kind === "remove" ? d.clauses.filter((c) => under(c, clause)) : [];
  const pair = kind === "suspend" || from === "councils";
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (kind === "wording") return correct.mutate({ clause: clause.id, no, text, reason });
    const ready = proposalInput.safeParse({ kind, clause: clause.id, no, text: writes ? text : "", paragraphs: article ? body.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean) : [], reason, from: pair ? "councils" : from, councils: pair ? [one, two].filter(Boolean) : [], meeting, meetingOn });
    if (!ready.success) return void toast.error(ready.error.issues[0].message);
    propose.mutate(ready.data);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{newNo ? article ? `Add an article to the ${BOOKS[clause.book]}` : `Add a paragraph to ${BOOKS[clause.book]} ${no.replace(/\.\d+$/, "")}` : `${BOOKS[clause.book]} ${clause.no}`}</DialogTitle><DialogDescription>{kind === "wording" ? "Only grammar, spelling and numbers, without changing the meaning. It applies at once and goes to the next NGA." : mine ? "The second council has to accept. Then the proposal goes to the Executive Board and the Supervising Council, and the assembly votes on it." : pair && kind !== "suspend" ? "Both councils are asked to accept. Then the assembly votes, and the text changes only if it passes." : "This records the motion. The text changes only after the vote."}</DialogDescription></DialogHeader>
        <form className="grid gap-4 text-sm sm:grid-cols-2" onSubmit={save}>
          {!newNo && <Field id="by-kind" label="What should happen"><select id="by-kind" className={selectClass} value={kind} onChange={(e) => change(e.target.value as Kind)}>{kinds.map((k) => <option key={k} value={k}>{k === "add" ? `Add a paragraph after ${clause.no}` : k === "remove" && !clause.no.includes(".") ? "Remove the whole article" : KINDS[k]}</option>)}</select></Field>}
          {writes && <Field id="by-no" label="Number"><Input id="by-no" required value={no} onChange={(e) => setNo(e.target.value)} /></Field>}
          {article ? <><Field id="by-text" label="Title of the article"><Input id="by-text" required maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></Field><Field id="by-body" label={`Its paragraphs, with an empty line between them. They are numbered ${no}.1, ${no}.2 and so on.`} wide><Textarea id="by-body" rows={9} value={body} onChange={(e) => setBody(e.target.value)} /></Field></> : writes ? <Field id="by-text" label={kind === "add" ? "Text of the new paragraph" : "New text"} wide><Textarea id="by-text" required rows={7} value={text} onChange={(e) => setText(e.target.value)} /></Field> : <div className="max-h-60 space-y-1 overflow-y-auto rounded-lg bg-[#F7FAF9] p-3 sm:col-span-2"><p className="whitespace-pre-line">{clause.no} {clause.text}</p>{goes.length > 0 && <p className="font-semibold text-red-800">The {goes.length} paragraph{goes.length === 1 ? "" : "s"} under it {goes.length === 1 ? "goes" : "go"} too:</p>}{goes.map((c) => <p key={c.id} className="whitespace-pre-line">{c.no} {c.text}</p>)}</div>}
          {(kind === "amend" || kind === "wording") && text !== clause.text && <div className="sm:col-span-2"><p className="mb-1 font-semibold">What changes</p><Compared c={{ kind, no, text, before: { no: clause.no, text: clause.text } }} /></div>}
          {kind !== "wording" && <>
            {kind !== "suspend" && !mine && <Field id="by-from" label="Proposed by"><select id="by-from" className={selectClass} value={from} onChange={(e) => setFrom(e.target.value as typeof from)}>{Object.entries(PROPOSERS).map(([k, label]) => <option key={k} value={k}>{k === "councils" ? "Two Permanent Local Councils" : label}</option>)}</select></Field>}
            {pair && mine && <Field id="by-mine" label="Your council"><Input id="by-mine" readOnly value={mine} className="bg-[#F7FAF9]" /></Field>}
            {pair && ([["by-one", "First council", one, setOne], ["by-two", mine ? "Second council, which has to accept" : "Second council", two, setTwo]] as const).filter(([id]) => !mine || id === "by-two").map(([id, label, value, set]) => <Field key={id} id={id} label={label}><select id={id} className={selectClass} value={value} onChange={(e) => set(e.target.value)}><option value="">Choose a council</option>{councils.filter((c) => !mine || c.name !== mine).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</select></Field>)}
            <Field id="by-meeting" label="Meeting"><Input id="by-meeting" required placeholder="4th NGA" value={meeting} onChange={(e) => setMeeting(e.target.value)} /></Field>
            <Field id="by-meeting-on" label="First day of the meeting"><Input id="by-meeting-on" type="date" required value={meetingOn} onChange={(e) => setMeetingOn(e.target.value)} /></Field>
          </>}
          <Field id="by-reason" label={kind === "wording" ? "What was corrected" : kind === "suspend" ? "Why it was not observed, why it needs to be suspended, and how that solves the issue" : "Why"} wide><Textarea id="by-reason" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-2 sm:col-span-2"><Button className={primary} disabled={propose.isPending || correct.isPending}>{kind === "wording" ? "Correct the text" : pair && (mine || kind !== "suspend") ? "Send to the council" : "Record the proposal"}</Button><Button type="button" variant="outline" onClick={onClose}>Cancel</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
