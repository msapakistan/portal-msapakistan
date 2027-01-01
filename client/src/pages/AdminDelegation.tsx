import { useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { isCouncilBoard } from "@shared/councilAccess";
import { OFFICIAL_POSITION_LABELS } from "@shared/officialPositions";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import { showDate } from "@/components/MemberProfileSheet";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

type Data = inferRouterOutputs<AppRouter>["admin"]["councilMembers"]["delegation"]["get"];

/** The LC President names the council's voting delegates and who casts its plenary vote. */
export default function AdminDelegation() {
  const { user, loading } = useAuth();
  const allowed = isCouncilBoard(user);
  const query = trpc.admin.councilMembers.delegation.get.useQuery(undefined, { enabled: allowed, retry: false, refetchOnWindowFocus: false });
  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  const d = query.data;
  const problem = !d ? null
    : !d.assembly ? "No General Assembly is scheduled yet. You can choose your delegates here once the National Office schedules one."
      : !d.type || !d.limit ? "The National Office has not recorded your council's category yet, so the number of delegates isn't known. Please ask them to set it on your council's page."
        : d.limit.delegates === 0 ? `A ${d.type} sends no voting delegates to this assembly.` : null;
  return (
    <div className="space-y-5 py-6">
      <PageHeader title="Assembly delegation" description={d?.assembly ? `${d.assembly.title}${d.assembly.venue ? `, ${d.assembly.venue}` : ""}. Delegates of ${d.council}.` : "Your council's voting delegates for the General Assembly."} />
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {problem && <p className="rounded-xl border border-[#D9E4E1] bg-white p-6 text-sm text-[#42566E]">{problem}</p>}
      {d && !problem && <Chooser key={d.sent?.at ?? "new"} data={d} />}
    </div>
  );
}

function Chooser({ data: d }: { data: Data }) {
  const utils = trpc.useUtils();
  const max = d.limit!.delegates, hasVote = d.limit!.plenary;
  const known = new Set(d.people.map((p) => p.id));
  const [chosen, setChosen] = useState<number[]>(d.sent ? d.sent.userIds.filter((id) => known.has(id)) : known.has(d.me) && d.maySend ? [d.me] : []);
  const [voter, setVoter] = useState<number | null>(d.sent ? d.sent.plenaryUserId : hasVote && d.maySend ? d.me : null);
  const [text, setText] = useState("");
  const save = trpc.admin.councilMembers.delegation.save.useMutation({
    onSuccess: () => { toast.success("Delegation sent to the National Office."); void utils.admin.councilMembers.delegation.invalidate(); void utils.member.seat.invalidate(); void utils.modulePermissions.myAccess.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const may = d.maySend && !d.closed;
  const q = text.trim().toLowerCase();
  const people = d.people.filter((p) => may || chosen.includes(p.id));
  const shown = people.filter((p) => !q || p.name.toLowerCase().includes(q) || p.membershipId?.toLowerCase().includes(q))
    .sort((a, b) => Number(b.id === d.me) - Number(a.id === d.me));
  const name = (id: number) => (id === d.me ? "Myself" : d.people.find((p) => p.id === id)?.name ?? "");
  const validVoter = voter !== null && chosen.includes(voter);
  const full = chosen.length >= max;
  const changed = !d.sent || voter !== d.sent.plenaryUserId || [...chosen].sort().join() !== [...d.sent.userIds].sort().join();

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_20rem] lg:items-start">
      <section className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold text-[#1B355E]">Voting delegates</h2>
          <p role="status" className={`text-sm font-semibold ${chosen.length > max ? "text-red-700" : "text-[#106E5B]"}`}>{chosen.length} of {max} chosen</p>
        </div>
        <p className="text-sm text-[#5D7086]">A {d.type} can have up to {max} voting delegate{max === 1 ? "" : "s"}{max > 1 ? ", counting you" : ""}.</p>
        {may && <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#5D7086]" aria-hidden /><Input aria-label="Search your members" placeholder="Name or membership ID" value={text} onChange={(e) => setText(e.target.value)} className="pl-8" /></div>}
        <ul className="max-h-[28rem] divide-y divide-[#E7EFEC] overflow-y-auto">
          {shown.map((p) => {
            const on = chosen.includes(p.id);
            return (
              <li key={p.id}>
                <label className={`flex items-center gap-3 px-1 py-2.5 text-sm ${may && (on || !full) ? "cursor-pointer hover:bg-[#F6F9F8]" : ""}`}>
                  {may && <Checkbox checked={on} disabled={!on && full} onCheckedChange={() => setChosen((c) => (on ? c.filter((id) => id !== p.id) : [...c, p.id]))} />}
                  <span className={!on && full && may ? "opacity-60" : ""}><span className="font-semibold text-[#1B355E]">{p.name}{p.id === d.me && " (you)"}</span><span className="block text-xs text-[#5D7086]">{[p.position && (OFFICIAL_POSITION_LABELS as Record<string, string>)[p.position], p.membershipId].filter(Boolean).join(", ") || "Member"}</span></span>
                </label>
              </li>
            );
          })}
          {!shown.length && <li className="py-8 text-center text-sm text-[#5D7086]">{q ? "No one matches." : may ? "No active members of your council are in the portal yet." : "No delegation has been sent yet."}</li>}
        </ul>
      </section>
      <section className="space-y-4 rounded-xl border border-[#D9E4E1] bg-white p-5 lg:sticky lg:top-20">
        {hasVote ? (
          <div className="space-y-1">
            <Label htmlFor="plenary-voter" className="font-bold text-[#1B355E]">Plenary vote</Label>
            <p className="text-sm text-[#5D7086]">Your council has one vote in plenary sessions. Cast it yourself, or choose a proxy from your delegates.</p>
            <select id="plenary-voter" className="h-10 w-full rounded-md border border-input bg-white px-2 text-sm" disabled={!may} value={validVoter ? voter : ""} onChange={(e) => setVoter(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Choose a delegate</option>
              {chosen.map((id) => <option key={id} value={id}>{name(id)}</option>)}
            </select>
          </div>
        ) : <p className="text-sm text-[#5D7086]">A {d.type} has no vote in plenary sessions. Its delegates vote in elections only.</p>}
        {d.sent && <p className="text-sm text-[#42566E]">Sent by {d.sent.by} on {showDate(d.sent.at)}.</p>}
        {d.closesOn && <p className="text-sm text-[#42566E]">{d.closed ? `Changes closed after ${showDate(d.closesOn)}. Ask the National Office if something must change.` : `You can change this until ${showDate(d.closesOn)}.`}</p>}
        {!d.maySend && <p className="text-sm text-[#42566E]">Only the council&apos;s President or Coordinator can change the delegation.</p>}
        {may && <Button className="w-full bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={save.isPending || !chosen.length || chosen.length > max || (hasVote && !validVoter) || !changed} onClick={() => save.mutate({ userIds: chosen, plenaryUserId: hasVote ? voter : null })}>{save.isPending ? "Sending…" : d.sent ? "Send the changes" : "Send delegation"}</Button>}
        {may && hasVote && !validVoter && <p className="text-sm text-amber-800">Choose who casts the plenary vote before you send it.</p>}
      </section>
    </div>
  );
}
