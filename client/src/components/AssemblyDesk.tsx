import { useState } from "react";
import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { boardsNeeded, callInput, committeeInput, OBSERVER_KINDS, OC_ROLES, REGISTRATION_STATE, type ObserverKind } from "@shared/assemblyCall";
import { showPartialDate } from "@shared/councilProfile";
import type { AppRouter } from "../../../server/routers";
import { StateBadge } from "@/components/AssemblyRegister";
import { InvitationPackage } from "@/components/InvitationPackage";
import { Field, primary, selectClass, todayHere } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { downloadCsv } from "@/lib/readSpreadsheet";
import { trpc } from "@/lib/trpc";

type Desk = inferRouterOutputs<AppRouter>["assembly"]["desk"];
type Row = Desk["registrations"][number];
const card = "rounded-xl border border-[#D9E4E1] bg-white p-5", soft = "text-[#5D7086]";
const BODY = { oc: "Organizing Committee", eb: "Executive Board" } as const;
const date = (at: string) => new Date(at).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "Asia/Karachi" });
const kindOf = (r: Row) => (r.who === "observer" ? OBSERVER_KINDS[r.kind as ObserverKind].label : r.kind === "official" ? "MSA-Pakistan official" : r.councilName ? "Delegate" : "General member");

const useSave = () => {
  const utils = trpc.useUtils();
  return <T,>(words: string | ((r: T) => string), then?: (r: T) => void) => ({ onSuccess: (r: T) => { toast.success(typeof words === "string" ? words : words(r)); void utils.assembly.invalidate(); then?.(r); }, onError: (e: { message: string }) => { toast.error(e.message); } });
};

/** The registrations, call and committee of one assembly. Those of concluded assemblies stay here to read and download. */
export function AssemblyDesk() {
  const list = trpc.assembly.desks.useQuery(undefined, { retry: false }), [picked, setPicked] = useState<number | null>(null), at = picked ?? list.data?.[0]?.id ?? 0;
  const q = trpc.assembly.desk.useQuery({ sessionId: at }, { enabled: at > 0, retry: false }), d = q.data;
  const problem = list.error ?? q.error;
  if (problem) return <p role="alert" className="text-sm text-red-700">{problem.message}</p>;
  if (list.data && !list.data.length) return <p className={`${card} text-sm ${soft}`}>No assembly has been scheduled yet. Schedule one under NGA / SGA, then open its call here.</p>;
  if (!d) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  return (
    <div className="space-y-4 text-sm text-[#1B355E]">
      {list.data!.length > 1 && <div className="sm:w-80"><Field id="ad-which" label="Assembly"><select id="ad-which" className={selectClass} value={at} onChange={(e) => setPicked(Number(e.target.value))}>{list.data!.map((s) => <option key={s.id} value={s.id}>{s.title}{s.status === "concluded" ? " (archived)" : ""}</option>)}</select></Field></div>}
      {d.assembly.status === "concluded" && <p className="rounded-lg bg-amber-50 px-4 py-2 text-amber-900">{d.assembly.title} was concluded. Its records are archived: you can read and download them.</p>}
      {(d.mayCall || d.call) && <CallCard key={`c${at}-${JSON.stringify(d.call)}`} d={d} />}
      <InvitationPackage key={`p${at}`} kind={d.assembly.kind} files={d.package} manage={d.mayCall ? { sessionId: d.assembly.id, called: d.call !== null, observers: d.call?.observers ?? false } : undefined} />
      <People d={d} />
      <Forms d={d} />
      {(d.mayAccounts || d.committee.length > 0) && <Committee key={`o${at}`} d={d} />}
    </div>
  );
}

