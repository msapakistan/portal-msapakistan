import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Pencil, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { announcement, ELECTION_MAJORITY, ELECTORATE, ITEM_PRESETS, voteItemInput, type VoteItemInput } from "@shared/elections";
import { control, DecisionDialog, primary } from "@/components/forms/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { Ballot } from "./Ballot";
import { card, nameIn, Pill, useDone, type ElectionData, type Item } from "./parts";
import { Result } from "./Result";

/** Everything that is voted on, in order. Voters vote here, and the commission opens and closes each ballot. */
export function Votes({ e }: { e: ElectionData }) {
  const [edit, setEdit] = useState<Item | VoteItemInput | null>(null), [opening, setOpening] = useState<Item | null>(null), [voiding, setVoiding] = useState<Item | null>(null);
  const done = useDone(), move = trpc.elections.moveItem.useMutation(done(null)), remove = trpc.elections.removeItem.useMutation(done("Taken out.")), close = trpc.elections.closeRound.useMutation(done("Ballot closed.")), announce = trpc.elections.announce.useMutation(done("Result announced.")), cancel = trpc.elections.voidRound.useMutation(done("Declared void.", () => setVoiding(null)));
  const sections = Array.from(new Set(e.items.map((i) => i.section))), ballots = e.items.flatMap((i) => i.rounds.filter((r) => !r.closedAt).flatMap((r) => r.mine.map((unit) => ({ i, r, unit }))));
  const at = (i: Item) => ({ electionId: e.id, itemId: i.id }), works = e.runs && e.stage !== "finished";
  return (
    <div className="space-y-6">
      {ballots.length > 0 && <div className="grid gap-4 lg:grid-cols-2">{ballots.map(({ i, r, unit }) => <Ballot key={`${i.id}-${r.n}-${unit.unit}`} electionId={e.id} item={i} round={r} unit={unit} />)}</div>}
      {e.stage === "voting" && !ballots.length && !e.runs && <p className={`${card} p-6 text-sm text-[#5D7086]`}>{e.items.some((i) => i.rounds.some((r) => !r.closedAt)) ? "A ballot is open, but you don't have a vote in it." : "No ballot is open now. This page updates by itself when one opens."}</p>}
      {works && <div className="flex flex-wrap items-center gap-2"><Label htmlFor="add-vote" className="text-sm">Add a vote</Label><select id="add-vote" className={`${control} max-w-sm`} value="" onChange={(x) => setEdit(ITEM_PRESETS[Number(x.target.value)].item)}><option value="">Choose a kind</option>{ITEM_PRESETS.map((p, n) => <option key={n} value={n}>{p.label}</option>)}</select></div>}
      {sections.map((s) => <section key={s} className="space-y-3"><h2 className="font-bold text-[#1B355E]">{s}</h2>
        {e.items.filter((i) => i.section === s).map((i) => {
          const open = i.rounds.find((r) => !r.closedAt), closed = i.rounds.filter((r) => r.closedAt), last = [...closed].reverse().find((r) => !r.voided), silent = Boolean(last && !last.announced);
          const more = i.kind === "motion" ? !last : i.seatsLeft > 0;
          return (
            <article key={i.id} className={`space-y-3 ${card} p-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-60"><h3 className="break-words text-sm font-bold text-[#1B355E]">{i.title}{i.seats > 1 && ` (${i.seats} seats)`}</h3><p className="text-xs text-[#5D7086]">{i.electorate === "election" ? "Secret ballot of all voters" : `${ELECTORATE[i.electorate]}${i.open ? "" : ", secret"}`}{i.kind === "people" && ` · ${i.candidates.filter((c) => c.contests).length} candidates`}</p></div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {open && <Pill tone="bg-amber-100 text-amber-900">Open: {open.voted} of {open.electors} voted</Pill>}
                  {silent && <Pill tone="bg-sky-100 text-sky-900">Only the commission sees this</Pill>}
                  {works && !i.rounds.some((r) => !r.voided) && <><Button size="icon" variant="ghost" aria-label={`Move ${i.title} up`} onClick={() => move.mutate({ ...at(i), by: -1 })}><ArrowUp className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`Move ${i.title} down`} onClick={() => move.mutate({ ...at(i), by: 1 })}><ArrowDown className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`Change ${i.title}`} onClick={() => setEdit(i)}><Pencil className="h-4 w-4" /></Button>{!i.rounds.length && <Button size="icon" variant="ghost" aria-label={`Take out ${i.title}`} onClick={() => remove.mutate(at(i))}><Trash2 className="h-4 w-4 text-red-700" /></Button>}</>}
                </div>
              </div>
              {i.kind === "motion" && i.text && !open && <details className="text-sm"><summary className="cursor-pointer font-semibold text-[#106E5B]">Read the text</summary><p className="mt-2 whitespace-pre-wrap break-words text-[#1B355E]">{i.text}</p></details>}
              {open && e.runs && open.missing.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-semibold text-[#106E5B]">{open.missing.length} still to vote</summary><p className="mt-1 break-words text-[#1B355E]">{open.missing.join(", ")}</p></details>}
              {closed.map((r) => <Result key={r.n} item={i} round={r} />)}
              {last?.announced && i.kind === "people" && last.result?.rows.filter((x) => x.elected).map((x) => { const said = announcement(nameIn(i, x.id), i.title, i.majority, e.term); return e.runs && <p key={x.id} className="flex items-start justify-between gap-2 rounded-lg bg-[#F0F7F4] p-3 text-sm text-[#1B355E]"><span className="min-w-0 break-words">{said}</span><Button size="icon" variant="ghost" aria-label="Copy the announcement" onClick={() => void navigator.clipboard.writeText(said).then(() => toast.success("Copied."))}><Copy className="h-4 w-4" /></Button></p>; })}
              {works && e.stage === "voting" && <div className="flex flex-wrap gap-2">
                {open ? <Button className={primary} disabled={close.isPending} onClick={() => { if (!open.missing.length || open.voted === 0 || window.confirm(`${open.missing.length} votes are still missing. Close the ballot?`)) close.mutate(at(i)); }}>Close ballot</Button>
                  : <>{silent && <Button className={primary} disabled={announce.isPending} onClick={() => announce.mutate(at(i))}>Announce result</Button>}{more && <Button className={silent ? "" : primary} variant={silent ? "outline" : "default"} onClick={() => setOpening(i)}>{last ? "Open another round" : "Open ballot"}</Button>}</>}
                {(open || last) && <Button variant="ghost" onClick={() => setVoiding(i)}>Declare void</Button>}
              </div>}
            </article>);
        })}
      </section>)}
      {!e.items.length && <p className={`${card} p-8 text-center text-sm text-[#5D7086]`}>Nothing to vote on yet.</p>}
      {edit && <ItemForm electionId={e.id} item={edit} onClose={() => setEdit(null)} />}
      {opening && <OpenDialog electionId={e.id} item={opening} onClose={() => setOpening(null)} />}
      {voiding && <DecisionDialog title="Declare this vote void" hint="Use this when a mistake or fraud is suspected (bylaws 8.7.13). The void vote stays on record, and you can open a new one." needsNote confirm="Declare void" busy={cancel.isPending} onClose={() => setVoiding(null)} onSave={(reason) => cancel.mutate({ ...at(voiding), reason })} />}
    </div>
  );
}

function OpenDialog({ electionId, item, onClose }: { electionId: number; item: Item; onClose: () => void }) {
  const last = [...item.rounds].reverse().find((r) => r.closedAt && !r.voided), elected = item.rounds.filter((r) => !r.voided).flatMap((r) => r.result?.rows.filter((x) => x.elected).map((x) => x.id) ?? []);
  const people = item.candidates.filter((c) => c.contests && !elected.includes(c.id));
  // After a round without a majority, the two with the most votes go on, and everyone level with the second.
  const rows = last?.result?.rows.filter((r) => !r.elected) ?? [], line = rows[Math.min(item.seatsLeft, rows.length - 1)]?.votes ?? 0;
  const [chosen, setChosen] = useState<number[]>(last && rows.length > 1 ? rows.filter((r) => r.votes >= line).map((r) => r.id) : people.map((c) => c.id));
  const open = trpc.elections.openRound.useMutation(useDone()("The ballot is open.", onClose));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <DialogHeader><DialogTitle className="break-words pr-6">Open the ballot</DialogTitle><DialogDescription>{item.title}. {ELECTION_MAJORITY[item.majority]}.</DialogDescription></DialogHeader>
      {item.kind === "people" && <><p className="text-sm text-[#1B355E]">{last ? "Candidates of the next round" : "Candidates on the ballot"}{item.seatsLeft > 1 && `, for ${item.seatsLeft} seats`}</p>{people.length ? <ul className="space-y-1">{people.map((c) => <li key={c.id}><label className="flex min-h-9 items-center gap-2 text-sm text-[#1B355E]"><input type="checkbox" className="h-4 w-4 accent-[#106E5B]" checked={chosen.includes(c.id)} onChange={() => setChosen(chosen.includes(c.id) ? chosen.filter((x) => x !== c.id) : [...chosen, c.id])} />{c.name}</label></li>)}</ul> : <p className="text-sm text-amber-800">{item.checked ? "No valid candidate. The CCC has to release its final report first." : "Add a candidate first, in the Candidates tab."}</p>}</>}
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button className={primary} disabled={open.isPending || (item.kind === "people" && !chosen.length)} onClick={() => open.mutate({ electionId, itemId: item.id, candidateIds: chosen })}>Open ballot</Button></div>
    </DialogContent></Dialog>
  );
}

function ItemForm({ electionId, item, onClose }: { electionId: number; item: Item | VoteItemInput; onClose: () => void }) {
  const [d, setD] = useState<VoteItemInput>({ section: item.section, title: item.title, kind: item.kind, position: item.position, seats: item.seats, majority: item.majority, electorate: item.electorate, open: item.open, proxies: item.proxies, candidatures: item.candidatures, text: item.text }), [error, setError] = useState("");
  const set = (x: Partial<VoteItemInput>) => setD((v) => ({ ...v, ...x }));
  const save = trpc.elections.saveItem.useMutation({ ...useDone()("Saved.", onClose), onError: (e) => setError(e.message) });
  const tick = (key: "open" | "proxies" | "candidatures", label: string) => <label className="flex items-center gap-2 text-sm text-[#1B355E]"><input type="checkbox" className="h-4 w-4 accent-[#106E5B]" checked={d[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}</label>;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>{"id" in item ? "Change this vote" : "Add a vote"}</DialogTitle><DialogDescription>{d.kind === "motion" ? "Voters answer in favour, against or abstain." : "Voters choose among the candidates."}</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const r = voteItemInput.safeParse(d); if (!r.success) return setError(r.error.issues[0].message); setError(""); save.mutate({ electionId, itemId: "id" in item ? item.id : null, item: r.data }); }}>
        <div className="space-y-1"><Label htmlFor="i-title">{d.kind === "motion" ? "What is voted on" : "Position"}</Label><Input id="i-title" value={d.title} onChange={(e) => set({ title: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="i-section">Section</Label><Input id="i-section" value={d.section} onChange={(e) => set({ section: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="i-text">Text that voters read</Label><Textarea id="i-text" rows={d.kind === "motion" ? 7 : 3} value={d.text} onChange={(e) => set({ text: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="i-who">Who votes</Label><select id="i-who" className={control} value={d.electorate} onChange={(e) => set({ electorate: e.target.value as VoteItemInput["electorate"], ...(e.target.value === "election" ? { open: false, proxies: false } : {}) })}>{Object.entries(ELECTORATE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="i-majority">Majority</Label><select id="i-majority" className={control} value={d.majority} onChange={(e) => set({ majority: e.target.value as VoteItemInput["majority"] })}>{Object.entries(ELECTION_MAJORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {d.kind === "people" && <div className="space-y-1"><Label htmlFor="i-seats">Seats</Label><Input id="i-seats" type="number" min={1} max={20} value={d.seats} onChange={(e) => set({ seats: Number(e.target.value) })} /></div>}
        <div className="space-y-2">{d.electorate !== "election" && tick("open", "Show how each council voted once the result is announced")}{d.electorate === "plenary" && tick("proxies", "An absent Permanent LC may vote by proxy")}{d.kind === "people" && tick("candidatures", "Members can send their candidature here")}</div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" className={primary} disabled={save.isPending}>Save</Button></div>
      </form>
    </DialogContent></Dialog>
  );
}

/** Full-screen view for the hall: the open ballot and how many have voted, or the result announced last. */
export function Screen({ e, onClose }: { e: ElectionData; onClose: () => void }) {
  useEffect(() => { const key = (x: KeyboardEvent) => x.key === "Escape" && onClose(); window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key); }, [onClose]);
  const live = e.items.flatMap((i) => i.rounds.filter((r) => !r.closedAt).map((r) => ({ i, r })));
  const last = e.items.flatMap((i) => i.rounds.filter((r) => r.announced && !r.voided).map((r) => ({ i, r }))).sort((a, b) => (b.r.closedAt ?? "").localeCompare(a.r.closedAt ?? ""))[0];
  return (
    <div role="dialog" aria-modal="true" aria-label="Hall screen" className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-white p-6 sm:p-12">
      <div className="flex items-start justify-between gap-4"><p className="text-xl font-bold text-[#106E5B] sm:text-2xl">{e.title}</p><Button autoFocus variant="ghost" size="icon" aria-label="Close the screen" onClick={onClose}><X className="h-6 w-6" /></Button></div>
      <div className="my-auto space-y-12 py-8">
        {live.map(({ i, r }) => <div key={i.id} className="space-y-5"><h2 className="break-words text-4xl font-extrabold text-[#1B355E] sm:text-6xl">{i.title}</h2>{i.kind === "people" && <p className="text-2xl text-[#1B355E] sm:text-3xl">{r.candidates.map((id) => nameIn(i, id)).join(" · ")}</p>}<p className="text-3xl font-bold text-[#106E5B]" aria-live="polite">{r.voted} of {r.electors} votes cast</p><div className="h-5 rounded-full bg-[#E7EFEC]"><div className="h-5 rounded-full bg-[#138A73] transition-all" style={{ width: `${r.electors ? (r.voted / r.electors) * 100 : 0}%` }} /></div></div>)}
        {!live.length && (last ? <div className="mx-auto max-w-4xl space-y-6"><h2 className="break-words text-4xl font-extrabold text-[#1B355E] sm:text-5xl">{last.i.title}</h2><div className="[&_*]:!text-xl"><Result item={last.i} round={{ ...last.r, votes: null }} /></div></div> : <p className="text-center text-3xl text-[#5D7086]">The next ballot opens soon.</p>)}
      </div>
    </div>
  );
}
