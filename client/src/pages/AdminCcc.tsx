import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule } from "@/_core/access";
import { trpc } from "@/lib/trpc";
import { AccessDenied } from "@/components/AccessDenied";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Copy, Download, Loader2, Mail, Play, Plus, Sparkles, Square, Trash2 } from "lucide-react";
import { CouncilDelegations } from "@/components/CouncilDelegations";
import { LC_TYPES, MAJORITIES, OUTCOME_LABEL, electionCheck, type RuleCheck } from "@shared/ccc/voteRules";

const STATUS_STYLE: Record<string, string> = {
  scheduled: "bg-amber-100 text-amber-900",
  active: "bg-[#E7F4F0] text-[#106E5B]",
  concluded: "bg-gray-100 text-gray-700",
  pass: "bg-[#E7F4F0] text-[#106E5B]",
  fail: "bg-red-100 text-red-800",
  unclear: "bg-amber-100 text-amber-900",
  valid: "bg-[#E7F4F0] text-[#106E5B]",
  invalid: "bg-red-100 text-red-800",
  needs_review: "bg-amber-100 text-amber-900",
};

const onError = (e: { message: string }) => toast.error(e.message);

export function Checks({ checks }: { checks: RuleCheck[] }) {
  return (
    <ul className="space-y-2">
      {checks.map((c, i) => (
        <li key={i} className="rounded-md border border-[#E7F4F0] p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={STATUS_STYLE[c.status]}>{c.status}</Badge>
            <span className="font-semibold text-[#1B355E]">{c.clause}</span>
          </div>
          <p className="mt-1 text-[#5D7086]">{c.requirement}</p>
          <p className="mt-1 text-[#33475B]">{c.finding}</p>
        </li>
      ))}
    </ul>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

export default function AdminCcc() {
  const { user, loading } = useAuth();
  const allowed = !!user && canAccessModule(user, "nga");
  const utils = trpc.useUtils();
  const overview = trpc.ccc.overview.useQuery(undefined, { enabled: allowed });
  const refresh = () => utils.ccc.invalidate();

  if (loading) {
    return (
      <div className="msap-page min-h-screen flex items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-[#138A73]" aria-label="Loading" />
      </div>
    );
  }
  if (!allowed) return <AccessDenied />;

  const data = overview.data;
  const session = data?.session ?? null;

  return (
    <div className="py-6 space-y-6">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#106E5B]">NGA · CCC</p>
        <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#1B355E]">Constitution Credential Committee</h1>
        <p className="mt-2 text-[#5D7086]">
          Run the NGA session, file voter lists, send council voting links, count plenary and election votes against the bylaws, and keep the minutes.
        </p>
      </div>

      {data && !data.aiEnabled && (
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="p-4 text-sm text-amber-900">
            AI checks are off: the server has no Anthropic API key. Voting, rosters, links and template minutes all work without it.
          </CardContent>
        </Card>
      )}

      <SessionCard session={session} onChange={refresh} />

      <Tabs defaultValue="plenary">
        <TabsList className="flex-wrap h-auto border border-[#D9E4E1] bg-[#E9F0EE]">
          <TabsTrigger value="plenary">Plenary voting</TabsTrigger>
          <TabsTrigger value="councils">Councils and links</TabsTrigger>
          <TabsTrigger value="elections">Elections</TabsTrigger>
          <TabsTrigger value="bylaws">Bylaws</TabsTrigger>
          <TabsTrigger value="validate">Validate a submission</TabsTrigger>
          <TabsTrigger value="minutes">Minutes</TabsTrigger>
        </TabsList>
        <TabsContent value="plenary">
          <PlenaryTab session={session} rights={data?.votingRights ?? 0} />
        </TabsContent>
        <TabsContent value="councils">
          <CouncilsTab session={session} roster={data?.roster ?? []} access={data?.access ?? []} onChange={refresh} />
        </TabsContent>
        <TabsContent value="elections">
          <ElectionsTab session={session} />
        </TabsContent>
        <TabsContent value="bylaws">
          <BylawsTab aiEnabled={!!data?.aiEnabled} />
        </TabsContent>
        <TabsContent value="validate">
          <ValidateTab aiEnabled={!!data?.aiEnabled} hasBylaws={!!data?.activeBylaw} />
        </TabsContent>
        <TabsContent value="minutes">
          <MinutesTab session={session} aiEnabled={!!data?.aiEnabled} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export type Session = {
  id: number;
  title: string;
  venue: string;
  scheduledFor: string;
  status: "scheduled" | "active" | "concluded";
  minutes: string;
  minutesUpdatedAt: string | null;
};

// ── Session ──────────────────────────────────────────────────────────────

export function SessionCard({ session, onChange }: { session: Session | null; onChange: () => void }) {
  const [form, setForm] = useState({ title: "", venue: "", scheduledFor: "" });
  const schedule = trpc.ccc.session.schedule.useMutation({ onSuccess: () => { toast.success("Session scheduled"); onChange(); }, onError });
  const start = trpc.ccc.session.start.useMutation({ onSuccess: () => { toast.success("Session is now active"); onChange(); }, onError });
  const conclude = trpc.ccc.session.conclude.useMutation({ onSuccess: () => { toast.success("Session concluded"); onChange(); }, onError });

  if (!session || session.status === "concluded") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-[#1B355E]">Schedule an NGA session</CardTitle>
          <CardDescription>
            {session ? `${session.title} was concluded. ` : ""}Voting links, rosters and motions belong to one session at a time.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field id="ccc-s-title" label="Title">
            <Input id="ccc-s-title" value={form.title} placeholder="NGA 2026" onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <Field id="ccc-s-venue" label="Venue">
            <Input id="ccc-s-venue" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} />
          </Field>
          <Field id="ccc-s-date" label="Date">
            <Input id="ccc-s-date" type="date" value={form.scheduledFor} onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })} />
          </Field>
          <Button
            className="bg-[#138A73] hover:bg-[#106E5B] text-white"
            disabled={!form.title.trim() || schedule.isPending}
            onClick={() => schedule.mutate(form)}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden /> Schedule
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-[#1B355E]">{session.title}</h2>
            <Badge className={STATUS_STYLE[session.status]}>{session.status}</Badge>
          </div>
          <p className="text-sm text-[#5D7086]">
            {[session.venue, session.scheduledFor].filter(Boolean).join(" · ") || "No venue or date set"}
          </p>
        </div>
        {session.status === "scheduled" ? (
          <Button className="bg-[#138A73] hover:bg-[#106E5B] text-white" disabled={start.isPending} onClick={() => start.mutate({ id: session.id })}>
            <Play className="mr-2 h-4 w-4" aria-hidden /> Start session
          </Button>
        ) : (
          <Button
            variant="outline"
            disabled={conclude.isPending}
            onClick={() => {
              if (window.confirm("Conclude the session? Any open motion is closed and counted, and voting links stop working.")) {
                conclude.mutate({ id: session.id });
              }
            }}
          >
            <Square className="mr-2 h-4 w-4" aria-hidden /> Conclude session
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export function NeedsActive({ session }: { session: Session | null }) {
  return (
    <Card>
      <CardContent className="p-6 text-[#5D7086]">
        {session?.status === "scheduled"
          ? "Start the session to use this."
          : "Schedule and start an NGA session to use this."}
      </CardContent>
    </Card>
  );
}

// ── Plenary ──────────────────────────────────────────────────────────────

export function PlenaryTab({ session, rights }: { session: Session | null; rights: number }) {
  const sessionId = session?.id ?? 0;
  const motions = trpc.ccc.motions.list.useQuery({ sessionId }, { enabled: !!session, refetchInterval: 15_000 });
  const utils = trpc.useUtils();
  const [form, setForm] = useState({ title: "", text: "", majorityType: "simple" as (typeof MAJORITIES)[number]["value"] });
  const open = trpc.ccc.motions.open.useMutation({
    onSuccess: () => { toast.success("Voting is open"); setForm({ ...form, title: "", text: "" }); void utils.ccc.motions.invalidate(); },
    onError,
  });
  const close = trpc.ccc.motions.close.useMutation({
    onSuccess: (r) => { toast.success(`Voting closed: ${OUTCOME_LABEL[r.outcome]}`); void utils.ccc.invalidate(); },
    onError,
  });

  if (!session) return <NeedsActive session={session} />;
  const list = motions.data ?? [];
  const openMotion = list.find((m) => m.status === "open");

  return (
    <div className="space-y-4">
      {session.status === "active" && !openMotion && (
        <Card>
          <CardHeader>
            <CardTitle className="text-[#1B355E]">Put a motion to the house</CardTitle>
            <CardDescription>{rights} council(s) hold voting links. One motion is open at a time.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field id="ccc-m-title" label="Motion">
              <Input id="ccc-m-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field id="ccc-m-text" label="Full text (optional)">
              <Textarea id="ccc-m-text" rows={3} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
            </Field>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="space-y-1.5 sm:w-72">
                <Label htmlFor="ccc-m-majority">Majority required</Label>
                <Select value={form.majorityType} onValueChange={(v) => setForm({ ...form, majorityType: v as typeof form.majorityType })}>
                  <SelectTrigger id="ccc-m-majority"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MAJORITIES.map((m) => (
                      <SelectItem key={m.value} value={m.value}>{m.label} ({m.clause})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                className="bg-[#138A73] hover:bg-[#106E5B] text-white"
                disabled={!form.title.trim() || open.isPending || rights === 0}
                onClick={() => open.mutate({ sessionId, ...form })}
              >
                Open voting
              </Button>
            </div>
            {rights === 0 && <p className="text-sm text-amber-800">Create council voting links first, under "Councils and links".</p>}
          </CardContent>
        </Card>
      )}

      {list.length === 0 && <p className="text-[#5D7086]">No motions yet.</p>}
      {list.map((m) => (
        <Card key={m.id} className={m.status === "open" ? "border-[#138A73]" : undefined}>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={m.status === "open" ? STATUS_STYLE.active : STATUS_STYLE.concluded}>
                {m.status === "open" ? "Voting open" : "Closed"}
              </Badge>
              <Badge variant="outline">{MAJORITIES.find((x) => x.value === m.majorityType)?.label}</Badge>
              {m.status === "closed" && <Badge className={STATUS_STYLE[m.outcome === "passed" ? "pass" : "fail"]}>{OUTCOME_LABEL[m.outcome]}</Badge>}
            </div>
            <CardTitle className="text-lg text-[#1B355E]">{m.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-4">
              {[["For", m.votesFor], ["Against", m.votesAgainst], ["Abstain", m.abstentions], ["Voted", `${m.voted.length} / ${m.totalRights}`]].map(([k, v]) => (
                <div key={k as string} className="rounded-md bg-[#F4F8F7] p-2">
                  <div className="text-xl font-bold text-[#1B355E]">{v}</div>
                  <div className="text-xs text-[#5D7086]">{k}</div>
                </div>
              ))}
            </div>
            <p className="text-sm text-[#33475B]">{m.summary}</p>
            {m.voted.length > 0 && <p className="text-xs text-[#5D7086]">Voted: {m.voted.join(", ")}</p>}
            {m.status === "open" && (
              <Button
                variant="outline"
                disabled={close.isPending}
                onClick={() => {
                  if (window.confirm("Close voting and record the result?")) close.mutate({ id: m.id });
                }}
              >
                Close voting and record result
              </Button>
            )}
            {m.status === "closed" && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-[#106E5B]">Rule checks</summary>
                <div className="mt-2"><Checks checks={m.checks} /></div>
              </details>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ── Councils: roster and links ───────────────────────────────────────────

type RosterRow = { id: number; lcName: string; lcType: string; memberName: string; memberEmail: string; designation: string };
type AccessRow = { id: number; lcName: string; lcEmail: string; status: string; linkSentAt: string | null; lastAccessAt: string | null };

export function CouncilsTab({ session, roster, access, onChange }: { session: Session | null; roster: RosterRow[]; access: AccessRow[]; onChange: () => void }) {
  const [rf, setRf] = useState({ lcName: "", lcType: LC_TYPES[0] as string, lines: "" });
  const [lf, setLf] = useState({ lcName: "", lcEmail: "" });
  const utils = trpc.useUtils();
  const file = trpc.ccc.roster.file.useMutation({
    onSuccess: (r) => {
      toast.success(`${r.added} delegate(s) added${r.skipped ? `; ${r.skipped} skipped (over the council's limit)` : ""}`);
      setRf({ ...rf, lines: "" });
      onChange();
    },
    onError,
  });
  const remove = trpc.ccc.roster.remove.useMutation({ onSuccess: onChange, onError });
  const add = trpc.ccc.access.add.useMutation({
    onSuccess: async (r) => {
      setLf({ lcName: "", lcEmail: "" });
      onChange();
      try { await navigator.clipboard.writeText(r.url); toast.success("Link created and copied"); } catch { toast.success("Link created"); }
    },
    onError,
  });
  const revoke = trpc.ccc.access.revoke.useMutation({ onSuccess: () => { toast.success("Link revoked"); onChange(); }, onError });
  const email = trpc.ccc.access.email.useMutation({ onSuccess: () => { toast.success("Email queued"); onChange(); }, onError });

  const copy = async (id: number) => {
    try {
      const { url } = await utils.ccc.access.link.fetch({ id });
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const groups = useMemo(() => {
    const m = new Map<string, RosterRow[]>();
    roster.forEach((r) => m.set(r.lcName, [...(m.get(r.lcName) ?? []), r]));
    return Array.from(m.entries());
  }, [roster]);

  if (!session || session.status === "concluded") return <div className="space-y-4"><NeedsActive session={null} /><CouncilDelegations sessionId={null} onChange={onChange} /></div>;
  const active = session.status === "active";

  return (
    <div className="space-y-4">
    <CouncilDelegations sessionId={session.id} onChange={onChange} />
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-[#1B355E]">Plenary voting links</CardTitle>
          <CardDescription>One private link per council with plenary voting rights. Revoking a link stops it at once.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (lf.lcName.trim() && !add.isPending) add.mutate({ sessionId: session.id, ...lf });
            }}
          >
            <Field id="ccc-l-name" label="Council">
              <Input id="ccc-l-name" value={lf.lcName} onChange={(e) => setLf({ ...lf, lcName: e.target.value })} />
            </Field>
            <Field id="ccc-l-email" label="Council email">
              <Input id="ccc-l-email" type="email" value={lf.lcEmail} onChange={(e) => setLf({ ...lf, lcEmail: e.target.value })} />
            </Field>
            <Button type="submit" disabled={!lf.lcName.trim() || add.isPending}>
              <Plus className="mr-2 h-4 w-4" aria-hidden /> Add
            </Button>
          </form>
          <ul className="divide-y divide-[#E7F4F0]">
            {access.length === 0 && <li className="py-2 text-sm text-[#5D7086]">No links yet.</li>}
            {access.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className={`font-medium ${a.status === "revoked" ? "text-gray-400 line-through" : "text-[#1B355E]"}`}>{a.lcName}</p>
                  <p className="text-xs text-[#5D7086]">
                    {a.status}
                    {a.linkSentAt ? " · emailed" : ""}
                    {a.lastAccessAt ? ` · last opened ${new Date(a.lastAccessAt).toLocaleTimeString()}` : ""}
                  </p>
                </div>
                {a.status !== "revoked" && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => copy(a.id)} aria-label={`Copy link for ${a.lcName}`}><Copy className="h-4 w-4" /></Button>
                    <Button size="sm" variant="outline" disabled={!a.lcEmail || email.isPending} onClick={() => email.mutate({ id: a.id })} aria-label={`Email link to ${a.lcName}`}><Mail className="h-4 w-4" /></Button>
                    <Button size="sm" variant="outline" onClick={() => window.confirm(`Revoke ${a.lcName}'s link?`) && revoke.mutate({ id: a.id })}>Revoke</Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-[#1B355E]">Voter lists</CardTitle>
          <CardDescription>Delegations sent by councils are listed here by themselves. To add others, one per line: name, email, phone, designation.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!active ? (
            <p className="text-sm text-[#5D7086]">Start the session to file voter lists.</p>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="ccc-r-name" label="Council">
                  <Input id="ccc-r-name" value={rf.lcName} onChange={(e) => setRf({ ...rf, lcName: e.target.value })} />
                </Field>
                <div className="space-y-1.5">
                  <Label htmlFor="ccc-r-type">Council type</Label>
                  <Select value={rf.lcType} onValueChange={(v) => setRf({ ...rf, lcType: v })}>
                    <SelectTrigger id="ccc-r-type"><SelectValue /></SelectTrigger>
                    <SelectContent>{LC_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <Field id="ccc-r-lines" label="Delegates">
                <Textarea id="ccc-r-lines" rows={4} value={rf.lines} placeholder="Ayesha Khan, ayesha@example.com, 0300 0000000, Delegate" onChange={(e) => setRf({ ...rf, lines: e.target.value })} />
              </Field>
              <Button disabled={!rf.lcName.trim() || !rf.lines.trim() || file.isPending} onClick={() => file.mutate({ sessionId: session.id, ...rf })}>
                File voter list
              </Button>
            </div>
          )}
          {groups.map(([lc, rows]) => (
            <details key={lc} className="rounded-md border border-[#E7F4F0] p-3">
              <summary className="cursor-pointer font-medium text-[#1B355E]">
                {lc} · {rows[0].lcType} · {rows.length} delegate(s)
              </summary>
              <ul className="mt-2 space-y-1 text-sm">
                {rows.map((r) => (
                  <li key={r.id} className="flex items-center gap-2">
                    <span className="flex-1">{r.memberName}{r.designation ? ` (${r.designation})` : ""}</span>
                    {active && (
                      <Button size="sm" variant="ghost" onClick={() => remove.mutate({ id: r.id })} aria-label={`Remove ${r.memberName}`}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </CardContent>
      </Card>
    </div>
    </div>
  );
}

// ── Elections ────────────────────────────────────────────────────────────

export function ElectionsTab({ session }: { session: Session | null }) {
  const [position, setPosition] = useState("");
  const [panel, setPanel] = useState<{ name: string; type: string; delegates: number }[]>([]);
  const [candidates, setCandidates] = useState([{ name: "", votes: 0 }, { name: "", votes: 0 }]);
  const fromRoster = trpc.ccc.votes.panelFromRoster.useQuery({ sessionId: session?.id ?? 0 }, { enabled: !!session });
  const history = trpc.ccc.votes.list.useQuery({ kind: "election" });
  const utils = trpc.useUtils();
  const save = trpc.ccc.votes.saveElection.useMutation({
    onSuccess: () => { toast.success("Result recorded"); void utils.ccc.votes.invalidate(); },
    onError,
  });

  useEffect(() => {
    if (panel.length === 0 && fromRoster.data?.length) setPanel(fromRoster.data);
  }, [fromRoster.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = electionCheck({ panel, candidates: candidates.filter((c) => c.name.trim()), limits: trpc.ccc.overview.useQuery().data?.electionLimits });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-[#1B355E]">Election count</CardTitle>
          <CardDescription>
            Each delegate is one vote, up to the limit of the council's category set under Councils and links. Election needs an absolute majority of all eligible votes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field id="ccc-e-pos" label="Position">
            <Input id="ccc-e-pos" value={position} placeholder="President" onChange={(e) => setPosition(e.target.value)} />
          </Field>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Voting panel ({result.total} eligible votes)</legend>
            {panel.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_9rem_4.5rem_auto] gap-2">
                <Input aria-label="Council" value={p.name} onChange={(e) => setPanel(panel.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <Select value={p.type} onValueChange={(v) => setPanel(panel.map((x, j) => (j === i ? { ...x, type: v } : x)))}>
                  <SelectTrigger aria-label="Council type"><SelectValue /></SelectTrigger>
                  <SelectContent>{LC_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
                <Input aria-label="Delegates" type="number" min={0} value={p.delegates} onChange={(e) => setPanel(panel.map((x, j) => (j === i ? { ...x, delegates: Number(e.target.value) } : x)))} />
                <Button variant="ghost" size="sm" aria-label="Remove council" onClick={() => setPanel(panel.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setPanel([...panel, { name: "", type: LC_TYPES[0], delegates: 10 }])}>Add council</Button>
              {!!fromRoster.data?.length && (
                <Button size="sm" variant="outline" onClick={() => setPanel(fromRoster.data!)}>Load from voter lists</Button>
              )}
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Candidates</legend>
            {candidates.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_6rem_auto] gap-2">
                <Input aria-label="Candidate" value={c.name} onChange={(e) => setCandidates(candidates.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <Input aria-label="Votes" type="number" min={0} value={c.votes} onChange={(e) => setCandidates(candidates.map((x, j) => (j === i ? { ...x, votes: Number(e.target.value) } : x)))} />
                <Button variant="ghost" size="sm" aria-label="Remove candidate" onClick={() => setCandidates(candidates.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setCandidates([...candidates, { name: "", votes: 0 }])}>Add candidate</Button>
          </fieldset>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <Badge className={STATUS_STYLE[result.outcome === "elected" ? "pass" : result.outcome === "invalid" ? "fail" : "unclear"]}>{OUTCOME_LABEL[result.outcome]}</Badge>
            <CardTitle className="text-lg text-[#1B355E]">{result.summary}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Checks checks={result.checks} />
            <Button
              className="bg-[#138A73] hover:bg-[#106E5B] text-white"
              disabled={!position.trim() || !candidates.some((c) => c.name.trim()) || save.isPending}
              onClick={() => save.mutate({ sessionId: session?.id ?? null, position, panel, candidates: candidates.filter((c) => c.name.trim()) })}
            >
              Record result
            </Button>
          </CardContent>
        </Card>
        {!!history.data?.length && (
          <Card>
            <CardHeader><CardTitle className="text-base text-[#1B355E]">Recorded results</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm">
                {history.data.map((v) => (
                  <li key={v.id}><strong>{v.position}</strong>: {v.summary}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

// ── Bylaws ───────────────────────────────────────────────────────────────

function BylawsTab({ aiEnabled }: { aiEnabled: boolean }) {
  const list = trpc.ccc.bylaws.list.useQuery();
  const utils = trpc.useUtils();
  const [form, setForm] = useState({ title: "MSA Pakistan Constitution and Bylaws", edition: "", notes: "", text: "", fileName: "" });
  const [question, setQuestion] = useState("");
  const create = trpc.ccc.bylaws.create.useMutation({
    onSuccess: () => { toast.success("Edition added and set active"); setForm({ ...form, text: "", fileName: "", edition: "", notes: "" }); void utils.ccc.invalidate(); },
    onError,
  });
  const setActive = trpc.ccc.bylaws.setActive.useMutation({ onSuccess: () => utils.ccc.invalidate(), onError });
  const del = trpc.ccc.bylaws.delete.useMutation({ onSuccess: () => utils.ccc.invalidate(), onError });
  const aiIndex = trpc.ccc.bylaws.aiIndex.useMutation({ onSuccess: () => { toast.success("Index rebuilt"); void utils.ccc.invalidate(); }, onError });
  const ask = trpc.ccc.bylaws.ask.useMutation({ onError });

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(txt|md)$/i.test(f.name)) {
      toast.error("Upload the bylaws as a .txt or .md file, or paste the text.");
      return;
    }
    setForm({ ...form, text: await f.text(), fileName: f.name });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-[#1B355E]">Editions</CardTitle>
            <CardDescription>The active edition is the one validations, questions and minutes use.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {list.data?.length === 0 && <li className="text-sm text-[#5D7086]">No editions yet.</li>}
              {list.data?.map((b) => (
                <li key={b.id} className="rounded-md border border-[#E7F4F0] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#1B355E]">{b.title}{b.edition ? ` (${b.edition})` : ""}</span>
                    {b.isActive && <Badge className={STATUS_STYLE.active}>Active</Badge>}
                  </div>
                  <p className="text-xs text-[#5D7086]">{b.structure.length} chapter(s) indexed · {Math.round(b.length / 1000)}k characters</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!b.isActive && <Button size="sm" variant="outline" onClick={() => setActive.mutate({ id: b.id })}>Make active</Button>}
                    {aiEnabled && <Button size="sm" variant="outline" disabled={aiIndex.isPending} onClick={() => aiIndex.mutate({ id: b.id })}><Sparkles className="mr-1 h-4 w-4" aria-hidden /> AI index</Button>}
                    <Button size="sm" variant="outline" onClick={() => window.confirm(`Delete ${b.title}${b.edition ? ` (${b.edition})` : ""}?`) && del.mutate({ id: b.id })}>Delete</Button>
                  </div>
                  {b.structure.length > 0 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm text-[#106E5B]">Chapters</summary>
                      <ul className="mt-1 space-y-1 text-sm">
                        {b.structure.map((c, i) => (
                          <li key={i}><strong>{c.part} {c.number}</strong> {c.title}{c.articles.length ? ` — ${c.articles.join("; ")}` : ""}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-[#1B355E]">Ask the bylaws</CardTitle>
            <CardDescription>Answers come only from the active edition, with clause numbers.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field id="ccc-q" label="Question">
              <Textarea id="ccc-q" rows={2} value={question} placeholder="What quorum does the NGA plenary need?" onChange={(e) => setQuestion(e.target.value)} />
            </Field>
            <Button disabled={!aiEnabled || question.trim().length < 3 || ask.isPending} onClick={() => ask.mutate({ question })}>
              {ask.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />} Ask
            </Button>
            {!aiEnabled && <p className="text-sm text-[#5D7086]">Needs AI, which is off on this server.</p>}
            {ask.data && (
              <div className="rounded-md bg-[#F4F8F7] p-3 text-sm" role="status">
                <p className="whitespace-pre-wrap text-[#33475B]">{ask.data.answer}</p>
                {ask.data.clauses.length > 0 && <p className="mt-2 text-xs text-[#5D7086]">Clauses: {ask.data.clauses.join(", ")}</p>}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-[#1B355E]">Add an edition</CardTitle>
          <CardDescription>Paste the full text or upload a .txt file. Headings such as "Chapter 8" and "Article 8.4" are indexed automatically.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Field id="ccc-b-title" label="Title">
            <Input id="ccc-b-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="ccc-b-ed" label="Edition">
              <Input id="ccc-b-ed" value={form.edition} placeholder="Amended 2025" onChange={(e) => setForm({ ...form, edition: e.target.value })} />
            </Field>
            <Field id="ccc-b-file" label="Text file">
              <Input id="ccc-b-file" type="file" accept=".txt,.md,text/plain" onChange={(e) => void readFile(e.target.files?.[0])} />
            </Field>
          </div>
          <Field id="ccc-b-text" label="Full text">
            <Textarea id="ccc-b-text" rows={10} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          </Field>
          <Field id="ccc-b-notes" label="Notes">
            <Input id="ccc-b-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
          <Button className="bg-[#138A73] hover:bg-[#106E5B] text-white" disabled={!form.title.trim() || !form.text.trim() || create.isPending} onClick={() => create.mutate(form)}>
            Add and make active
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Validate ─────────────────────────────────────────────────────────────

const ITEM_TYPES = ["Motion", "Bylaw amendment", "Candidacy", "Credentials", "Council application", "Report", "Other"];

function ValidateTab({ aiEnabled, hasBylaws }: { aiEnabled: boolean; hasBylaws: boolean }) {
  const [form, setForm] = useState({ itemType: ITEM_TYPES[0], title: "", text: "" });
  const history = trpc.ccc.validations.list.useQuery();
  const utils = trpc.useUtils();
  const run = trpc.ccc.validations.run.useMutation({ onSuccess: () => void utils.ccc.validations.invalidate(), onError });
  const result = run.data;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-[#1B355E]">Check a submission against the bylaws</CardTitle>
          <CardDescription>The AI cites the clause behind every check and marks unclear points for the committee to decide.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!aiEnabled && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Needs AI, which is off on this server.</p>}
          {aiEnabled && !hasBylaws && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Add a bylaws edition first, under "Bylaws".</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ccc-v-type">Type</Label>
              <Select value={form.itemType} onValueChange={(v) => setForm({ ...form, itemType: v })}>
                <SelectTrigger id="ccc-v-type"><SelectValue /></SelectTrigger>
                <SelectContent>{ITEM_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Field id="ccc-v-title" label="Title">
              <Input id="ccc-v-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
          </div>
          <Field id="ccc-v-text" label="Submission text">
            <Textarea id="ccc-v-text" rows={10} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          </Field>
          <Button
            className="bg-[#138A73] hover:bg-[#106E5B] text-white"
            disabled={!aiEnabled || !hasBylaws || form.text.trim().length < 10 || run.isPending}
            onClick={() => run.mutate(form)}
          >
            {run.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />} Check against bylaws
          </Button>
        </CardContent>
      </Card>
      <div className="space-y-4">
        {result && (
          <Card>
            <CardHeader>
              <Badge className={STATUS_STYLE[result.verdict]}>{result.verdict.replace("_", " ")}</Badge>
              <CardTitle className="text-lg text-[#1B355E]">{result.title || result.itemType}</CardTitle>
              <CardDescription>{result.summary}</CardDescription>
            </CardHeader>
            <CardContent><Checks checks={result.checks} /></CardContent>
          </Card>
        )}
        {!!history.data?.length && (
          <Card>
            <CardHeader><CardTitle className="text-base text-[#1B355E]">Earlier checks</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm">
                {history.data.map((v) => (
                  <li key={v.id} className="flex items-center gap-2">
                    <Badge className={STATUS_STYLE[v.verdict]}>{v.verdict.replace("_", " ")}</Badge>
                    <span>{v.itemType}: {v.title || "(untitled)"}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

// ── Minutes ──────────────────────────────────────────────────────────────

export function MinutesTab({ session, aiEnabled }: { session: Session | null; aiEnabled: boolean }) {
  const [text, setText] = useState(session?.minutes ?? "");
  useEffect(() => setText(session?.minutes ?? ""), [session?.id, session?.minutes]);
  const utils = trpc.useUtils();
  const draft = trpc.ccc.session.draftMinutes.useMutation({
    onSuccess: (r) => { setText(r.markdown); toast.success(r.ai ? "AI draft ready: check it before saving" : "Draft ready from the records"); },
    onError,
  });
  const save = trpc.ccc.session.saveMinutes.useMutation({ onSuccess: () => { toast.success("Minutes saved"); void utils.ccc.invalidate(); }, onError });

  if (!session || session.status !== "concluded") {
    return (
      <Card>
        <CardContent className="p-6 text-[#5D7086]">Minutes open once the NGA session is concluded.</CardContent>
      </Card>
    );
  }

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${session.title.replace(/[^\w-]+/g, "-")}-minutes.md` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[#1B355E]">Minutes: {session.title}</CardTitle>
        <CardDescription>
          Drafts use only what was recorded here: rosters, motions, results and validations.
          {session.minutesUpdatedAt ? ` Last saved ${new Date(session.minutesUpdatedAt).toLocaleString()}.` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={draft.isPending} onClick={() => draft.mutate({ id: session.id, useAi: false })}>Draft from records</Button>
          {aiEnabled && (
            <Button variant="outline" disabled={draft.isPending} onClick={() => draft.mutate({ id: session.id, useAi: true })}>
              {draft.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="mr-2 h-4 w-4" aria-hidden />} Draft with AI
            </Button>
          )}
          <Button variant="outline" disabled={!text} onClick={download}><Download className="mr-2 h-4 w-4" aria-hidden /> Download</Button>
        </div>
        <Label htmlFor="ccc-minutes" className="sr-only">Minutes</Label>
        <Textarea id="ccc-minutes" rows={20} className="font-mono text-sm" value={text} onChange={(e) => setText(e.target.value)} />
        <Button className="bg-[#138A73] hover:bg-[#106E5B] text-white" disabled={save.isPending} onClick={() => save.mutate({ id: session.id, minutes: text })}>
          Save minutes
        </Button>
      </CardContent>
    </Card>
  );
}
