import { trpc } from "@/lib/trpc";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Loader2, Plus, FileText, Users, Gavel, CheckCircle2, Clock, Play, Pause, StopCircle,
  ListOrdered, ScrollText, ArrowUp, ArrowDown, Minus, Download,
} from "lucide-react";
import { toast } from "sonner";
import { PlenarySlides } from "@/components/council/PlenarySlides";
import { MAJORITIES, plenaryCheck } from "@shared/ccc/voteRules";

// ─── Constants ──────────────────────────────────────────────────────────
const SESSION_TYPES = [
  { value: "regular", label: "Regular plenary" },
  { value: "special", label: "Special plenary" },
  { value: "emergency", label: "Emergency plenary" },
  { value: "annual", label: "NGA — annual general assembly (§8.1)" },
] as const;

const MOTION_TYPES = [
  { value: "main", label: "Main motion" },
  { value: "amendment", label: "Amendment" },
  { value: "procedural", label: "Procedural motion (§8.4.11)" },
  { value: "closure", label: "Closure of debate (§8.4.11(b))" },
  { value: "adjournment", label: "Adjournment (§8.4.11(d))" },
  { value: "point_of_order", label: "Point of order (§8.5)" },
] as const;

const SESSION_STATUS_COLORS: Record<string, string> = {
  proposed: "bg-gray-100 text-gray-700",
  scheduled: "bg-blue-100 text-blue-700",
  in_progress: "bg-emerald-100 text-emerald-700",
  suspended: "bg-amber-100 text-amber-700",
  adjourned: "bg-slate-100 text-slate-600",
  completed: "bg-slate-100 text-slate-600",
};

const MOTION_STATUS_COLORS: Record<string, string> = {
  proposed: "bg-blue-100 text-blue-700",
  seconded: "bg-indigo-100 text-indigo-700",
  under_debate: "bg-yellow-100 text-yellow-700",
  voting: "bg-orange-100 text-orange-700",
  adopted: "bg-emerald-100 text-emerald-700",
  rejected: "bg-red-100 text-red-700",
  withdrawn: "bg-gray-100 text-gray-500",
};

type Majority = "simple" | "absolute" | "relative" | "two_thirds";
type RollVote = "yes" | "no" | "abstain";

const label = (s?: string | null) => (s ?? "").replace(/_/g, " ");
const onError = (e: { message: string }) => toast.error(e.message);
const when = (v?: string | Date | null) =>
  v ? new Date(v).toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }) + " PKT" : "—";