function CallCard({ d }: { d: Desk }) {
  const act = useSave(), c = d.call, [edit, setEdit] = useState(!c && d.mayCall);
  const [f, setF] = useState({ opensOn: c?.opensOn ?? todayHere(), closesOn: c?.closesOn ?? "", observers: c?.observers ?? true, about: c?.about ?? "", fees: c?.fees ?? "", places: c?.places ? String(c.places) : "", tell: false });
  const save = trpc.assembly.saveCall.useMutation(act<{ told: number }>((r) => (r.told ? `Saved. ${r.told} members were told in the portal.` : "Saved."), () => setEdit(false)));
  const link = `${window.location.origin}/nga/observer`;
  if (!edit && c) return (
    <section className={`${card} space-y-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">Call for {d.assembly.title}</h2>{d.mayCall && <Button size="sm" variant="outline" onClick={() => setEdit(true)}>Change</Button>}</div>
      <p>Open from <strong>{showPartialDate(c.opensOn)}</strong> to <strong>{showPartialDate(c.closesOn)}</strong>{c.places ? `, ${c.places} places` : ""}.</p>
      {c.observers ? <p className="flex flex-wrap items-center gap-2"><span>Observer form for non-members: <a href="/nga/observer" target="_blank" rel="noreferrer" className="break-all font-semibold text-[#106E5B] hover:underline">{link}</a></span><Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Link copied."))}><Copy className="h-4 w-4" aria-hidden /> Copy</Button></p> : <p className={soft}>The observer form is closed.</p>}
    </section>
  );
  return (
    <form className={`${card} grid gap-4 sm:grid-cols-2`} onSubmit={(e) => { e.preventDefault(); const ready = callInput.safeParse({ ...f, sessionId: d.assembly.id, places: f.places ? Number(f.places) : null }); if (!ready.success) return void toast.error(ready.error.issues[0].message); save.mutate(ready.data); }}>
      <div className="sm:col-span-2"><h2 className="text-base font-bold">{c ? "Change the call" : `Open the call for ${d.assembly.title}`}</h2><p className={soft}>Members register in the portal and their council&apos;s President or Coordinator accepts them. People who are not members use the observer form.</p></div>
      <Field id="ac-from" label="First day"><Input id="ac-from" type="date" required value={f.opensOn} onChange={(e) => setF({ ...f, opensOn: e.target.value })} /></Field>
      <Field id="ac-to" label="Last day"><Input id="ac-to" type="date" required min={f.opensOn} value={f.closesOn} onChange={(e) => setF({ ...f, closesOn: e.target.value })} /></Field>
      <Field id="ac-about" label="What people should know: programme, place to stay, transport" wide><Textarea id="ac-about" rows={4} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} /></Field>
      <Field id="ac-fees" label="Registration fee, and how to pay (optional)"><Textarea id="ac-fees" rows={2} value={f.fees} onChange={(e) => setF({ ...f, fees: e.target.value })} /></Field>
      <Field id="ac-places" label="Places in total (optional)"><Input id="ac-places" type="number" min={1} max={5000} value={f.places} onChange={(e) => setF({ ...f, places: e.target.value })} /></Field>
      <div className="space-y-2 sm:col-span-2">
        <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#138A73]" checked={f.observers} onChange={(e) => setF({ ...f, observers: e.target.checked })} /> Open the observer form for people who are not members</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#138A73]" checked={f.tell} onChange={(e) => setF({ ...f, tell: e.target.checked })} /> Tell all active members in the portal (no email)</label>
      </div>
      <div className="flex gap-2 sm:col-span-2"><Button className={primary} disabled={save.isPending}>{c ? "Save" : "Open the call"}</Button>{c && <Button type="button" variant="outline" onClick={() => setEdit(false)}>Cancel</Button>}</div>
    </form>
  );
}

function People({ d }: { d: Desk }) {
  const [who, setWho] = useState(""), [state, setState] = useState(""), [council, setCouncil] = useState(""), [text, setText] = useState(""), all = d.registrations, q = text.trim().toLowerCase();
  const shown = all.filter((r) => (!who || r.who === who) && (!state || r.state === state) && (!council || r.councilName === council) && (!q || `${r.name} ${r.email} ${r.institution} ${r.membershipId} ${r.ref}`.toLowerCase().includes(q)));
  const ok = all.filter((r) => r.state === "accepted"), count = (f: (r: Row) => boolean) => all.filter(f).length;
  const file = () => downloadCsv(`${d.assembly.title} registrations.csv`, [["Reference", "Name", "Kind", "Council", "Institute or organization", "Programme", "Membership ID", "Email", "Phone", "State", "Organizing Committee", "Executive Board", "Wants to vote", "To plan for", "Fee received", "Arrived", "Registered on", "Reason"],
    ...shown.map((r) => [r.ref, r.name, kindOf(r), r.councilName, r.institution, r.programme, r.membershipId, r.email, r.phone, REGISTRATION_STATE[r.state], r.oc?.by ?? "", r.eb?.by ?? "", r.wantsVote ? "Yes" : "", r.needs, r.paid ? "Yes" : "", r.arrived ? "Yes" : "", r.at.slice(0, 10), r.reason])]);
  return (
    <section className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">Registrations</h2><Button size="sm" variant="outline" disabled={!shown.length} onClick={file}><Download className="h-4 w-4" aria-hidden /> Download list</Button></div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{([["Accepted", `${ok.length}${d.call?.places ? ` of ${d.call.places}` : ""}`], ["Waiting", count((r) => r.state === "waiting")], ["Fee received", ok.filter((r) => r.paid).length], ["Arrived", ok.filter((r) => r.arrived).length]] as const).map(([label, n]) => <div key={label} className="rounded-lg bg-[#F3F8F6] px-4 py-3"><dt className={`text-xs ${soft}`}>{label}</dt><dd className="text-xl font-extrabold tabular-nums">{n}</dd></div>)}</dl>
      <div className="grid gap-2 sm:grid-cols-4">
        <Input aria-label="Search registrations" placeholder="Name, email or reference" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Who" className={selectClass} value={who} onChange={(e) => setWho(e.target.value)}><option value="">Members and observers</option><option value="member">Members</option><option value="observer">Observers</option></select>
        <select aria-label="Council" className={selectClass} value={council} onChange={(e) => setCouncil(e.target.value)}><option value="">All councils</option>{Array.from(new Set(all.map((r) => r.councilName).filter(Boolean))).sort().map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="State" className={selectClass} value={state} onChange={(e) => setState(e.target.value)}><option value="">All states</option>{Object.entries(REGISTRATION_STATE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {!shown.length && <p className={soft}>{all.length ? "Nobody matches." : "Nobody has registered yet."}</p>}
      <ul className="divide-y divide-[#E7EFEC]">{shown.map((r) => <Person key={r.id} r={r} d={d} />)}</ul>
    </section>
  );
}

function Person({ r, d }: { r: Row; d: Desk }) {
  const act = useSave(), [note, setNote] = useState("");
  const answer = trpc.assembly.answer.useMutation(act("Saved.")), observer = trpc.assembly.answerObserver.useMutation(act<{ done: boolean }>((x) => (x.done ? "Saved." : "Approved. The other body still has to answer."))), mark = trpc.assembly.mark.useMutation(act("Saved."));
  const busy = answer.isPending || observer.isPending || mark.isPending, needs = boardsNeeded(r), live = d.assembly.status !== "concluded";
  return (
    <li className="py-3">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2"><span className="min-w-0"><strong>{r.name}</strong><span className={`block text-xs ${soft}`}>{[kindOf(r), r.councilName || r.institution].filter(Boolean).join(", ")}</span></span><StateBadge state={r.state} /></summary>
        <div className="mt-3 space-y-3 rounded-lg bg-[#F7FAF9] p-4">
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">{([["Reference", r.ref], ["Membership ID", r.membershipId], ["Email", r.email], ["Phone", r.phone], ["Institute or organization", r.institution], ["Programme", r.programme], ["To plan for", r.needs], ["Wants to vote", r.wantsVote ? "Yes" : ""], ["Registered", date(r.at)]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="min-w-0 break-words"><dt className={`inline ${soft}`}>{k}: </dt><dd className="inline font-medium">{v}</dd></div>)}</dl>
          <p className="whitespace-pre-line break-words">{r.reason}</p>
          {r.note && <p><strong>Note:</strong> {r.note}</p>}
          {needs.length > 0 && <ul>{needs.map((b) => <li key={b}><strong>{BODY[b]}:</strong> {r[b] ? `${r.state === "declined" && r.log[r.log.length - 1].what.includes(BODY[b]) ? "declined" : "approved"} by ${r[b]!.by} on ${date(r[b]!.at)}` : "has not answered"}{b === "oc" && !r.oc && !d.hasCommittee && live ? ". It has no account for this assembly yet" : ""}</li>)}</ul>}
          {(r.answers.length > 0 || r.mayAnswer) && <Input aria-label="Note" placeholder="Note, sent with the answer (optional)" className="bg-white" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}
          {r.answers.map((b) => <div key={b} className="flex flex-wrap items-center gap-2"><Button size="sm" className={primary} disabled={busy} onClick={() => observer.mutate({ id: r.id, as: b, yes: true, note })}>Approve for the {BODY[b]}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => observer.mutate({ id: r.id, as: b, yes: false, note })}>Decline</Button></div>)}
          {r.mayAnswer && <div className="flex flex-wrap gap-2">{r.state !== "accepted" && <Button size="sm" className={primary} disabled={busy} onClick={() => answer.mutate({ id: r.id, yes: true, note })}>Accept</Button>}{r.state !== "declined" && <Button size="sm" variant="outline" disabled={busy} onClick={() => answer.mutate({ id: r.id, yes: false, note })}>{r.state === "accepted" ? "Remove" : "Decline"}</Button>}</div>}
          {r.state === "accepted" && <div className="flex flex-wrap gap-x-6 gap-y-2">{([["paid", "Fee received"], ["arrived", "Arrived"]] as const).map(([k, label]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#138A73]" disabled={busy || !live} checked={r[k]} onChange={(e) => mark.mutate({ id: r.id, [k]: e.target.checked })} /> {label}</label>)}</div>}
          <ul className={`space-y-0.5 text-xs ${soft}`}>{r.log.map((l, i) => <li key={i}>{date(l.at)}: {l.what}, {l.by}</li>)}</ul>
        </div>
      </details>
    </li>
  );
}

function Forms({ d }: { d: Desk }) {
  const file = () => downloadCsv(`${d.assembly.title} credential forms.csv`, [["Council", "Name", "Membership ID", "Role", "Sent on", "Sent by"], ...d.forms.flatMap((f) => f.people.map((p) => [f.council, p.name, p.membershipId, p.role, f.at.slice(0, 10), f.by]))]);
  return (
    <section className={`${card} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">Credential Forms from councils</h2>{d.forms.length > 0 && <Button size="sm" variant="outline" onClick={file}><Download className="h-4 w-4" aria-hidden /> Download</Button>}</div>
      {!d.forms.length && <p className={soft}>No council has sent its Credential Form yet. It is due before the second plenary (8.1.15).</p>}
      <ul className="divide-y divide-[#E7EFEC]">{d.forms.map((f) => <li key={f.council} className="py-2"><details><summary className="cursor-pointer"><strong>{f.council}</strong>: {f.people.length} {f.people.length === 1 ? "person" : "people"}, sent on {date(f.at)} by {f.by}</summary><ol className="mt-2 list-decimal space-y-0.5 pl-6">{f.people.map((p, i) => <li key={i}>{[p.name, p.membershipId, p.role].filter(Boolean).join(", ")}</li>)}</ol></details></li>)}</ul>
    </section>
  );
}

function Committee({ d }: { d: Desk }) {
  const act = useSave(), empty = { name: "", email: "", role: "Chairperson" as (typeof OC_ROLES)[number], chosenOn: "" }, [f, setF] = useState(empty), [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const add = trpc.assembly.addCommittee.useMutation(act<{ url: string | null; emailed: boolean }>((r) => (r.emailed ? "Account made. The link was emailed." : "Account made."), (r) => { if (r.url) setLink({ name: f.name, url: r.url }); setF({ ...empty, role: "Member" }); }));
  const archive = trpc.assembly.archiveCommittee.useMutation(act("Archived. This account can't sign in any more."));
  return (
    <section className={`${card} space-y-4`}>
      <div><h2 className="text-base font-bold">Organizing Committee accounts</h2><p className={soft}>For {d.assembly.title} only. They see these registrations and nothing else of the officials. When the assembly is concluded they are archived by themselves.</p></div>
      {d.committee.length > 0 && <ul className="divide-y divide-[#E7EFEC]">{d.committee.map((c) => <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 break-words"><strong>{c.name}</strong>, {c.role}<span className={`block text-xs ${soft}`}>{c.email}. Chosen on {showPartialDate(c.chosenOn)}{c.archivedAt ? `. Archived on ${date(c.archivedAt)}` : ""}</span></span>{!c.archivedAt && d.mayAccounts && <Button size="sm" variant="outline" disabled={archive.isPending} onClick={() => { if (window.confirm(`Archive the account of ${c.name}? They can't sign in any more.`)) archive.mutate({ sessionId: d.assembly.id, id: c.id }); }}>Archive</Button>}</li>)}</ul>}
      {link && <div className="space-y-2 rounded-lg border border-[#BFE3D7] bg-[#F1FAF7] p-4"><p>Send this link to <strong>{link.name}</strong>. With it they choose a password and sign in. It works once, so give it to nobody else.</p><p className="break-all font-mono text-xs">{link.url}</p><Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(link.url).then(() => toast.success("Link copied."))}><Copy className="h-4 w-4" aria-hidden /> Copy the link</Button></div>}
      {d.mayAccounts && <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const ready = committeeInput.safeParse({ ...f, sessionId: d.assembly.id }); if (!ready.success) return void toast.error(ready.error.issues[0].message); add.mutate(ready.data); }}>
        <Field id="oc-name" label="Name"><Input id="oc-name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field id="oc-email" label="Email, not one of a member's account"><Input id="oc-email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field id="oc-role" label="Role"><select id="oc-role" className={selectClass} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as typeof f.role })}>{OC_ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field id="oc-on" label="Chosen by two thirds of the EBTO on (Constitution 6.7)"><Input id="oc-on" type="date" required max={todayHere()} value={f.chosenOn} onChange={(e) => setF({ ...f, chosenOn: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Button className={primary} disabled={add.isPending}>Make the account</Button></div>
      </form>}
    </section>
  );
}
