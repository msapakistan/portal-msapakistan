import { useState } from "react";
import { DecisionDialog, primary, showDay } from "@/components/forms/parts";
import { lcName } from "@/components/TermCouncil";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PersonPick, type Person } from "@/components/registry/parts";
import { downloadCsv } from "@/lib/readSpreadsheet";
import { trpc } from "@/lib/trpc";
import { card, useDone, type ElectionData } from "./parts";

/** A member's own place among the voters. */
export function MyVote({ e }: { e: ElectionData }) {
  const done = useDone();
  const apply = trpc.elections.applyToVote.useMutation(done("Your council's President was asked.")), cancel = trpc.elections.withdrawApplication.useMutation(done("Withdrawn."));
  const { me } = e, until = showDay(e.votersUntil);
  const body = me.voter ? <p className="font-semibold text-[#106E5B]">You are a voter of {me.council}.{e.stage === "open" ? " Ballots appear here when they open." : ""}</p>
    : me.applied ? <><p>{me.applied.declined ? <>{me.council} did not choose you as a voter: {me.applied.declined}</> : `You applied to vote for ${me.council}. Its President chooses the voters until ${until}.`}</p>{e.stage === "open" && !me.applied.declined && <Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => cancel.mutate({ electionId: e.id })}>Withdraw</Button>}</>
      : me.mayApply ? <><p>{me.council} has {me.votes} votes. Apply until {until} to be one of its voters. Your council&apos;s President chooses who votes.</p><Button className={primary} disabled={apply.isPending} onClick={() => apply.mutate({ electionId: e.id })}>Apply to vote</Button></>
        : !me.council ? null : me.votes === 1 && e.stage === "open" ? <p>{me.council} has one vote. Its President or Coordinator casts it, or chooses who does.</p>
          : e.stage === "open" && !e.registering ? <p>Applications to vote closed on {until}.</p> : null;
  return body && !e.register ? <section className={`${card} flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-[#1B355E]`}>{body}</section> : null;
}

