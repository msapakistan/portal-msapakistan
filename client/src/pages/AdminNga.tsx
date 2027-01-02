/**
 * NGA section (Dashboard, Delegations, Agenda, Roll Call, Decisions, Minutes).
 * Everything here reads and writes the same NGA session store as CCC Review,
 * so it works without the database. The sidebar link picks the tab.
 */
import { STICKY_HEAD, TableBox } from "@/components/ui/table";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule } from "@/_core/access";
import { trpc } from "@/lib/trpc";
import { AccessDenied } from "@/components/AccessDenied";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, CheckCircle2, Flag, Gavel, Loader2, Trash2, Users } from "lucide-react";
import { OUTCOME_LABEL, groupRoster, lcWeight } from "@shared/ccc/voteRules";
import Elections from "./Elections";
import { CouncilsTab, MinutesTab, NeedsActive, SessionCard, type Session } from "./AdminCcc";

const TABS = [
  { value: "overview", path: "/admin/nga", label: "Dashboard" },
  { value: "delegations", path: "/admin/nga/delegations", label: "Delegations" },
  { value: "agenda", path: "/admin/nga/agenda", label: "Agenda" },
  { value: "roll-call", path: "/admin/nga/roll-call", label: "Roll Call" },
  { value: "elections", path: "/admin/nga/elections", label: "Elections" },
  { value: "decisions", path: "/admin/nga/decisions", label: "Decisions" },
  { value: "minutes", path: "/admin/nga/minutes", label: "Minutes" },
] as const;

const AGENDA_KINDS = ["opening", "reports", "plenary", "election", "bylaw changes", "closing"];
const AGENDA_STATUS_STYLE: Record<string, string> = {
  pending: "bg-gray-100 text-gray-700",
  current: "bg-emerald-100 text-emerald-700",
  done: "bg-slate-100 text-slate-600",
  deferred: "bg-amber-100 text-amber-800",
};

const onError = (e: { message: string }) => toast.error(e.message);
const when = (v?: string | null) =>
  v ? new Date(v).toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }) + " PKT" : "—";

