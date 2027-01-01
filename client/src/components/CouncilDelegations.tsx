import { useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { LC_TYPES } from "@shared/ccc/voteRules";
import { delegationRulesSchema, type DelegationRules } from "@shared/ngaDelegation";
import type { AppRouter } from "../../../server/routers";
import { showDate } from "@/components/MemberProfileSheet";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { trpc } from "@/lib/trpc";

type Data = inferRouterOutputs<AppRouter>["ccc"]["delegations"]["list"];

/** What each kind of council may send, and the delegations its Presidents have sent. */
export function CouncilDelegations({ sessionId, onChange }: { sessionId: number | null; onChange: () => void }) {
  const query = trpc.ccc.delegations.list.useQuery(undefined, { retry: false });
  const d = query.data;
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-40 animate-pulse rounded-xl bg-white" />;
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <Rules key={JSON.stringify(d.rules)} rules={d.rules} onSaved={onChange} />
      {sessionId !== null && <Sent data={d} sessionId={sessionId} onChange={onChange} />}
    </div>
  );
}

function Rules({ rules, onSaved }: { rules: DelegationRules; onSaved: () => void }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState(rules);
  const save = trpc.ccc.delegations.saveRules.useMutation({
    onSuccess: () => { toast.success("Saved."); void utils.ccc.delegations.invalidate(); onSaved(); },
    onError: (e) => toast.error(e.message),
  });
  const set = (type: (typeof LC_TYPES)[number], patch: Partial<DelegationRules["limits"]["Permanent LC"]>) => setDraft((d) => ({ ...d, limits: { ...d.limits, [type]: { ...d.limits[type], ...patch } } }));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[#1B355E]">Delegates per council</CardTitle>
        <CardDescription>The most voting delegates a council can send, its President included. Each delegate is one vote in elections. In plenary sessions a council has one vote, cast by its President or a proxy.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const c = delegationRulesSchema.safeParse(draft); if (!c.success) return void toast.error(c.error.issues[0].message); save.mutate(c.data); }}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[#5D7086]"><th className="pb-2 font-semibold">Category</th><th className="pb-2 font-semibold">Voting delegates</th><th className="pb-2 font-semibold">Plenary vote</th></tr></thead>
            <tbody>
              {LC_TYPES.map((t) => (
                <tr key={t} className="border-t border-[#E7EFEC]">
                  <td className="py-2 pr-2 font-medium text-[#1B355E]">{t}</td>
                  <td className="py-2 pr-2"><Input aria-label={`Voting delegates, ${t}`} type="number" min={0} max={100} className="h-9 w-20" value={draft.limits[t].delegates} onChange={(e) => set(t, { delegates: Number(e.target.value) })} /></td>
                  <td className="py-2"><Switch aria-label={`Plenary vote, ${t}`} checked={draft.limits[t].plenary} onCheckedChange={(plenary) => set(t, { plenary })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-1"><Label htmlFor="deleg-closes">Last day for changes by Presidents (optional)</Label><Input id="deleg-closes" type="date" className="w-44" value={draft.closesOn ?? ""} onChange={(e) => setDraft((d) => ({ ...d, closesOn: e.target.value || null }))} /></div>
          <Button type="submit" disabled={save.isPending || JSON.stringify(draft) === JSON.stringify(rules)} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{save.isPending ? "Saving…" : "Save"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Sent({ data, sessionId, onChange }: { data: Data; sessionId: number; onChange: () => void }) {
  const utils = trpc.useUtils();
  const link = trpc.ccc.access.add.useMutation({
    onSuccess: (r) => { toast.success(`${r.lcName} can now vote in plenary sessions.`); void utils.ccc.delegations.invalidate(); onChange(); },
    onError: (e) => toast.error(e.message),
  });
  const sent = data.councils.filter((c) => c.sentAt);
  const waiting = data.councils.filter((c) => !c.sentAt);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[#1B355E]">Delegations sent by councils</CardTitle>
        <CardDescription>{sent.length} of {data.councils.length} councils have sent theirs. They appear on the voter lists by themselves. Once a council&apos;s credentials are in order, let it vote in plenary.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {sent.map((c) => {
          const over = c.delegates.filter((x) => !x.counts).length;
          return (
            <details key={c.name} className="rounded-md border border-[#E7F4F0] p-3">
              <summary className="cursor-pointer font-medium text-[#1B355E]">{c.name}, {c.delegates.length} of {c.limit?.delegates ?? 0} delegates</summary>
              <div className="mt-2 space-y-2 text-sm">
                <p className="text-[#5D7086]">{c.type ?? "No category recorded"}. Sent by {c.sentBy} on {showDate(c.sentAt!)}.</p>
                {over > 0 && <p className="text-amber-800">{over} over the limit or without a category, so they don&apos;t count. Ask the council to send a new list.</p>}
                <ol className="list-decimal space-y-0.5 pl-5 text-[#1B355E]">{c.delegates.map((x) => <li key={x.id} className={x.counts ? "" : "text-gray-400 line-through"}>{x.name}{x.membershipId && <span className="text-[#5D7086]"> {x.membershipId}</span>}{x.plenary && <span className="ml-1 rounded-full bg-[#E7F4F0] px-2 py-0.5 text-xs font-semibold text-[#106E5B]">Plenary vote</span>}</li>)}</ol>
                {c.limit?.plenary && (c.hasLink ? <p className="text-[#106E5B]">Can vote in plenary.</p> : <Button size="sm" variant="outline" disabled={link.isPending} onClick={() => link.mutate({ sessionId, lcName: c.name, lcEmail: c.plenaryEmail })}>Let this council vote in plenary</Button>)}
              </div>
            </details>
          );
        })}
        {waiting.length > 0 && <details className="p-1 text-sm text-[#5D7086]"><summary className="cursor-pointer font-semibold">Not sent yet ({waiting.length})</summary><p className="mt-1">{waiting.map((c) => c.short).join(", ")}</p></details>}
        {!data.councils.length && <p className="text-sm text-[#5D7086]">No council has a category yet. Set it on each council&apos;s page under Local Councils, or import the council history.</p>}
      </CardContent>
    </Card>
  );
}