/** The council's President or Coordinator chooses who votes. */
export function CouncilVoters({ e }: { e: ElectionData }) {
  const r = e.register!;
  const [chosen, setChosen] = useState<number[]>(r.voters), [plenary, setPlenary] = useState<number | null>(r.plenaryUserId), [proxy, setProxy] = useState(r.proxyTo ?? ""), [text, setText] = useState(""), [refuse, setRefuse] = useState<number | null>(null);
  const done = useDone(), save = trpc.elections.saveVoters.useMutation(done("Voters saved.")), decline = trpc.elections.declineVoter.useMutation(done("Saved.", () => setRefuse(null)));
  const single = r.votes === 1, may = !r.closed, needPlenary = r.plenary && !proxy;
  const toggle = (id: number) => { const next = single ? [id] : chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]; setChosen(next); if (r.plenary && (plenary === null || !next.includes(plenary))) setPlenary(next[0] ?? null); };
  const shown = r.people.filter((p) => `${p.name} ${p.membershipId ?? ""}`.toLowerCase().includes(text.trim().toLowerCase()));
  const same = r.chosen && [...chosen].sort().join() === [...r.voters].sort().join() && plenary === r.plenaryUserId && proxy === (r.proxyTo ?? "");
  const head = `${r.type ?? "Your council"}: ${r.votes} election vote${r.votes === 1 ? "" : "s"}${r.plenary ? " and one vote in plenary" : ", no vote in plenary"}`;
  return (
    <section className={`space-y-4 ${card} p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-bold text-[#1B355E]">Voters of {r.council}</h2><p role="status" className={`text-sm font-semibold ${chosen.length > r.votes ? "text-red-700" : "text-[#106E5B]"}`}>{chosen.length} of {r.votes} chosen</p></div>
      <p className="text-sm text-[#5D7086]">{r.type ? head : "The National Office has not recorded your council's category yet, so it has no votes. Please ask them to set it."}.{r.reason && ` ${r.reason}.`}</p>
      {r.votes > 0 && (
        <>
          <p className="text-sm text-[#1B355E]">{r.closed ? `The voters are final since ${showDay(e.votersUntil)}. Ask the election commission for a change.` : single ? `You cast your council's vote yourself, or choose one member to do it. Save before ${showDay(e.votersUntil)}.` : `Choose from the members who applied, until ${showDay(e.votersUntil)}. Council officials should come first (bylaws 8.7.5).${r.chosen ? "" : " Until you save, only you can vote."}`}</p>
          {may && r.people.length > 8 && <Input aria-label="Search people" placeholder="Name or membership ID" value={text} onChange={(x) => setText(x.target.value)} className="max-w-sm" />}
          <ul className="max-h-96 divide-y divide-[#E7EFEC] overflow-y-auto rounded-lg border border-[#D9E4E1]">{shown.filter((p) => may || chosen.includes(p.id)).map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 pr-3 text-sm">
              <label className={`flex min-h-12 min-w-0 flex-1 basis-52 items-center gap-3 px-4 py-2 ${may ? "cursor-pointer" : ""}`}><input type={single ? "radio" : "checkbox"} name="voter" className="h-4 w-4 accent-[#106E5B]" disabled={!may || (!single && !chosen.includes(p.id) && chosen.length >= r.votes)} checked={chosen.includes(p.id)} onChange={() => toggle(p.id)} /><span className="min-w-0 break-words"><strong className="text-[#1B355E]">{p.id === r.head?.id ? `${p.name} (you)` : p.name}</strong><span className="block text-xs text-[#5D7086]">{[p.position, p.membershipId, p.applied && "applied"].filter(Boolean).join(" · ")}</span></span></label>
              {p.declined ? <span className="text-xs text-[#5D7086]">Declined: {p.declined}</span> : may && !single && p.applied && !chosen.includes(p.id) && !r.voters.includes(p.id) && <Button size="sm" variant="ghost" onClick={() => setRefuse(p.id)}>Decline</Button>}
            </li>))}{!shown.length && <li className="p-4 text-sm text-[#5D7086]">Nobody matches.</li>}</ul>
          {r.plenary && <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="v-plenary">Who casts the plenary vote</Label><select id="v-plenary" className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" disabled={!may} value={plenary ?? ""} onChange={(x) => setPlenary(Number(x.target.value) || null)}><option value="">Nobody</option>{chosen.map((id) => <option key={id} value={id}>{r.people.find((p) => p.id === id)?.name}</option>)}</select></div>
            {r.type === "Permanent LC" && <div className="space-y-1"><Label htmlFor="v-proxy">If your council is absent</Label><select id="v-proxy" className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" disabled={!may} value={proxy} onChange={(x) => setProxy(x.target.value)}><option value="">We vote ourselves</option>{e.register!.others.map((c) => <option key={c} value={c}>{lcName(c)} votes for us on changes of the bylaws</option>)}</select></div>}
          </div>}
          {may && <Button className={primary} disabled={save.isPending || same || chosen.length > r.votes || (needPlenary && chosen.length > 0 && !plenary)} onClick={() => save.mutate({ electionId: e.id, council: null, userIds: chosen, plenaryUserId: r.plenary ? plenary : null, proxyTo: proxy || null })}>{save.isPending ? "Saving…" : same ? "Saved" : "Save voters"}</Button>}
        </>
      )}
      {refuse !== null && <DecisionDialog title={`Decline ${r.people.find((p) => p.id === refuse)?.name}`} hint="They see the reason." needsNote confirm="Decline" busy={decline.isPending} onClose={() => setRefuse(null)} onSave={(reason) => decline.mutate({ electionId: e.id, userId: refuse, reason })} />}
    </section>
  );
}