export default function AdminNga() {
  const { user, loading } = useAuth();
  const [location, navigate] = useLocation();
  const allowed = !!user && canAccessModule(user, "nga");
  const utils = trpc.useUtils();
  const overview = trpc.ccc.overview.useQuery(undefined, { enabled: allowed });
  const refresh = () => utils.ccc.invalidate();

  if (loading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-[#138A73]" aria-label="Loading" />
      </div>
    );
  }
  const tab = TABS.find((t) => t.path === location)?.value ?? "overview";
  // Council Presidents and the election commission come here for the elections only.
  if (!allowed) return tab === "elections" ? <Elections /> : <AccessDenied />;

  const data = overview.data;
  const session = (data?.session ?? null) as Session | null;

  return (
    <div className="py-6 space-y-6">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#106E5B]">Governance</p>
        <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#1B355E]">{session?.kind === "sga" ? "Special General Assembly" : "National General Assembly"}</h1>
        <p className="mt-2 text-[#66788D]">
          §8.1: run the session, register delegations, keep the agenda, take the roll call, hold the elections, and record decisions and minutes.
        </p>
      </div>

      <SessionCard session={session} onChange={refresh} />

      <Tabs value={tab} onValueChange={(v) => navigate(TABS.find((t) => t.value === v)!.path)}>
        <TabsList className="flex-wrap h-auto border border-[#D9E4E1] bg-[#E9F0EE]">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview">
          <Overview session={session} data={data} />
        </TabsContent>
        <TabsContent value="delegations" className="space-y-4">
          <DelegationWeights roster={data?.roster ?? []} />
          <CouncilsTab session={session} roster={data?.roster ?? []} access={data?.access ?? []} onChange={refresh} />
        </TabsContent>
        <TabsContent value="agenda">
          <Agenda session={session} />
        </TabsContent>
        <TabsContent value="roll-call">
          <RollCall session={session} />
        </TabsContent>
        <TabsContent value="elections">
          <Elections inAssembly />
        </TabsContent>
        <TabsContent value="decisions">
          <Decisions session={session} />
        </TabsContent>
        <TabsContent value="minutes">
          <MinutesTab session={session} aiEnabled={!!data?.aiEnabled} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ── Dashboard ────────────────────────────────────────────────────────────

function Overview({ session, data }: { session: Session | null; data: any }) {
  const enabled = !!session;
  const roll = trpc.ccc.rollCall.get.useQuery({ sessionId: session?.id ?? 0 }, { enabled });
  const agenda = trpc.ccc.agenda.list.useQuery({ sessionId: session?.id ?? 0 }, { enabled });
  const motions = trpc.ccc.motions.list.useQuery({ sessionId: session?.id ?? 0 }, { enabled });

  if (!session) {
    return (
      <Card>
        <CardContent className="p-6 text-[#5D7086]">No assembly yet. Schedule one above to start.</CardContent>
      </Card>
    );
  }

  const current = agenda.data?.find((a) => a.status === "current");
  const openMotion = motions.data?.find((m: any) => m.status === "open");
  const delegates = (data?.roster ?? []).length;
  const councils = (data?.access ?? []).filter((a: any) => a.status !== "revoked").length;

  const tiles = [
    { label: "Councils with voting links", value: councils, icon: Flag, href: "/admin/nga/delegations" },
    { label: "Delegates on voter lists", value: delegates, icon: Users, href: "/admin/nga/delegations" },
    {
      label: "Present at roll call",
      value: roll.data ? `${roll.data.present} / ${roll.data.total}` : "—",
      icon: CheckCircle2,
      href: "/admin/nga/roll-call",
      note: roll.data ? (roll.data.quorumMet ? "Quorum met" : `${roll.data.quorumNeeded} needed for quorum`) : undefined,
    },
    { label: "Decisions taken", value: (motions.data ?? []).filter((m: any) => m.status === "closed").length, icon: Gavel, href: "/admin/nga/decisions" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="block rounded-xl border border-[#E7F4F0] bg-white p-4 hover:shadow-md transition-shadow">
              <t.icon className="h-5 w-5 text-[#138A73]" aria-hidden />
              <p className="mt-2 text-2xl font-bold text-[#1B355E]">{t.value}</p>
              <p className="text-xs text-[#5D7086]">{t.label}</p>
              {t.note && <p className="mt-1 text-xs font-medium text-[#106E5B]">{t.note}</p>}
            </Link>
        ))}
      </div>
      <Card>
        <CardContent className="p-4 space-y-2 text-sm text-[#33475B]">
          <p><span className="text-[#8A9BAE]">Now on the agenda:</span> {current?.title ?? "nothing taken up yet"}</p>
          <p><span className="text-[#8A9BAE]">Open vote:</span> {openMotion ? `"${openMotion.title}", ${openMotion.voted.length} ballot(s) in` : "none"}{" "}
            <Link href={"/admin/nga/ccc"} className="text-[#106E5B] underline">Plenary voting</Link>
          </p>
          <p><span className="text-[#8A9BAE]">Bylaws in force:</span> {data?.activeBylaw?.title ?? "none uploaded"}</p>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Delegations ──────────────────────────────────────────────────────────

function DelegationWeights({ roster }: { roster: { lcName: string; lcType: string }[] }) {
  const groups = groupRoster(roster);
  const limits = trpc.ccc.overview.useQuery().data?.electionLimits;
  if (!groups.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base text-[#1B355E]">Delegations and election votes (§8.7)</CardTitle>
        <CardDescription>From the voter lists filed below. One vote per delegate, up to the limit of the council's category.</CardDescription>
      </CardHeader>
      <CardContent><TableBox>
        <table className="w-full text-sm">
          <thead className={STICKY_HEAD}>
            <tr className="border-b border-[#E7F4F0] text-left text-[#5D7086]">
              <th className="py-2 pr-3 font-semibold">Council</th>
              <th className="py-2 pr-3 font-semibold">Type</th>
              <th className="py-2 pr-3 font-semibold">Delegates</th>
              <th className="py-2 font-semibold">Election votes</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.name} className="border-b border-[#F4F8F7]">
                <td className="py-2 pr-3 font-medium text-[#1B355E]">{g.name}</td>
                <td className="py-2 pr-3">{g.type}</td>
                <td className="py-2 pr-3">{g.delegates}</td>
                <td className="py-2">{lcWeight(g.type, g.delegates, limits)}</td>
              </tr>
            ))}
          </tbody>
        </table></TableBox>
      </CardContent>
    </Card>
  );
}

