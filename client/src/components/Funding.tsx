import { useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { showPartialDate } from "@shared/councilProfile";
import { CHOICES, type Choice } from "@shared/departures";
import { FUNDING_KINDS, FUNDING_STATES, fundingInput, LEVELS, pkr, type FundingKind, type FundingState } from "@shared/funding";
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

type Home = inferRouterOutputs<AppRouter>["funding"]["home"];
type Request = Home["requests"][number];
type Saved = { name: string; data: string };
const soft = "text-[#5D7086]", card = "rounded-xl border border-[#D9E4E1] bg-white p-5";
const TONE: Record<FundingState, string> = { asked: "bg-amber-100 text-amber-900", approved: "bg-sky-100 text-sky-900", refused: "bg-slate-200 text-slate-800", paid: "bg-sky-100 text-sky-900", done: "bg-emerald-100 text-emerald-900", withdrawn: "bg-slate-200 text-slate-800" };
const useAct = () => {
  const utils = trpc.useUtils();
  return (words: string, then?: () => void) => ({ onSuccess: () => { toast.success(words); void utils.funding.invalidate(); void utils.admin.attention.invalidate(); then?.(); }, onError: (e: { message: string }) => { toast.error(e.message); } });
};
const mine = (r: Request) => r.may.decide || (r.may.vote && !r.myVote) || r.may.release.length > 0 || r.may.pay || r.may.receipts;

export function Funding() {
  const query = trpc.funding.home.useQuery(undefined, { retry: false });
  const [ask, setAsk] = useState(false), [state, setState] = useState<"" | "me" | FundingState>(""), [who, setWho] = useState(""), [find, setFind] = useState("");
  const d = query.data;
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  const councils = Array.from(new Set(d.requests.map((r) => r.council).filter(Boolean))).sort(), q = find.trim().toLowerCase();
  const list = d.requests.filter((r) => (!state || (state === "me" ? mine(r) : r.state === state)) && (!who || (who === "national" ? !r.council : r.council === who)) && `${r.title} ${r.by.name} ${r.council}`.toLowerCase().includes(q)).sort((a, b) => Number(mine(b)) - Number(mine(a)));
  return (
    <div className="space-y-5 text-sm text-[#1B355E]">
      {d.mayAsk && <Button className={primary} onClick={() => setAsk(true)}>Ask for funding</Button>}
      {d.requests.length > 0 && <div className="grid gap-2 sm:grid-cols-3">
        <Input aria-label="Search requests" placeholder="Search" className="bg-white" value={find} onChange={(e) => setFind(e.target.value)} />
        <select aria-label="Status" className={selectClass} value={state} onChange={(e) => setState(e.target.value as typeof state)}><option value="">All requests</option><option value="me">Waiting for me</option>{Object.entries(FUNDING_STATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Council" className={selectClass} value={who} onChange={(e) => setWho(e.target.value)}><option value="">All councils and national</option><option value="national">National officials</option>{councils.map((c) => <option key={c}>{c}</option>)}</select>
      </div>}
      {!list.length && <p className={`${card} ${soft}`}>{d.requests.length ? "No request matches." : "Nobody has asked for funding yet."}</p>}
      <ul className="space-y-3">{list.slice(0, 200).map((r) => <RequestCard key={`${r.id}-${r.log.length}`} r={r} today={d.today} />)}</ul>
      {d.mayAsk && <Interests home={d} />}
      {ask && <AskForm home={d} onClose={() => setAsk(false)} />}
    </div>
  );
}

function RequestCard({ r, today }: { r: Request; today: string }) {
  const act = useAct(), utils = trpc.useUtils(), m = r.may;
  const [why, setWhy] = useState(""), [on, setOn] = useState(today), [note, setNote] = useState(""), [spent, setSpent] = useState(""), [files, setFiles] = useState<Saved[]>([]), [sure, setSure] = useState<"" | "recuse" | "emergency">(""), [more, setMore] = useState(false);
  const decide = trpc.funding.decide.useMutation(act("Saved.")), vote = trpc.funding.vote.useMutation(act("Your vote was saved.")), close = trpc.funding.close.useMutation(act("The vote has ended.")), emergency = trpc.funding.emergency.useMutation(act("Approved.")), recuse = trpc.funding.recuse.useMutation(act("You take no part in this request.")), release = trpc.funding.release.useMutation(act("You agreed to the withdrawal.")), pay = trpc.funding.pay.useMutation(act("Payment recorded.")), receipts = trpc.funding.receipts.useMutation(act("Receipts added.")), withdraw = trpc.funding.withdraw.useMutation(act("Withdrawn."));
  const busy = [decide, vote, close, emergency, recuse, release, pay, receipts, withdraw].some((x) => x.isPending), short = why.trim().length < 10;
  const file = async (receipt: boolean, index: number) => { try { await openDataUrl(() => utils.client.funding.file.mutate({ id: r.id, receipt, index })); } catch (e) { toast.error((e as Error).message); } };
  const links = (names: string[], receipt: boolean) => names.length > 0 && <p className="flex flex-wrap gap-x-4">{names.map((n, i) => <button key={i} className="break-all font-semibold text-[#106E5B] underline" onClick={() => void file(receipt, i)}>{n}</button>)}</p>;
  return (
    <li className={`${card} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words text-base font-bold">{r.title}</h3><p className={`break-words ${soft}`}>{r.by.name}, {r.by.position}</p></div><div className="flex flex-wrap items-center gap-2"><strong className="text-base">{pkr(r.amount)}</strong><Badge className={TONE[r.state]}>{FUNDING_STATES[r.state]}</Badge></div></div>
      <p className={soft}>{FUNDING_KINDS[r.kind]}. Needed on {showPartialDate(r.neededOn)}. Asked on {showPartialDate(r.askedOn)}.{r.other > 0 && ` ${pkr(r.other)} comes from other sources.`}</p>
      {r.state === "asked" && <p><strong>Decided by:</strong> {LEVELS[r.level]}. <span className={r.answerBy < today ? "font-semibold text-red-800" : soft}>Answer {r.answerBy < today ? "was due" : "due"} by {showPartialDate(r.answerBy)}.</span>{r.level === "eb" && ` ${r.voted} of ${r.of} voted, at least ${r.quorum} needed.`}</p>}
      <p className="whitespace-pre-line break-words">{r.purpose}</p>
      <p className="whitespace-pre-line break-words"><strong>Costs:</strong> {r.costs}</p>
      {r.exception && <p className="break-words rounded-lg bg-amber-50 p-3"><strong>Already spent. Reason for an exception:</strong> {r.exception}</p>}
      {links(r.files, false)}
      {r.decision && <div className="break-words rounded-lg bg-[#F3F8F6] p-3"><strong>{r.decision.ok ? "Approved" : "Not approved"} by {r.decision.level === "eb" ? "the Executive Board" : r.decision.by}</strong>, {showPartialDate(r.decision.on)}{r.decision.tally && `. ${r.decision.tally}`}<p className="whitespace-pre-line">{r.decision.why}</p></div>}
      {r.state === "approved" && <p><strong>Withdrawal:</strong> President {r.release.president ? "agreed" : "still to agree"}, VPF {r.release.vpf ? "agreed" : "still to agree"}.</p>}
      {r.payment && <p className="break-words"><strong>Paid:</strong> {showPartialDate(r.payment.on)}. {r.payment.note}</p>}
      {r.spent !== null && <p><strong>Spent:</strong> {pkr(r.spent)}{r.spent < r.amount && `. ${pkr(r.amount - r.spent)} to return to the association`}</p>}
      {links(r.receipts, true)}
      {m.vote && <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">Your vote</span>{(Object.keys(CHOICES) as Choice[]).map((c) => <Button key={c} size="sm" variant={r.myVote === c ? "default" : "outline"} className={r.myVote === c ? primary : ""} disabled={busy} onClick={() => vote.mutate({ id: r.id, choice: c })}>{CHOICES[c]}</Button>)}</div>}
      {(m.decide || m.close || sure === "emergency") && <div className="space-y-2"><Field id={`f-why-${r.id}`} label="Reason, for the minutes"><Textarea id={`f-why-${r.id}`} rows={2} maxLength={2000} value={why} onChange={(e) => setWhy(e.target.value)} /></Field><div className="flex flex-wrap gap-2">{m.decide && <><Button size="sm" className={primary} disabled={busy || short} onClick={() => decide.mutate({ id: r.id, ok: true, why })}>Approve</Button><Button size="sm" variant="outline" disabled={busy || short} onClick={() => decide.mutate({ id: r.id, ok: false, why })}>Do not approve</Button></>}{m.close && <Button size="sm" variant="outline" disabled={busy || short || r.voted < r.quorum} onClick={() => close.mutate({ id: r.id, why })}>End the vote</Button>}{sure === "emergency" && <Button size="sm" className={primary} disabled={busy || short} onClick={() => emergency.mutate({ id: r.id, why })}>Approve as an emergency</Button>}</div></div>}
      {m.release.map((p) => <Button key={p} size="sm" className={`${primary} mr-2`} disabled={busy} onClick={() => release.mutate({ id: r.id, as: p })}>Agree to the withdrawal{m.release.length > 1 && (p === "vpf" ? " for the VPF" : " for the President")}</Button>)}
      {m.pay && <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); pay.mutate({ id: r.id, on, note }); }}><Field id={`f-on-${r.id}`} label="Paid on"><Input id={`f-on-${r.id}`} type="date" max={today} value={on} onChange={(e) => setOn(e.target.value)} /></Field><div className="min-w-48 flex-1"><Field id={`f-note-${r.id}`} label="How, with the transaction number"><Input id={`f-note-${r.id}`} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field></div><Button type="submit" size="sm" className={primary} disabled={busy}>Record payment</Button></form>}
      {m.receipts && <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); receipts.mutate({ id: r.id, spent: Number(spent), files }); }}><Field id={`f-spent-${r.id}`} label="Amount spent, in PKR"><Input id={`f-spent-${r.id}`} type="number" min={0} step={1} required className="sm:w-48" value={spent} onChange={(e) => setSpent(e.target.value)} /></Field><FilePick id={`f-rec-${r.id}`} files={files} onFiles={setFiles} /><div><Button type="submit" size="sm" className={primary} disabled={busy || !files.length || spent === ""}>Hand in the receipts</Button></div></form>}
      <div className="flex flex-wrap items-center gap-2">
        {m.recuse && (sure === "recuse" ? <><span>You will take no part in this request, and can't undo it.</span><Button size="sm" variant="outline" disabled={busy} onClick={() => recuse.mutate({ id: r.id })}>Confirm</Button><Button size="sm" variant="ghost" onClick={() => setSure("")}>Cancel</Button></> : <Button size="sm" variant="ghost" onClick={() => setSure("recuse")}>I have an interest in this</Button>)}
        {m.emergency && sure !== "emergency" && <Button size="sm" variant="ghost" onClick={() => setSure("emergency")}>Emergency approval</Button>}
        {m.withdraw && <Button size="sm" variant="ghost" disabled={busy} onClick={() => withdraw.mutate({ id: r.id })}>Withdraw</Button>}
        <Button size="sm" variant="ghost" aria-expanded={more} onClick={() => setMore(!more)}>History</Button>
      </div>
      {more && <ol className={`space-y-1 border-l-2 border-[#B9D8CF] pl-3 ${soft}`}>{r.log.map((l, i) => <li key={i} className="break-words">{showPartialDate(l.at.slice(0, 10))}, {l.by}: {l.what}</li>)}</ol>}
    </li>
  );
}

function AskForm({ home, onClose }: { home: Home; onClose: () => void }) {
  const act = useAct();
  const [f, setF] = useState({ title: "", kind: "activity" as FundingKind, amount: "", other: "", purpose: "", costs: "", neededOn: "", exception: "" }), [files, setFiles] = useState<Saved[]>([]), [error, setError] = useState("");
  const put = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const ask = trpc.funding.ask.useMutation({ ...act("Request sent.", onClose), onError: (e) => setError(e.message) });
  const late = Boolean(f.neededOn) && f.neededOn < home.today;
  const submit = () => {
    const check = fundingInput.safeParse({ ...f, amount: Number(f.amount), other: Number(f.other || 0) });
    if (!check.success) return setError(check.error.issues[0].message);
    setError(""); ask.mutate({ ...check.data, files });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Ask for funding</DialogTitle><DialogDescription>{home.council ? `For ${home.council}. ` : ""}Ask before the money is spent.</DialogDescription></DialogHeader>
        <form className="grid gap-4 text-sm text-[#1B355E] sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Field wide id="fa-title" label="What the money is for"><Input id="fa-title" maxLength={160} value={f.title} onChange={put("title")} /></Field>
          <Field id="fa-kind" label="Type"><select id="fa-kind" className={selectClass} value={f.kind} onChange={put("kind")}>{Object.entries(FUNDING_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field id="fa-on" label="Needed on"><Input id="fa-on" type="date" value={f.neededOn} onChange={put("neededOn")} /></Field>
          <Field id="fa-amount" label="Amount asked, in PKR"><Input id="fa-amount" type="number" min={1} step={1} value={f.amount} onChange={put("amount")} /></Field>
          <Field id="fa-other" label="From other sources, in PKR"><Input id="fa-other" type="number" min={0} step={1} value={f.other} onChange={put("other")} /></Field>
          <Field wide id="fa-purpose" label="Purpose, and who benefits"><Textarea id="fa-purpose" rows={4} maxLength={5000} value={f.purpose} onChange={put("purpose")} /></Field>
          <Field wide id="fa-costs" label="List of costs"><Textarea id="fa-costs" rows={3} maxLength={3000} placeholder="Each item with its amount" value={f.costs} onChange={put("costs")} /></Field>
          {late && <Field wide id="fa-late" label="This day has passed. Why should it still be considered?"><Textarea id="fa-late" rows={2} maxLength={1000} value={f.exception} onChange={put("exception")} /><p className={soft}>Money already spent is normally not paid back. Only the Executive Board can make an exception.</p></Field>}
          <div className="sm:col-span-2"><FilePick id="fa-files" files={files} onFiles={setFiles} /></div>
          {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex gap-2 sm:col-span-2"><Button type="submit" className={primary} disabled={ask.isPending}>Send</Button><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Interests({ home }: { home: Home }) {
  const act = useAct(), [text, setText] = useState(home.declaration?.text ?? ""), [edit, setEdit] = useState(!home.declaration);
  const save = trpc.funding.declare.useMutation(act("Declaration saved.", () => setEdit(false)));
  return (
    <section className={`${card} space-y-3`}>
      <div><h2 className="text-base font-bold">Conflicts of interest, {home.term}</h2><p className={soft}>Every official declares these at the start of the term and again when something changes. The VPF, the President and the Supervising Council can read them.</p></div>
      {edit ? <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ text }); }}><Field id="fi-text" label="Companies, organisations or people you are connected to. Leave empty if there are none."><Textarea id="fi-text" rows={3} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)} /></Field><Button type="submit" size="sm" className={primary} disabled={save.isPending}>{text.trim() ? "Save my declaration" : "Declare that I have none"}</Button></form>
        : <div className="flex flex-wrap items-start justify-between gap-2"><p className="min-w-0 whitespace-pre-line break-words">{home.declaration?.text || "You declared that you have none."}<span className={`block ${soft}`}>{home.declaration && showPartialDate(home.declaration.on)}</span></p><Button size="sm" variant="outline" onClick={() => setEdit(true)}>Change</Button></div>}
      {home.declarations && home.declarations.length > 0 && <details><summary className="cursor-pointer font-semibold text-[#106E5B]">Declarations of this term ({home.declarations.length})</summary><ul className="divide-y divide-[#E7EFEC] pt-2">{home.declarations.map((x) => <li key={x.userId} className="break-words py-2"><strong>{x.name}</strong>, {x.position}<p className="whitespace-pre-line">{x.text || "None"}</p></li>)}</ul></details>}
    </section>
  );
}