/** Every council with its votes and voters. The commission can correct both. */
export function AllVoters({ e }: { e: ElectionData }) {
  const q = trpc.elections.voters.useQuery({ electionId: e.id }, { retry: false });
  const [text, setText] = useState(""), [only, setOnly] = useState(true), [edit, setEdit] = useState<NonNullable<typeof q.data>[number] | null>(null);
  const all = q.data ?? [], shown = all.filter((c) => (!only || c.votes > 0) && c.council.toLowerCase().includes(text.trim().toLowerCase()));
  const sum = all.reduce((n, c) => n + c.count, 0), plenary = all.filter((c) => c.plenary).length;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-[#1B355E]">Voters of every council</h2><p className="text-sm text-[#5D7086]">{sum} voters, {plenary} plenary votes, quorum {Math.ceil(plenary / 3)}</p></div>
      <div className="flex flex-wrap items-center gap-3"><Input aria-label="Search councils" placeholder="Search councils" className="w-full bg-white sm:w-64" value={text} onChange={(x) => setText(x.target.value)} /><label className="flex items-center gap-2 text-sm text-[#1B355E]"><input type="checkbox" className="h-4 w-4 accent-[#106E5B]" checked={only} onChange={(x) => setOnly(x.target.checked)} /> Only councils with a vote</label>
        {e.runs && <Button size="sm" variant="outline" onClick={() => downloadCsv("voters.csv", [["Council", "Category", "Election votes", "Plenary vote", "Voters", "Casts the plenary vote"], ...all.map((c) => [c.council, c.type ?? "", String(c.votes), c.plenary ? "Yes" : "No", c.names.join("; "), c.plenaryVoter ?? ""])])}>Download list</Button>}</div>
      {q.error && <p role="alert" className="text-sm text-red-700">{q.error.message}</p>}
      <ul className={`divide-y divide-[#E7EFEC] ${card}`}>{shown.map((c) => (
        <li key={c.institute} className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm">
          <div className="min-w-0 flex-1 basis-60"><p className="break-words font-bold text-[#1B355E]">{lcName(c.council)}</p><p className="text-[#5D7086]">{c.type ?? "No category yet"}{c.reason && `. ${c.reason}`}</p>{c.names.length > 0 && <p className="break-words text-[#1B355E]">{c.names.join(", ")}</p>}</div>
          <div className="text-right text-[#1B355E]"><p>{c.count} of {c.votes} votes{c.plenary && " + plenary"}</p>{!c.chosen && c.count > 0 && <p className="text-xs text-[#5D7086]">Not chosen yet</p>}{c.waiting > 0 && <p className="text-xs text-amber-800">{c.waiting} applied</p>}{e.runs && e.stage !== "finished" && <Button size="sm" variant="ghost" onClick={() => setEdit(c)}>Change</Button>}</div>
        </li>))}{!shown.length && !q.isLoading && <li className="p-6 text-center text-sm text-[#5D7086]">{all.length ? "No council has a vote yet. Record each council's category on its page under Local Councils." : "No councils yet."}</li>}</ul>
      {edit && <EditRights electionId={e.id} c={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function EditRights({ electionId, c, onClose }: { electionId: number; c: { council: string; institute: string; votes: number; plenary: boolean; reason: string }; onClose: () => void }) {
  const [votes, setVotes] = useState(String(c.votes)), [plenary, setPlenary] = useState(c.plenary), [reason, setReason] = useState(c.reason), [voter, setVoter] = useState<Person | null>(null);
  const done = useDone(), set = trpc.elections.setRights.useMutation(done("Saved.", onClose)), name = trpc.elections.saveVoters.useMutation(done("Voter saved.", onClose));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle className="break-words pr-6">{c.council}</DialogTitle><DialogDescription>A council can lose its votes for a missing annual report, missed fees or membership reports, or a debt over PKR 2,000 (bylaws 8.7.6, Annex 2).</DialogDescription></DialogHeader>
      <div className="space-y-1"><Label htmlFor="r-votes">Election votes</Label><Input id="r-votes" type="number" min={0} max={100} value={votes} onChange={(e) => setVotes(e.target.value)} /></div>
      <label className="flex items-center gap-2 text-sm text-[#1B355E]"><input type="checkbox" className="h-4 w-4 accent-[#106E5B]" checked={plenary} onChange={(e) => setPlenary(e.target.checked)} /> Has a vote in plenary</label>
      <div className="space-y-1"><Label htmlFor="r-reason">Reason, for the CCC report</Label><Input id="r-reason" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      <div className="flex flex-wrap gap-2"><Button className={primary} disabled={set.isPending || reason.trim().length < 3} onClick={() => set.mutate({ electionId, council: c.institute, rights: { votes: Number(votes) || 0, plenary, reason } })}>Save votes</Button>{c.reason && <Button variant="outline" disabled={set.isPending} onClick={() => set.mutate({ electionId, council: c.institute, rights: null })}>Back to what its category gives</Button>}</div>
      <div className="space-y-2 border-t border-[#E7EFEC] pt-4"><PersonPick id="r-voter" label="Name one voter for this council" value={voter} onPick={setVoter} hint="Use this when the council has no President or Coordinator in the portal. It replaces the council's voters." /><Button variant="outline" disabled={!voter || name.isPending} onClick={() => name.mutate({ electionId, council: c.institute, userIds: [voter!.id], plenaryUserId: c.plenary ? voter!.id : null, proxyTo: null })}>Save this voter</Button></div>
    </DialogContent></Dialog>
  );
}