// ── Agenda ───────────────────────────────────────────────────────────────

function Agenda({ session }: { session: Session | null }) {
  const utils = trpc.useUtils();
  const agenda = trpc.ccc.agenda.list.useQuery({ sessionId: session?.id ?? 0 }, { enabled: !!session });
  const refresh = () => utils.ccc.agenda.list.invalidate();
  const add = trpc.ccc.agenda.add.useMutation({ onSuccess: () => { setTitle(""); void refresh(); }, onError });
  const setStatus = trpc.ccc.agenda.setStatus.useMutation({ onSuccess: () => void refresh(), onError });
  const move = trpc.ccc.agenda.move.useMutation({ onSuccess: () => void refresh(), onError });
  const standard = trpc.ccc.agenda.standard.useMutation({ onSuccess: () => void refresh(), onError });
  const remove = trpc.ccc.agenda.remove.useMutation({ onSuccess: () => void refresh(), onError });
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("plenary");
  const [minutes, setMinutes] = useState(30);

  if (!session) return <NeedsActive session={session} />;
  const items = agenda.data ?? [];
  const totalMinutes = items.reduce((n, i) => n + i.minutesAllotted, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base text-[#1B355E]">Agenda</CardTitle>
        <CardDescription>
          {items.length} item(s), {Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m planned. Taking an item up marks it as under discussion. The items are also the agenda points of the plenary presentation.
        </CardDescription>
        {agenda.data && !items.some((i) => i.point) && <div><Button size="sm" variant="outline" disabled={standard.isPending} onClick={() => standard.mutate({ sessionId: session.id })}>Put in the standard plenary agenda</Button></div>}
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="grid gap-2 sm:grid-cols-[1fr_160px_110px_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate({ sessionId: session.id, title, kind, minutesAllotted: minutes });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="ag-title">Item</Label>
            <Input id="ag-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Financial report (§11)" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ag-kind">Kind</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger id="ag-kind"><SelectValue /></SelectTrigger>
              <SelectContent>{AGENDA_KINDS.map((k) => <SelectItem key={k} value={k} className="capitalize">{k}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ag-min">Minutes</Label>
            <Input id="ag-min" type="number" min={0} max={1440} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          </div>
          <Button type="submit" disabled={!title.trim() || add.isPending} className="bg-[#138A73] text-white">Add</Button>
        </form>

        {items.length === 0 ? (
          <p className="py-6 text-center text-[#5D7086]">No agenda items yet.</p>
        ) : (
          <ol className="space-y-2">
            {items.map((item, idx) => (
              <li key={item.id} className={`flex flex-wrap items-center gap-3 rounded-lg border p-3 ${item.status === "current" ? "border-[#138A73] bg-[#F0FAF7]" : "border-[#E7F4F0]"}`}>
                <span className="w-6 text-center font-bold text-[#1B355E]">{idx + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[#1B355E]">{item.title}</p>
                  <p className="text-xs text-[#5D7086]"><span className="capitalize">{item.kind}</span>{item.minutesAllotted ? ` · ${item.minutesAllotted} min` : ""}</p>
                </div>
                <Badge className={AGENDA_STATUS_STYLE[item.status]}>{item.status === "current" ? "under discussion" : item.status}</Badge>
                <div className="flex flex-wrap gap-1">
                  {item.status !== "current" && item.status !== "done" && (
                    <Button size="sm" variant="outline" onClick={() => setStatus.mutate({ id: item.id, status: "current" })}>Take up</Button>
                  )}
                  {item.status === "current" && (
                    <Button size="sm" className="bg-[#138A73] text-white" onClick={() => setStatus.mutate({ id: item.id, status: "done" })}>Done</Button>
                  )}
                  {item.status !== "deferred" && item.status !== "done" && (
                    <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: item.id, status: "deferred" })}>Defer</Button>
                  )}
                  <Button size="icon" variant="ghost" aria-label={`Move ${item.title} up`} disabled={idx === 0} onClick={() => move.mutate({ id: item.id, direction: "up" })}>
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label={`Move ${item.title} down`} disabled={idx === items.length - 1} onClick={() => move.mutate({ id: item.id, direction: "down" })}>
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label={`Remove ${item.title}`} onClick={() => window.confirm(`Remove "${item.title}"?`) && remove.mutate({ id: item.id })}>
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

// ── Roll call ────────────────────────────────────────────────────────────

function RollCall({ session }: { session: Session | null }) {
  const utils = trpc.useUtils();
  const roll = trpc.ccc.rollCall.get.useQuery({ sessionId: session?.id ?? 0 }, { enabled: !!session });
  const mark = trpc.ccc.rollCall.mark.useMutation({ onSuccess: () => void utils.ccc.rollCall.get.invalidate(), onError });

  if (!session) return <NeedsActive session={session} />;
  const r = roll.data;
  const closed = session.status === "concluded";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base text-[#1B355E]">Roll call (§8.1.8)</CardTitle>
        <CardDescription>
          Councils with a voting link. One third of them present forms a quorum.
          {closed && " The session has concluded, so the roll call is closed."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {r && (
          <div role="status" className={`rounded-lg p-3 text-sm font-medium ${r.quorumMet ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
            {r.present} of {r.total} present. {r.total === 0 ? "Add councils under Delegations first." : r.quorumMet ? "Quorum met." : `${r.quorumNeeded} needed for quorum.`}
          </div>
        )}
        <ul className="space-y-2">
          {(r?.councils ?? []).map((c) => (
            <li key={c.lcName} className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E7F4F0] p-3">
              <span className="flex-1 font-medium text-[#1B355E]">{c.lcName}</span>
              {c.markedAt && <span className="text-xs text-[#8A9BAE]">marked {when(c.markedAt)}</span>}
              <Button
                size="sm"
                variant={c.present ? "default" : "outline"}
                className={c.present ? "bg-emerald-600 text-white" : ""}
                aria-pressed={c.present}
                disabled={closed || mark.isPending}
                onClick={() => mark.mutate({ sessionId: session.id, lcName: c.lcName, present: !c.present })}
              >
                {c.present ? "Present" : "Mark present"}
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

// ── Decisions ────────────────────────────────────────────────────────────

function Decisions({ session }: { session: Session | null }) {
  const records = trpc.ccc.votes.list.useQuery(undefined);
  const list = (records.data ?? []).filter((v: any) => !session || v.sessionId === session.id || v.sessionId === null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base text-[#1B355E]">Decisions</CardTitle>
        <CardDescription>
          Plenary votes and election results recorded for this session. Announced results of <Link href="/admin/nga/elections" className="text-[#106E5B] underline">Elections</Link> and motions put to the house under{" "}
          <Link href={"/admin/nga/ccc"} className="text-[#106E5B] underline">CCC Review</Link> come here by themselves.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {records.isLoading ? (
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#138A73]" aria-label="Loading" />
        ) : list.length === 0 ? (
          <p className="py-6 text-center text-[#5D7086]">No decisions recorded yet.</p>
        ) : (
          <ul className="space-y-3">
            {list.map((v: any) => (
              <li key={v.id} className="rounded-lg border border-[#E7F4F0] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="capitalize">{v.kind}</Badge>
                  <Badge className={["passed", "elected"].includes(v.outcome) ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>
                    {OUTCOME_LABEL[v.outcome as keyof typeof OUTCOME_LABEL] ?? v.outcome}
                  </Badge>
                  <span className="text-xs text-[#8A9BAE]">{when(v.createdAt)}</span>
                </div>
                <p className="mt-2 font-medium text-[#1B355E]">{v.title || v.position}</p>
                <p className="mt-1 text-sm text-[#5D7086]">{v.summary}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
