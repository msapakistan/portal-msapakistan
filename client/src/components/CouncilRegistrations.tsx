import { useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";
import { StateBadge } from "@/components/AssemblyRegister";
import { primary } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

const card = "rounded-xl border border-[#D9E4E1] bg-white p-5", soft = "text-[#5D7086]";

/** The President or Coordinator accepts members into the delegation and sends the Credential Form to the CCC. */
export function CouncilRegistrations() {
  const utils = trpc.useUtils(), q = trpc.assembly.council.get.useQuery(undefined, { retry: false }), [notes, setNotes] = useState<Record<number, string>>({});
  const done = (words: string) => ({ onSuccess: () => { toast.success(words); void utils.assembly.invalidate(); }, onError: (e: { message: string }) => { toast.error(e.message); } });
  const answer = trpc.assembly.answer.useMutation(done("Saved. The member was notified in the portal.")), send = trpc.assembly.council.sendForm.useMutation(done("Credential Form sent to the CCC."));
  const d = q.data;
  if (q.error) return <p role="alert" className="text-sm text-red-700">{q.error.message}</p>;
  if (q.isLoading) return <div className="h-48 animate-pulse rounded-xl bg-white" />;
  if (!d) return <p className={`${card} text-sm ${soft}`}>No assembly is scheduled yet.</p>;
  const now = JSON.stringify(d.people.map((p) => [p.name, p.membershipId, p.role])), stale = d.form && JSON.stringify(d.form.people.map((p) => [p.name, p.membershipId, p.role])) !== now;
  return (
    <div className="grid gap-4 text-sm text-[#1B355E] lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <section className={`${card} space-y-3`}>
        <h2 className="text-base font-bold">Members who registered</h2>
        {!d.applications.length && <p className={soft}>Nobody from {d.council} has registered yet.</p>}
        <ul className="divide-y divide-[#E7EFEC]">{d.applications.map((r) => (
          <li key={r.id} className="space-y-2 py-4 first:pt-0">
            <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-bold">{r.name}</p><p className={`text-xs ${soft}`}>{[r.membershipId, r.programme, r.phone].filter(Boolean).join(", ")}</p></div><StateBadge state={r.state} /></div>
            <p className="whitespace-pre-line break-words">{r.reason}</p>
            {r.needs && <p className={soft}>To plan for: {r.needs}</p>}
            {r.wantsVote && <p className="font-semibold text-[#106E5B]">Would like to be a voting delegate</p>}
            {r.note && <p><strong>Note:</strong> {r.note}</p>}
            {d.mayAnswer && <div className="flex flex-wrap gap-2">
              {r.state !== "accepted" && <Button size="sm" className={primary} disabled={answer.isPending} onClick={() => answer.mutate({ id: r.id, yes: true, note: "" })}>Accept</Button>}
              {r.state !== "declined" && <><Input aria-label={`Note to ${r.name}`} placeholder="Note to the member (optional)" className="h-8 w-full bg-white sm:w-64" maxLength={1000} value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} /><Button size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ id: r.id, yes: false, note: notes[r.id] ?? "" })}>{r.state === "accepted" ? "Remove" : "Decline"}</Button></>}
            </div>}
          </li>
        ))}</ul>
      </section>
      <section className={`${card} space-y-3 lg:sticky lg:top-20`}>
        <h2 className="text-base font-bold">Credential Form</h2>
        <p className={soft}>All participants of {d.council}. Send it to the CCC before the second plenary (8.1.15).</p>
        {d.people.length ? <ol className="list-decimal space-y-1 pl-5">{d.people.map((p) => <li key={p.userId}><strong>{p.name}</strong><span className={`block text-xs ${soft}`}>{p.role}</span></li>)}</ol> : <p>No participants yet.</p>}
        <Link href="/admin/delegation" className="inline-block font-semibold text-[#106E5B] hover:underline">Choose voting delegates</Link>
        {d.form && <p className={stale ? "rounded-md bg-amber-50 px-3 py-2 text-amber-900" : soft}>Sent on {new Date(d.form.at).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "Asia/Karachi" })} by {d.form.by}.{stale && " The list has changed since. Send it again."}</p>}
        {d.mayAnswer && <Button className={`w-full ${primary}`} disabled={!d.people.length || send.isPending || Boolean(d.form && !stale)} onClick={() => send.mutate()}>{d.form ? "Send the new list" : "Send to the CCC"}</Button>}
      </section>
    </div>
  );
}