// ─── Component ──────────────────────────────────────────────────────────
export default function AdminPlenary() {
  const [selectedTab, setSelectedTab] = useState("sessions");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createSessionOpen, setCreateSessionOpen] = useState(false);
  const [createMotionOpen, setCreateMotionOpen] = useState(false);
  const [voteMotion, setVoteMotion] = useState<any>(null);
  const [resolutionFor, setResolutionFor] = useState<any>(null);

  const [newSession, setNewSession] = useState({
    title: "", description: "", type: "regular" as (typeof SESSION_TYPES)[number]["value"],
    scheduledStart: "", scheduledEnd: "", quorumRequired: 33,
  });
  const [newMotion, setNewMotion] = useState({ text: "", type: "main" as (typeof MOTION_TYPES)[number]["value"] });
  const [vote, setVote] = useState({ majority: "simple" as Majority, mode: "roll" as "roll" | "count", totalRights: 0, present: 0, yes: 0, no: 0, abstain: 0 });
  const [roll, setRoll] = useState<Record<string, RollVote>>({});
  const [resolution, setResolution] = useState({ number: "", title: "", text: "" });
  const [speakerName, setSpeakerName] = useState("");
  const [speakerPriority, setSpeakerPriority] = useState("normal");
  const [speakers, setSpeakers] = useState<Array<{ id: number; name: string; priority: string }>>([]);

  // ─── Queries ────────────────────────────────────────────────────────
  const utils = trpc.useUtils();
  const availability = trpc.admin.plenary.availability.useQuery();
  const noDatabase = availability.data?.database === false;
  const sessionsQuery = trpc.admin.plenary.listSessions.useQuery({ status: statusFilter === "all" ? undefined : statusFilter, limit: 50 });
  const resolutionsQuery = trpc.admin.plenary.listResolutions.useQuery({ limit: 50 });
  const detail = trpc.admin.plenary.getSession.useQuery({ sessionId: selectedId ?? 0 }, { enabled: selectedId !== null });
  const councils = trpc.admin.plenary.votingCouncils.useQuery();
  const refresh = () => utils.admin.plenary.invalidate();

  const createSession = trpc.admin.plenary.createSession.useMutation({
    onSuccess: (r) => {
      toast.success("Session scheduled");
      setCreateSessionOpen(false);
      setSelectedId(r.id);
      setNewSession({ title: "", description: "", type: "regular", scheduledStart: "", scheduledEnd: "", quorumRequired: 33 });
      void refresh();
    },
    onError,
  });
  const setSessionStatus = trpc.admin.plenary.setSessionStatus.useMutation({ onSuccess: () => { toast.success("Session updated"); void refresh(); }, onError });
  const proposeMotion = trpc.admin.plenary.proposeMotion.useMutation({
    onSuccess: () => { toast.success("Motion proposed"); setCreateMotionOpen(false); setNewMotion({ text: "", type: "main" }); void refresh(); },
    onError,
  });
  const motionAction = trpc.admin.plenary.motionAction.useMutation({ onSuccess: () => void refresh(), onError });
  const recordVote = trpc.admin.plenary.recordVote.useMutation({
    onSuccess: (r) => { toast.success(r.adopted ? "Motion adopted" : "Motion not adopted"); setVoteMotion(null); setRoll({}); void refresh(); },
    onError,
  });
  const createResolution = trpc.admin.plenary.createResolution.useMutation({
    onSuccess: () => { toast.success("Resolution recorded"); setResolutionFor(null); void refresh(); },
    onError,
  });

  const sessions = (sessionsQuery.data ?? []) as any[];
  const resolutions = (resolutionsQuery.data ?? []) as any[];
  const session = detail.data as any;
  const motions = (session?.motions ?? []) as any[];
  const votes = (session?.votes ?? []) as any[];
  const councilNames = councils.data?.councils ?? [];

  // ─── Vote counting (shared bylaws rules, same as CCC Review) ───────
  const counted =
    vote.mode === "roll"
      ? {
          totalRights: councilNames.length,
          present: Object.keys(roll).length,
          yes: Object.values(roll).filter((v) => v === "yes").length,
          no: Object.values(roll).filter((v) => v === "no").length,
          abstain: Object.values(roll).filter((v) => v === "abstain").length,
        }
      : { totalRights: vote.totalRights, present: vote.present, yes: vote.yes, no: vote.no, abstain: vote.abstain };
  const check = plenaryCheck({
    totalRights: counted.totalRights,
    present: counted.present,
    votesFor: counted.yes,
    votesAgainst: counted.no,
    abstentions: counted.abstain,
    majority: vote.majority,
  });

  const openVote = (motion: any) => {
    setVote((v) => ({ ...v, mode: councilNames.length ? "roll" : "count", totalRights: councilNames.length || v.totalRights }));
    setRoll({});
    setVoteMotion(motion);
  };

  const submitVote = () => {
    if (!session || !voteMotion) return;
    recordVote.mutate({
      sessionId: session.id,
      motionId: voteMotion.id,
      majority: vote.majority,
      ...counted,
      roll: vote.mode === "roll" ? Object.entries(roll).map(([council, v]) => ({ council, vote: v })) : undefined,
    });
  };

  const minutesMarkdown = () => {
    if (!session) return "";
    const lines = [
      `# Minutes: ${session.title}`,
      "",
      `- Type: ${label(session.type)}`,
      `- Scheduled: ${when(session.scheduledStart)} to ${when(session.scheduledEnd)}`,
      `- Opened: ${when(session.actualStart)}`,
      `- Closed: ${when(session.actualEnd)}`,
      `- Chair: ${session.chairName ?? "—"}; Secretary: ${session.secretaryName ?? "—"}`,
      `- Quorum required: ${session.quorumRequired ?? 33}%`,
      "",
      "## Motions",
      "",
    ];
    if (!motions.length) lines.push("No motions were moved.");
    [...motions].reverse().forEach((m, i) => {
      lines.push(`${i + 1}. **${label(m.type)}** (${label(m.status)}): ${m.text}`);
      lines.push(`   - Moved by ${m.proposedByName ?? "—"}${m.secondedByName ? `, seconded by ${m.secondedByName}` : ""}`);
      const v = votes.find((x) => x.motionId === m.id);
      if (v) {
        lines.push(`   - Vote (${label(v.method)}): ${v.result.yes} for, ${v.result.no} against, ${v.result.abstain} abstaining, ${v.result.absent} absent; quorum ${v.quorumMet ? "met" : "not met"}; ${v.result.adopted ? "adopted" : "not adopted"}.`);
        const rollCall = (v.votes ?? []).filter((r: any) => r.council);
        if (rollCall.length) lines.push(`   - Roll call: ${rollCall.map((r: any) => `${r.council} ${r.vote}`).join("; ")}`);
      }
    });
    const resos = (session.resolutions ?? []) as any[];
    if (resos.length) {
      lines.push("", "## Resolutions", "");
      resos.forEach((r) => lines.push(`- **${r.number}: ${r.title}**: ${r.text}`));
    }
    return lines.join("\n");
  };

  const downloadMinutes = () => {
    const url = URL.createObjectURL(new Blob([minutesMarkdown()], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${session.title.replace(/[^\w-]+/g, "-")}-minutes.md` });
    a.click();
    URL.revokeObjectURL(url);
  };

  const pickSession = (id: number, tab = "motions") => {
    setSelectedId(id);
    setSelectedTab(tab);
  };

  const needsSession = (
    <Card className="py-10 text-center">
      <CardContent className="text-[#5D7086]">Pick a session on the Sessions tab first.</CardContent>
    </Card>
  );

  return (
    <div className="py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#106E5B]">Governance</p>
          <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#1B355E]">Plenary Console</h1>
          <p className="mt-2 text-[#66788D]">§8.4: sessions, motions, speakers, roll-call votes, resolutions and minutes</p>
        </div>
        <Button className="bg-[#138A73] hover:bg-[#106E5B] text-white" disabled={noDatabase} onClick={() => setCreateSessionOpen(true)}>
          <Plus className="h-4 w-4 mr-2" aria-hidden /> New Session
        </Button>
      </div>

      {noDatabase && (
        <Card role="status" className="border-amber-200 bg-amber-50">
          <CardContent className="p-4 text-sm text-amber-900">
            The Plenary Console saves to the portal's database, which isn't connected on this server, so nothing here can be saved yet.
            Council voting with private links in NGA › CCC Review works without it.
          </CardContent>
        </Card>
      )}

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Sessions", value: sessions.length, icon: Users, color: "text-[#106E5B]", bg: "bg-[#E7F4F0]" },
          { label: "In progress", value: sessions.filter((s) => s.status === "in_progress").length, icon: Play, color: "text-emerald-600", bg: "bg-emerald-50" },
          { label: "Resolutions", value: resolutions.length, icon: FileText, color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Voting councils", value: councilNames.length, icon: CheckCircle2, color: "text-green-600", bg: "bg-green-50" },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${stat.bg}`}>
                  <stat.icon className={`h-5 w-5 ${stat.color}`} aria-hidden />
                </div>
                <div>
                  <p className="text-2xl font-bold text-[#1B355E]">{stat.value}</p>
                  <p className="text-xs text-[#66788D]">{stat.label}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <Tabs value={selectedTab} onValueChange={setSelectedTab}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <TabsList className="border border-[#D9E4E1] bg-[#E9F0EE]">
            <TabsTrigger value="sessions">Sessions</TabsTrigger>
            <TabsTrigger value="motions">Motions</TabsTrigger>
            <TabsTrigger value="speaker_queue">Speakers</TabsTrigger>
            <TabsTrigger value="votes">Voting Record</TabsTrigger>
            <TabsTrigger value="minutes">Minutes</TabsTrigger>
            <TabsTrigger value="slides">Slides</TabsTrigger>
          </TabsList>
          {session && <p className="text-sm text-[#5D7086]">Working on: <strong className="text-[#1B355E]">{session.title}</strong></p>}
        </div>

        <TabsContent value="slides"><PlenarySlides /></TabsContent>

        {/* ─── Sessions ─── */}
        <TabsContent value="sessions" className="space-y-4">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-48" aria-label="Filter by status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {Object.keys(SESSION_STATUS_COLORS).map((s) => <SelectItem key={s} value={s}>{label(s)}</SelectItem>)}
            </SelectContent>
          </Select>

          {sessionsQuery.isLoading ? (
            <Card className="py-16 text-center"><CardContent><Loader2 className="mx-auto h-8 w-8 animate-spin text-[#138A73]" aria-label="Loading" /></CardContent></Card>
          ) : sessions.length === 0 ? (
            <Card className="py-12 text-center"><CardContent><Gavel className="mx-auto mb-4 h-12 w-12 text-[#8A9BAE]" aria-hidden /><p className="text-[#5D7086]">No plenary sessions yet.</p></CardContent></Card>
          ) : (
            <div className="space-y-4">
              {sessions.map((s) => (
                <Card key={s.id} className={s.id === selectedId ? "border-[#138A73]" : ""}>
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex-1">
                        <h3 className="text-lg font-semibold text-[#1B355E]">{s.title}</h3>
                        {s.description && <p className="text-sm text-[#5D7086] mt-1">{s.description}</p>}
                      </div>
                      <div className="flex gap-2">
                        <Badge className={SESSION_STATUS_COLORS[s.status] ?? ""}>{label(s.status)}</Badge>
                        {s.type === "annual" && <Badge className="bg-blue-100 text-blue-700">§8.1 NGA</Badge>}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm text-[#5D7086]">
                      <div><span className="text-[#8A9BAE]">Start:</span> {when(s.scheduledStart)}</div>
                      <div><span className="text-[#8A9BAE]">End:</span> {when(s.scheduledEnd)}</div>
                      <div><span className="text-[#8A9BAE]">Type:</span> {label(s.type)}</div>
                      <div><span className="text-[#8A9BAE]">Quorum:</span> {s.quorumRequired ?? 33}%</div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => pickSession(s.id)}>Open motions</Button>
                      {["proposed", "scheduled", "suspended"].includes(s.status) && (
                        <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={setSessionStatus.isPending} onClick={() => setSessionStatus.mutate({ sessionId: s.id, status: "in_progress" })}>
                          <Play className="h-3 w-3 mr-1" aria-hidden /> {s.status === "suspended" ? "Resume" : "Start session"}
                        </Button>
                      )}
                      {s.status === "in_progress" && (
                        <>
                          <Button size="sm" variant="outline" disabled={setSessionStatus.isPending} onClick={() => setSessionStatus.mutate({ sessionId: s.id, status: "suspended" })}>
                            <Pause className="h-3 w-3 mr-1" aria-hidden /> Suspend
                          </Button>
                          <Button
                            size="sm"
                            className="bg-red-600 text-white hover:bg-red-700"
                            disabled={setSessionStatus.isPending}
                            onClick={() => window.confirm(`Close "${s.title}"? This records the end time.`) && setSessionStatus.mutate({ sessionId: s.id, status: "completed" })}
                          >
                            <StopCircle className="h-3 w-3 mr-1" aria-hidden /> Close session
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ─── Motions ─── */}
        <TabsContent value="motions" className="space-y-4">
          {!session ? needsSession : (
            <>
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-semibold text-[#1B355E]">Motions</h3>
                <Button
                  size="sm"
                  className="bg-[#138A73] text-white"
                  disabled={session.status !== "in_progress"}
                  title={session.status === "in_progress" ? undefined : "Start the session to take motions"}
                  onClick={() => setCreateMotionOpen(true)}
                >
                  <Plus className="h-3 w-3 mr-1" aria-hidden /> Move a motion
                </Button>
              </div>
              {motions.length === 0 ? (
                <Card className="py-12 text-center"><CardContent><FileText className="mx-auto mb-4 h-12 w-12 text-[#8A9BAE]" aria-hidden /><p className="text-[#5D7086]">No motions yet.</p></CardContent></Card>
              ) : (
                <div className="space-y-3">
                  {motions.map((m) => {
                    const done = ["adopted", "rejected", "withdrawn"].includes(m.status);
                    const hasResolution = (session.resolutions ?? []).some((r: any) => r.motionId === m.id);
                    return (
                      <Card key={m.id}>
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1">
                              <Badge variant="outline" className="capitalize mb-1">{label(m.type)}</Badge>
                              <p className="text-sm text-[#33475B] whitespace-pre-wrap">{m.text}</p>
                              <p className="text-xs text-[#8A9BAE] mt-2">
                                Moved by {m.proposedByName ?? "—"}{m.secondedByName ? ` · seconded by ${m.secondedByName}` : ""}
                              </p>
                            </div>
                            <Badge className={MOTION_STATUS_COLORS[m.status] ?? ""}>{label(m.status)}</Badge>
                          </div>
                          {!done && session.status === "in_progress" && (
                            <div className="mt-3 flex flex-wrap gap-2 border-t border-[#E7F4F0] pt-3">
                              {m.status === "proposed" && <Button size="sm" variant="outline" disabled={motionAction.isPending} onClick={() => motionAction.mutate({ motionId: m.id, action: "second" })}>Second</Button>}
                              {m.status === "seconded" && <Button size="sm" className="bg-blue-600 text-white" disabled={motionAction.isPending} onClick={() => motionAction.mutate({ motionId: m.id, action: "debate" })}>Open debate</Button>}
                              {["seconded", "under_debate"].includes(m.status) && <Button size="sm" className="bg-orange-600 text-white" onClick={() => openVote(m)}>Take the vote</Button>}
                              <Button size="sm" variant="outline" disabled={motionAction.isPending} onClick={() => window.confirm("Withdraw this motion?") && motionAction.mutate({ motionId: m.id, action: "withdraw" })}>Withdraw</Button>
                            </div>
                          )}
                          {m.status === "adopted" && !hasResolution && (
                            <div className="mt-3 border-t border-[#E7F4F0] pt-3">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setResolution({ number: `NGA/${new Date().getFullYear()}/${String((resolutions.length ?? 0) + 1).padStart(2, "0")}`, title: "", text: m.text });
                                  setResolutionFor(m);
                                }}
                              >
                                Record as resolution
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ─── Speakers ─── */}
        <TabsContent value="speaker_queue" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg text-[#1B355E] flex items-center gap-2"><ListOrdered className="h-5 w-5" aria-hidden /> Speakers ({speakers.length})</CardTitle>
              <CardDescription>The chair's working list for this screen. It isn't saved, so keep this tab open during the session.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-2 mb-4 sm:flex-row">
                <Input aria-label="Delegate name" placeholder="Delegate name" value={speakerName} onChange={(e) => setSpeakerName(e.target.value)} className="flex-1" />
                <Select value={speakerPriority} onValueChange={setSpeakerPriority}>
                  <SelectTrigger className="sm:w-48" aria-label="Kind of intervention"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Speaker</SelectItem>
                    <SelectItem value="right_of_reply">Right of reply</SelectItem>
                    <SelectItem value="point_of_order">Point of order (§8.5)</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  disabled={!speakerName.trim()}
                  onClick={() => {
                    const entry = { id: Date.now(), name: speakerName.trim(), priority: speakerPriority };
                    // Points of order go to the front of the list (§8.5).
                    setSpeakers((prev) => (speakerPriority === "point_of_order" ? [entry, ...prev] : [...prev, entry]));
                    setSpeakerName("");
                    setSpeakerPriority("normal");
                  }}
                >
                  Add
                </Button>
                <Button variant="outline" disabled={!speakers.length} onClick={() => setSpeakers((prev) => prev.slice(1))}>Next speaker</Button>
              </div>
              {speakers.length === 0 ? (
                <p className="text-center py-8 text-[#5D7086]">No one is waiting to speak.</p>
              ) : (
                <ol className="space-y-2">
                  {speakers.map((sp, idx) => (
                    <li key={sp.id} className={`flex items-center gap-3 rounded-lg border p-3 ${idx === 0 ? "border-[#138A73] bg-[#F0FAF7]" : "border-[#E7F4F0]"}`}>
                      <span className="text-lg font-bold text-[#1B355E] w-8 text-center">{idx + 1}</span>
                      <div className="flex-1">
                        <p className="font-medium text-[#1B355E]">{sp.name}</p>
                        <p className="text-xs text-[#5D7086]">{label(sp.priority === "normal" ? "speaker" : sp.priority)}</p>
                      </div>
                      {idx === 0 && <Badge className="bg-emerald-100 text-emerald-700">Has the floor</Badge>}
                      <Button size="sm" variant="ghost" aria-label={`Remove ${sp.name}`} onClick={() => setSpeakers((prev) => prev.filter((x) => x.id !== sp.id))}>×</Button>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── Voting record ─── */}
        <TabsContent value="votes" className="space-y-4">
          {!session ? needsSession : (
            <Card>
              <CardHeader><CardTitle className="text-lg text-[#1B355E]">Voting Record</CardTitle></CardHeader>
              <CardContent>
                {votes.length === 0 ? (
                  <p className="text-center py-8 text-[#5D7086]">No votes taken in this session yet.</p>
                ) : (
                  <div className="space-y-3">
                    {votes.map((v) => {
                      const m = motions.find((x) => x.id === v.motionId);
                      const rollCall = (v.votes ?? []).filter((r: any) => r.council);
                      return (
                        <div key={v.id} className="rounded-lg border border-[#E7F4F0] p-4">
                          <div className="flex items-center gap-2">
                            <Badge className={v.result.adopted ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>{v.result.adopted ? "Adopted" : "Not adopted"}</Badge>
                            <span className="text-xs text-[#5D7086]">{label(v.method)} · {when(v.endedAt)}</span>
                          </div>
                          <p className="mt-2 text-sm text-[#33475B] line-clamp-2">{m?.text ?? `Motion #${v.motionId}`}</p>
                          <p className="mt-1 text-xs text-[#5D7086]">
                            {v.result.yes} for · {v.result.no} against · {v.result.abstain} abstaining · {v.result.absent} absent · quorum {v.quorumMet ? "met" : "not met"}
                          </p>
                          {rollCall.length > 0 && (
                            <p className="mt-1 text-xs text-[#5D7086]">Roll call: {rollCall.map((r: any) => `${r.council} ${r.vote}`).join("; ")}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ─── Minutes ─── */}
        <TabsContent value="minutes" className="space-y-4">
          {!session ? needsSession : (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg text-[#1B355E] flex items-center gap-2"><ScrollText className="h-5 w-5" aria-hidden /> Minutes</CardTitle>
                <CardDescription>Drafted from the session record: times, motions, movers, votes and resolutions.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Textarea aria-label="Minutes draft" readOnly rows={16} value={minutesMarkdown()} className="font-mono text-xs" />
                <Button variant="outline" onClick={downloadMinutes}><Download className="h-4 w-4 mr-2" aria-hidden /> Download minutes (.md)</Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* ─── Create Session ─── */}
      <Dialog open={createSessionOpen} onOpenChange={setCreateSessionOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Schedule a plenary session</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1"><Label htmlFor="ps-title">Title *</Label><Input id="ps-title" value={newSession.title} onChange={(e) => setNewSession({ ...newSession, title: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="ps-desc">Description</Label><Textarea id="ps-desc" value={newSession.description} onChange={(e) => setNewSession({ ...newSession, description: e.target.value })} rows={2} /></div>
            <div className="space-y-1">
              <Label htmlFor="ps-type">Type</Label>
              <Select value={newSession.type} onValueChange={(v) => setNewSession({ ...newSession, type: v as typeof newSession.type })}>
                <SelectTrigger id="ps-type"><SelectValue /></SelectTrigger>
                <SelectContent>{SESSION_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label htmlFor="ps-quorum">Quorum required (%)</Label><Input id="ps-quorum" type="number" min={1} max={100} value={newSession.quorumRequired} onChange={(e) => setNewSession({ ...newSession, quorumRequired: Number(e.target.value) })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1"><Label htmlFor="ps-start">Start *</Label><Input id="ps-start" type="datetime-local" value={newSession.scheduledStart} onChange={(e) => setNewSession({ ...newSession, scheduledStart: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="ps-end">End *</Label><Input id="ps-end" type="datetime-local" value={newSession.scheduledEnd} onChange={(e) => setNewSession({ ...newSession, scheduledEnd: e.target.value })} /></div>
            </div>
            <p className="text-xs text-[#5D7086]">You'll be recorded as chair and secretary.</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateSessionOpen(false)}>Cancel</Button>
              <Button
                className="bg-[#138A73] text-white"
                disabled={newSession.title.trim().length < 3 || !newSession.scheduledStart || !newSession.scheduledEnd || createSession.isPending}
                onClick={() =>
                  createSession.mutate({
                    title: newSession.title.trim(),
                    description: newSession.description || undefined,
                    type: newSession.type,
                    quorumRequired: newSession.quorumRequired,
                    scheduledStart: new Date(newSession.scheduledStart),
                    scheduledEnd: new Date(newSession.scheduledEnd),
                  })
                }
              >
                {createSession.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden />} Schedule
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Move a motion ─── */}
      <Dialog open={createMotionOpen} onOpenChange={setCreateMotionOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Move a motion</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1">
              <Label htmlFor="pm-type">Kind of motion</Label>
              <Select value={newMotion.type} onValueChange={(v) => setNewMotion({ ...newMotion, type: v as typeof newMotion.type })}>
                <SelectTrigger id="pm-type"><SelectValue /></SelectTrigger>
                <SelectContent>{MOTION_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label htmlFor="pm-text">Text of the motion *</Label><Textarea id="pm-text" value={newMotion.text} onChange={(e) => setNewMotion({ ...newMotion, text: e.target.value })} rows={5} /></div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateMotionOpen(false)}>Cancel</Button>
              <Button className="bg-[#138A73] text-white" disabled={!session || newMotion.text.trim().length < 5 || proposeMotion.isPending} onClick={() => session && proposeMotion.mutate({ sessionId: session.id, text: newMotion.text.trim(), type: newMotion.type })}>
                Move motion
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Take the vote ─── */}
      <Dialog open={!!voteMotion} onOpenChange={(o) => !o && setVoteMotion(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Take the vote — §8.4.5, §8.7.1</DialogTitle></DialogHeader>
          {voteMotion && (
            <div className="space-y-4 py-2">
              <p className="text-sm text-[#33475B] line-clamp-3">{voteMotion.text}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="pv-majority">Majority required</Label>
                  <Select value={vote.majority} onValueChange={(v) => setVote({ ...vote, majority: v as Majority })}>
                    <SelectTrigger id="pv-majority"><SelectValue /></SelectTrigger>
                    <SelectContent>{MAJORITIES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label} ({m.clause})</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pv-mode">How</Label>
                  <Select value={vote.mode} onValueChange={(v) => setVote({ ...vote, mode: v as "roll" | "count" })}>
                    <SelectTrigger id="pv-mode"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="roll" disabled={!councilNames.length}>Roll call by council</SelectItem>
                      <SelectItem value="count">Enter the counts</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {vote.mode === "roll" ? (
                <div className="space-y-1">
                  <p className="text-xs text-[#5D7086]">
                    Councils with voting rights in {councils.data?.sessionTitle ?? "the current NGA session"} (one vote each, §8.7.1). Leave a council blank if it's absent.
                  </p>
                  {councilNames.map((name) => (
                    <div key={name} className="flex items-center gap-3 rounded-lg border border-[#E7F4F0] p-2">
                      <span className="flex-1 font-medium text-[#1B355E]">{name}</span>
                      {([["yes", "For", ArrowUp, "bg-emerald-600"], ["no", "Against", ArrowDown, "bg-red-600"], ["abstain", "Abstain", Minus, "bg-gray-600"]] as const).map(([v, text, Icon, on]) => (
                        <Button
                          key={v}
                          size="sm"
                          variant={roll[name] === v ? "default" : "outline"}
                          className={roll[name] === v ? `${on} text-white` : ""}
                          aria-pressed={roll[name] === v}
                          onClick={() => setRoll((r) => {
                            const next = { ...r };
                            if (next[name] === v) delete next[name];
                            else next[name] = v;
                            return next;
                          })}
                        >
                          <Icon className="h-3 w-3 mr-1" aria-hidden /> {text}
                        </Button>
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {([["totalRights", "Voting rights"], ["present", "Present"], ["yes", "For"], ["no", "Against"], ["abstain", "Abstaining"]] as const).map(([k, text]) => (
                    <div key={k} className="space-y-1">
                      <Label htmlFor={`pv-${k}`}>{text}</Label>
                      <Input id={`pv-${k}`} type="number" min={0} value={vote[k]} onChange={(e) => setVote({ ...vote, [k]: Math.max(0, Number(e.target.value)) })} />
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-lg bg-[#F4F8F7] p-4 text-sm">
                <p className="font-semibold text-[#1B355E]">
                  {counted.yes} for · {counted.no} against · {counted.abstain} abstaining · {counted.present} of {counted.totalRights} present
                </p>
                <ul className="mt-2 space-y-1">
                  {check.checks.map((c) => (
                    <li key={c.clause + c.requirement} className={c.status === "pass" ? "text-emerald-700" : c.status === "fail" ? "text-red-700" : "text-[#5D7086]"}>
                      {c.status === "pass" ? "✓" : c.status === "fail" ? "✗" : "•"} {c.clause}: {c.finding}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 font-semibold text-[#1B355E]">Result if recorded now: {check.outcome === "passed" ? "adopted" : check.outcome === "no_quorum" ? "not adopted (no quorum)" : "not adopted"}</p>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setVoteMotion(null)}>Cancel</Button>
                <Button
                  className="bg-[#138A73] text-white"
                  disabled={counted.totalRights < 1 || counted.yes + counted.no + counted.abstain === 0 || counted.yes + counted.no + counted.abstain > counted.present || counted.present > counted.totalRights || recordVote.isPending}
                  onClick={() => window.confirm("Record this vote? The result is final.") && submitVote()}
                >
                  {recordVote.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden />} Record vote
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Record resolution ─── */}
      <Dialog open={!!resolutionFor} onOpenChange={(o) => !o && setResolutionFor(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Record resolution</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1"><Label htmlFor="pr-num">Number *</Label><Input id="pr-num" value={resolution.number} onChange={(e) => setResolution({ ...resolution, number: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pr-title">Title *</Label><Input id="pr-title" value={resolution.title} onChange={(e) => setResolution({ ...resolution, title: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pr-text">Text *</Label><Textarea id="pr-text" rows={5} value={resolution.text} onChange={(e) => setResolution({ ...resolution, text: e.target.value })} /></div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setResolutionFor(null)}>Cancel</Button>
              <Button
                className="bg-[#138A73] text-white"
                disabled={!session || !resolution.number.trim() || resolution.title.trim().length < 3 || resolution.text.trim().length < 5 || createResolution.isPending}
                onClick={() => session && resolutionFor && createResolution.mutate({ sessionId: session.id, motionId: resolutionFor.id, number: resolution.number.trim(), title: resolution.title.trim(), text: resolution.text.trim() })}
              >
                Record
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Footer hint */}
      <p className="flex items-center gap-1 text-xs text-[#8A9BAE]"><Clock className="h-3 w-3" aria-hidden /> Times are shown in Pakistan time.</p>
    </div>
  );
}
