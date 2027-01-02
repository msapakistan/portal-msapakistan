import { useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { showPartialDate } from "@shared/councilProfile";
import { CHOICES, DEPARTURE_KINDS, isOpen, REASONS, removalInput, resignInput, RULE, showState, STEPS, voncInput, type Choice, type DepartureKind, type DepartureState, type Reason } from "@shared/departures";
import type { AppRouter } from "../../../server/routers";
import { Field, primary, readPdf, selectClass } from "@/components/registry/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl, shrinkImage } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Home = inferRouterOutputs<AppRouter>["departure"]["home"];
type Case = Home["cases"][number];
type Saved = { name: string; data: string };
const soft = "text-[#5D7086]", card = "rounded-xl border border-[#D9E4E1] bg-white p-5";
const TONE = (s: DepartureState) => (isOpen(s) ? "bg-amber-100 text-amber-900" : s === "approved" ? "bg-sky-100 text-sky-900" : "bg-slate-200 text-slate-800");

/** Resigning, asking for a removal, and every case this person may follow or decide. */
export function Departures() {
  const query = trpc.departure.home.useQuery(undefined, { retry: false });
  const [form, setForm] = useState<{ kind: DepartureKind; key: string } | null>(null), [show, setShow] = useState<"" | "open" | "closed">("");
  const d = query.data;
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  const cases = d.cases.filter((c) => !show || (show === "open") === isOpen(c.state));
  return (
    <div className="space-y-5 text-sm text-[#1B355E]">
      <div className="flex flex-wrap gap-2">
        {d.people.length > 0 && <Button className={primary} onClick={() => setForm({ kind: "removal", key: "" })}>Ask for a removal</Button>}
        {d.vonc.length > 0 && <Button variant="outline" onClick={() => setForm({ kind: "vonc", key: "" })}>Start a vote of no confidence</Button>}
      </div>
      {d.mine.length > 0 && (
        <section className={card}><h2 className="text-base font-bold">Your position</h2>
          <ul className="divide-y divide-[#E7EFEC]">{d.mine.map((s) => <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 break-words"><strong>{s.seat}</strong>, {s.term}</span>{s.busy ? <span className={soft}>A case is under way</span> : <Button size="sm" variant="outline" onClick={() => setForm({ kind: "resignation", key: s.key })}>Resign</Button>}</li>)}</ul></section>
      )}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">Cases</h2>{d.cases.length > 0 && <select aria-label="Show cases" className={`${selectClass} sm:w-44`} value={show} onChange={(e) => setShow(e.target.value as typeof show)}><option value="">All cases</option><option value="open">Under way</option><option value="closed">Finished</option></select>}</div>
        {!cases.length && <p className={`${card} ${soft}`}>{d.cases.length ? "No case matches." : "Nobody has resigned and no removal was asked for."}</p>}
        <ul className="space-y-3">{cases.map((c) => <CaseCard key={`${c.id}-${c.state}-${c.decisions.length}`} c={c} today={d.today} />)}</ul>
      </section>
      {form && <StartForm home={d} kind={form.kind} first={form.key} onClose={() => setForm(null)} />}
    </div>
  );
}

const useAct = () => {
  const utils = trpc.useUtils();
  return (words: string, then?: () => void) => ({ onSuccess: () => { toast.success(words); void utils.departure.invalidate(); void utils.admin.attention.invalidate(); then?.(); }, onError: (e: { message: string }) => { toast.error(e.message); } });
};

function CaseCard({ c, today }: { c: Case; today: string }) {
  const act = useAct(), utils = trpc.useUtils();
  const [note, setNote] = useState(""), [until, setUntil] = useState(""), [reply, setReply] = useState(""), [files, setFiles] = useState<Saved[]>([]), [sure, setSure] = useState(false);
  const decide = trpc.departure.decide.useMutation(act("Saved.")), back = trpc.departure.back.useMutation(act("Your council supports the motion.")), explain = trpc.departure.explain.useMutation(act("Your explanation was sent.")), vote = trpc.departure.vote.useMutation(act("Your vote was saved.")), withdraw = trpc.departure.withdraw.useMutation(act("Taken back."));
  const close = trpc.departure.close.useMutation({ ...act(""), onSuccess: (r) => { toast.success(`${r.for} in favour, ${r.against} against, ${r.abstain} abstained. ${r.ok ? "Two thirds reached." : "Two thirds not reached."}`); void utils.departure.invalidate(); } });
  const busy = [decide, back, explain, vote, withdraw, close].some((m) => m.isPending), toVote = c.next === "vote" && c.may.decide;
  const file = async (answer: boolean, index: number) => { try { await openDataUrl(async () => (await utils.client.departure.file.mutate({ id: c.id, answer, index })).data); } catch (e) { toast.error((e as Error).message); } };
  const links = (names: string[], answer: boolean) => names.length > 0 && <p className="flex flex-wrap gap-x-4">{names.map((n, i) => <button key={i} className="break-all font-semibold text-[#106E5B] underline" onClick={() => void file(answer, i)}>{n}</button>)}</p>;
  return (
    <li className={`${card} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words text-base font-bold">{c.name}</h3><p className={`break-words ${soft}`}>{c.seat}, {c.term}</p></div><div className="flex flex-wrap gap-1.5"><Badge className="bg-[#E7F1EE] text-[#106E5B]">{DEPARTURE_KINDS[c.kind]}</Badge><Badge className={TONE(c.state)}>{showState(c.state)}</Badge></div></div>
      <p className={soft}>{[c.by ? `Sent by ${c.by}` : "Sent through the National Office", showPartialDate(c.at.slice(0, 10)), c.kind === "removal" && RULE[c.scope]].filter(Boolean).join(". ")}</p>
      {c.reasons.length > 0 && <ul className="list-disc space-y-0.5 pl-5">{c.reasons.map((r) => <li key={r}>{REASONS[r]}</li>)}</ul>}
      <p className="whitespace-pre-line break-words">{c.text}</p>
      {links(c.files, false)}
      {c.handover && <p className="whitespace-pre-line break-words"><strong>To hand over:</strong> {c.handover}</p>}
      {c.lastDay && <p><strong>Last day in office:</strong> {showPartialDate(c.lastDay)}</p>}
      {c.backers.length > 0 && <p><strong>Supported by:</strong> {c.backers.join(", ")}</p>}
      {c.answer && <div className="rounded-lg bg-[#F3F8F6] p-3"><strong>Their explanation</strong><p className="whitespace-pre-line break-words">{c.answer.text}</p>{links(c.answer.files, true)}</div>}
      {c.decisions.length > 0 && <ol className="space-y-1 border-l-2 border-[#B9D8CF] pl-3">{c.decisions.map((x, i) => <li key={i} className="break-words"><strong>{x.step === "vote" ? (x.ok ? "Vote: two thirds reached" : "Vote: two thirds not reached") : `${x.ok ? "Accepted" : "Not accepted"} by ${x.by}`}</strong><span className={soft}>, {showPartialDate(x.at.slice(0, 10))}</span>{x.tally && <span>. {x.tally.for} in favour, {x.tally.against} against, {x.tally.abstain} abstained, of {x.of}</span>}{x.note && <span className="block whitespace-pre-line">{x.note}</span>}</li>)}</ol>}
      {c.session && <p>Presidents&apos; Session on {showPartialDate(c.session.on)}: {c.session.for} in favour, {c.session.against} against, {c.session.abstain} abstained.</p>}

      {c.may.explain && <form className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3" onSubmit={(e) => { e.preventDefault(); explain.mutate({ id: c.id, text: reply, files }); }}><Field id={`ex-${c.id}`} label="Your explanation"><Textarea id={`ex-${c.id}`} rows={4} maxLength={5000} className="bg-white" value={reply} onChange={(e) => setReply(e.target.value)} /></Field><FilePick id={`exf-${c.id}`} files={files} onFiles={setFiles} /><Button type="submit" size="sm" className={primary} disabled={busy || reply.trim().length < 10}>Send my explanation</Button></form>}
      {c.may.decide && (
        <div className="space-y-2 rounded-lg border border-[#B9CBC6] bg-[#F3F8F6] p-3">
          {c.may.standIn && <p className="font-semibold text-[#8A4B00]">You decide in place of this office, in the test period. It is recorded that way.</p>}
          {c.earliest && <p>The person has seven days to explain. You can accept this from {showPartialDate(c.earliest)}.</p>}
          <Field id={`no-${c.id}`} label={toVote && c.kind === "removal" ? "Report of the investigation, which the EBTO reads before voting" : "Note (needed if you do not accept)"}><Textarea id={`no-${c.id}`} rows={toVote ? 6 : 2} maxLength={8000} className="bg-white" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {toVote && <Field id={`un-${c.id}`} label="Last day to vote"><Input id={`un-${c.id}`} type="date" min={today} className="bg-white sm:w-48" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>}
          <div className="flex flex-wrap gap-2"><Button size="sm" className={primary} disabled={busy || Boolean(c.earliest)} onClick={() => decide.mutate({ id: c.id, ok: true, note, voteUntil: until || null })}>{toVote ? "Accept and open the vote" : c.next ? "Accept and send on" : "Accept"}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => decide.mutate({ id: c.id, ok: false, note })}>Do not accept</Button></div>
          {c.next && <p className={`text-xs ${soft}`}>Next: {STEPS[c.next]}.</p>}
        </div>
      )}
      {c.turnout && <p>{c.turnout.voted} of {c.turnout.of} have voted{c.voteUntil && `. The last day is ${showPartialDate(c.voteUntil)}`}.</p>}
      {c.may.vote && <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Your vote"><span className="font-semibold">Remove from office?</span>{(Object.entries(CHOICES) as Array<[Choice, string]>).map(([k, l]) => <Button key={k} size="sm" variant={c.voted === k ? "default" : "outline"} aria-pressed={c.voted === k} className={c.voted === k ? primary : ""} disabled={busy} onClick={() => vote.mutate({ id: c.id, choice: k })}>{l}</Button>)}</div>}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {c.may.back && <Button size="sm" className={primary} disabled={busy} onClick={() => back.mutate({ id: c.id })}>Support this motion for my council</Button>}
        {c.may.close && <Button size="sm" className={primary} disabled={busy} onClick={() => close.mutate({ id: c.id })}>Close the vote and count</Button>}
        {c.may.withdraw && (sure ? <><Button size="sm" variant="outline" className="text-red-700" disabled={busy} onClick={() => withdraw.mutate({ id: c.id })}>Yes, take it back</Button><Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep it</Button></> : <Button size="sm" variant="ghost" onClick={() => setSure(true)}>Take back</Button>)}
      </div>
      {c.needsSession && <p>The report has to be heard at a Presidents&apos; Session by {showPartialDate(c.needsSession)}.</p>}
      {c.may.session && <SessionForm id={c.id} today={today} />}
    </li>
  );
}

function SessionForm({ id, today }: { id: number; today: string }) {
  const [v, setV] = useState({ on: today, for: "", against: "", abstain: "" }), save = trpc.departure.session.useMutation(useAct()("Session recorded."));
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ id, on: v.on, for: Number(v.for), against: Number(v.against), abstain: Number(v.abstain) }); }}>
      <Field id={`s-on-${id}`} label="Day of the session"><Input id={`s-on-${id}`} type="date" max={today} value={v.on} onChange={(e) => setV({ ...v, on: e.target.value })} /></Field>
      {(["for", "against", "abstain"] as const).map((k) => <Field key={k} id={`s-${k}-${id}`} label={CHOICES[k]}><Input id={`s-${k}-${id}`} type="number" min={0} max={500} required className="w-24" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
      <Button type="submit" size="sm" className={primary} disabled={save.isPending}>Record the session</Button>
    </form>
  );
}

export function FilePick({ id, files, onFiles }: { id: string; files: Saved[]; onFiles: (f: Saved[]) => void }) {
  const pick = async (list: FileList | null) => {
    try { const next = await Promise.all(Array.from(list ?? []).map(async (f) => { if (f.type === "application/pdf") { if (f.size > 1_500_000) throw new Error("Each PDF must be under 1.5 MB."); return readPdf(f); } return { name: f.name.slice(0, 120), data: await shrinkImage(f, 1600, "image/jpeg") }; })); onFiles([...files, ...next].slice(0, 5)); } catch (e) { toast.error((e as Error).message); }
  };
  return <div className="space-y-1"><Field id={id} label="Files, if there are any (PDF or picture, up to five)"><Input id={id} type="file" multiple accept="application/pdf,image/png,image/jpeg" className="bg-white" onChange={(e) => { void pick(e.target.files); e.target.value = ""; }} /></Field>{files.map((f, i) => <p key={i} className="flex items-center justify-between gap-2"><span className="min-w-0 break-all">{f.name}</span><Button type="button" size="sm" variant="ghost" onClick={() => onFiles(files.filter((_, n) => n !== i))}>Remove</Button></p>)}</div>;
}

const ABOUT: Record<DepartureKind, string> = {
  resignation: "The National VPI accepts it first, then the National President. The bylaws ask for at least two weeks' notice.",
  removal: "A council official gets a written warning and seven days to explain. The National VPI decides first, then the National President. For an LC President, a Coordinator or a national official it goes to the Supervising Council.",
  vonc: "Three LC Presidents start it together. The Supervising Council accepts or rejects it within a week, and then the LC Presidents vote.",
};
function StartForm({ home, kind, first, onClose }: { home: Home; kind: DepartureKind; first: string; onClose: () => void }) {
  const act = useAct();
  const [key, setKey] = useState(first), [find, setFind] = useState(""), [text, setText] = useState(""), [handover, setHandover] = useState(""), [lastDay, setLastDay] = useState(home.firstDay), [reasons, setReasons] = useState<Reason[]>([]), [reopen, setReopen] = useState(true), [files, setFiles] = useState<Saved[]>([]), [error, setError] = useState("");
  const done = { ...act("Sent.", onClose), onError: (e: { message: string }) => setError(e.message) };
  const resign = trpc.departure.resign.useMutation(done), ask = trpc.departure.ask.useMutation(done), vonc = trpc.departure.noConfidence.useMutation(done);
  const people = kind === "vonc" ? home.vonc : home.people, chosen = home.people.find((p) => p.key === key), q = find.trim().toLowerCase(), picked = people.find((p) => p.key === key);
  const submit = () => {
    setError("");
    if (!key) return setError("Choose the official.");
    const check = kind === "resignation" ? resignInput.safeParse({ key, lastDay, text, handover }) : kind === "removal" ? removalInput.safeParse({ key, reasons, text, reopen }) : voncInput.safeParse({ key, text });
    if (!check.success) return setError(check.error.issues[0].message);
    if (kind === "resignation") resign.mutate({ key, lastDay, text, handover, files }); else if (kind === "removal") ask.mutate({ key, reasons, text, reopen, files }); else vonc.mutate({ key, text });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{kind === "resignation" ? "Resign from your position" : kind === "removal" ? "Ask for a removal" : "Vote of no confidence"}</DialogTitle><DialogDescription>{ABOUT[kind]}</DialogDescription></DialogHeader>
        <form className="grid gap-4 text-sm text-[#1B355E]" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {kind === "resignation" ? <p className="font-semibold">{home.mine.find((s) => s.key === key)?.seat}</p> : picked ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-[#B9CBC6] bg-[#F3F8F6] px-3 py-2"><span className="min-w-0 break-words"><strong>{picked.name}</strong>, {picked.seat}</span><Button type="button" size="sm" variant="ghost" onClick={() => { setKey(""); setReasons([]); }}>Change</Button></div>
          ) : (
            <div className="space-y-1"><Field id="dp-who" label="Official"><Input id="dp-who" value={find} placeholder="Search by name, position or council" onChange={(e) => setFind(e.target.value)} /></Field><ul className="max-h-56 divide-y divide-[#E7EFEC] overflow-y-auto rounded-md border border-[#D9E4E1]">{people.filter((p) => `${p.name} ${p.seat}`.toLowerCase().includes(q)).slice(0, 60).map((p) => <li key={p.key}><button type="button" className="w-full px-3 py-2 text-left hover:bg-[#F3F8F6]" onClick={() => setKey(p.key)}><strong>{p.name}</strong><span className={`block text-xs ${soft}`}>{p.seat}</span></button></li>)}</ul></div>
          )}
          {kind === "removal" && chosen && <fieldset className="space-y-1.5"><legend className="mb-1 font-semibold">Reason, by the bylaws</legend>{chosen.reasons.map((r) => <label key={r} className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={reasons.includes(r)} onChange={(e) => setReasons(e.target.checked ? [...reasons, r] : reasons.filter((x) => x !== r))} /><span>{REASONS[r]}</span></label>)}</fieldset>}
          <Field id="dp-text" label={kind === "resignation" ? "Letter of resignation" : "What happened"}><Textarea id="dp-text" rows={6} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
          {kind === "resignation" && <><Field id="dp-last" label="Last day in office"><Input id="dp-last" type="date" min={home.firstDay} className="sm:w-48" value={lastDay} onChange={(e) => setLastDay(e.target.value)} /></Field><Field id="dp-hand" label="Work that someone has to take over"><Textarea id="dp-hand" rows={3} maxLength={3000} value={handover} onChange={(e) => setHandover(e.target.value)} /></Field></>}
          {kind !== "vonc" && <FilePick id="dp-files" files={files} onFiles={setFiles} />}
          {kind === "removal" && chosen && chosen.scope !== "national" && <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={reopen} onChange={(e) => setReopen(e.target.checked)} /><span>Open the position for applications when it is free</span></label>}
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <div className="flex gap-2"><Button type="submit" className={primary} disabled={resign.isPending || ask.isPending || vonc.isPending}>{kind === "resignation" ? "Send my resignation" : "Send"}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
