import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle, ArrowLeft, CheckCircle, Clock, Hourglass, LifeBuoy, Loader2, Lock, Search, Send, UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { CATEGORY_LABELS, STATUS_LABELS } from "./MemberHelp";

// Officials with membership access work the members' support requests
// (admin.helpdesk). Overdue requests sort first, then by priority.

const PRIORITY_STYLES: Record<string, string> = {
  urgent: "bg-red-100 text-red-800",
  high: "bg-orange-100 text-orange-800",
  medium: "bg-slate-100 text-slate-700",
  low: "bg-slate-50 text-slate-500",
};

const OFFICIAL_STATUS: Record<string, string> = {
  open: "New",
  in_progress: "In progress",
  waiting_member: "Waiting for member",
  resolved: "Resolved",
  closed: "Closed",
};

const when = (d: string) =>
  new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function dueText(due: string): string {
  const ms = new Date(due).getTime() - Date.now();
  const h = Math.round(Math.abs(ms) / 3_600_000);
  if (ms < 0) return h < 1 ? "reply overdue" : `reply overdue by ${h}h`;
  return h < 1 ? "reply due within the hour" : `reply due in ${h}h`;
}

export default function AdminHelpdesk() {
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState("active");
  const [query, setQuery] = useState("");
  const stats = trpc.admin.helpdesk.stats.useQuery();
  const list = trpc.admin.helpdesk.list.useQuery({
    status: status === "all" ? undefined : (status as never),
    query: query.trim() || undefined,
  });

  if (selected !== null) return <TicketDetail id={selected} onBack={() => setSelected(null)} />;

  const s = stats.data;
  const tiles = [
    { label: "Needs a reply", value: (s?.open ?? 0), icon: AlertTriangle, color: "text-orange-600", filter: "open" },
    { label: "Overdue", value: s?.overdue ?? 0, icon: Clock, color: "text-red-600", filter: "overdue" },
    { label: "Waiting for member", value: s?.waiting_member ?? 0, icon: Hourglass, color: "text-purple-600", filter: "waiting_member" },
    { label: "Resolved", value: (s?.resolved ?? 0) + (s?.closed ?? 0), icon: CheckCircle, color: "text-green-600", filter: "resolved" },
  ];

  return (
    <div className="space-y-6 py-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1B355E]">Helpdesk</h1>
        <p className="text-sm text-[#5D7086]">
          Members' support requests. Overdue requests come first, then the most urgent. Members see every reply except internal notes.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {tiles.map((t) => (
          <button key={t.label} type="button" onClick={() => setStatus(t.filter)} className="text-left">
            <Card className={status === t.filter ? "border-[#138A73]" : undefined}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className={`rounded-lg bg-gray-50 p-2 ${t.color}`}><t.icon className="h-5 w-5" aria-hidden /></div>
                <div>
                  <p className="text-2xl font-bold text-[#1B355E]">{t.value}</p>
                  <p className="text-xs text-[#5D7086]">{t.label}</p>
                </div>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D7086]" aria-hidden />
          <Input className="pl-9" aria-label="Search requests" placeholder="Search by number, subject, member name or ID…"
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-[200px]" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="active">All unresolved</SelectItem>
            <SelectItem value="overdue">Overdue</SelectItem>
            <SelectItem value="open">New</SelectItem>
            <SelectItem value="in_progress">In progress</SelectItem>
            <SelectItem value="waiting_member">Waiting for member</SelectItem>
            <SelectItem value="resolved">Resolved</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
            <SelectItem value="all">Everything</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {list.isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>
          ) : (list.data ?? []).length === 0 ? (
            <div className="py-12 text-center text-[#5D7086]">
              <LifeBuoy className="mx-auto mb-3 h-12 w-12 opacity-30" aria-hidden />
              <p className="font-medium">No requests here</p>
              <p className="mt-1 text-sm">Members raise requests from "Help and feedback" in their portal.</p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E7F4F0]">
              {(list.data ?? []).map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setSelected(t.id)} className="flex w-full items-start gap-4 px-5 py-4 text-left hover:bg-[#F8FBFA]">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-[#1B355E]">{t.subject}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${PRIORITY_STYLES[t.priority]}`}>{t.priority}</span>
                        {t.overdue && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold uppercase text-white">Overdue</span>}
                      </div>
                      <p className="mt-1 text-xs text-[#5D7086]">
                        {t.number} · {t.requester.name}{t.requester.membershipId ? ` (${t.requester.membershipId})` : ""} · {CATEGORY_LABELS[t.category]}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-xs text-[#5D7086]">
                      <p className="font-medium text-[#1B355E]">{OFFICIAL_STATUS[t.status]}</p>
                      <p>{t.firstRespondedAt ? `updated ${when(t.updatedAt)}` : dueText(t.firstResponseDue)}</p>
                      <p>{t.assignee ? t.assignee.name : "Unassigned"}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function TicketDetail({ id, onBack }: { id: number; onBack: () => void }) {
  const utils = trpc.useUtils();
  const ticket = trpc.admin.helpdesk.get.useQuery({ id });
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const refresh = () => {
    utils.admin.helpdesk.get.invalidate({ id });
    utils.admin.helpdesk.list.invalidate();
    utils.admin.helpdesk.stats.invalidate();
  };
  const onError = (e: { message: string }) => toast.error(e.message);
  const reply = trpc.admin.helpdesk.reply.useMutation({
    onSuccess: (_, v) => {
      setBody("");
      toast.success(v.internal ? "Internal note added." : "Reply sent to the member.");
      refresh();
    },
    onError,
  });
  const setStatus = trpc.admin.helpdesk.setStatus.useMutation({ onSuccess: refresh, onError });
  const setPriority = trpc.admin.helpdesk.setPriority.useMutation({ onSuccess: refresh, onError });
  const assign = trpc.admin.helpdesk.assignToMe.useMutation({ onSuccess: refresh, onError });
  const t = ticket.data;

  return (
    <div className="space-y-5 py-6">
      <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> All requests</Button>
      {!t ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-bold text-[#1B355E]">{t.subject}</h1>
              <p className="mt-1 text-xs text-[#5D7086]">
                {t.number} · {t.requester.name}{t.requester.membershipId ? ` (${t.requester.membershipId})` : ""}
                {t.requester.email ? ` · ${t.requester.email}` : ""} · opened {when(t.createdAt)}
              </p>
            </div>
            <ol className="space-y-3">
              {t.messages.map((m) => (
                <li key={m.id} className={`rounded-xl border p-4 ${m.internal ? "border-amber-200 bg-amber-50" : m.fromStaff ? "border-[#BFE3D7] bg-[#F1FAF7]" : "border-[#E2E8F0] bg-white"}`}>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#5D7086]">
                    <span className="font-semibold text-[#1B355E]">
                      {m.authorName}{m.fromStaff ? " · official" : " · member"}
                      {m.internal && <span className="ml-2 inline-flex items-center gap-1 text-amber-800"><Lock className="h-3 w-3" aria-hidden /> internal note</span>}
                    </span>
                    <span>{when(m.at)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-[#23344E]">{m.body}</p>
                </li>
              ))}
            </ol>
            {t.status !== "closed" && (
              <form
                className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  reply.mutate({ id, body, internal });
                }}
              >
                <Label htmlFor="hd-staff-reply">{internal ? "Internal note (officials only)" : "Reply to the member"}</Label>
                <Textarea id="hd-staff-reply" rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm text-[#5D7086]">
                    <Switch checked={internal} onCheckedChange={setInternal} aria-label="Internal note" /> Internal note
                  </label>
                  <div className="flex gap-2">
                    {!internal && (
                      <Button type="button" variant="outline" disabled={reply.isPending || body.trim().length < 2}
                        onClick={() => reply.mutate({ id, body, waitForMember: true })}>
                        Send and wait for member
                      </Button>
                    )}
                    <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={reply.isPending || body.trim().length < 2}>
                      <Send className="mr-2 h-4 w-4" aria-hidden /> {internal ? "Add note" : "Send reply"}
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </div>

          <Card className="h-fit">
            <CardContent className="space-y-4 pt-6 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5D7086]">Status</p>
                <Select value={t.status} onValueChange={(v) => setStatus.mutate({ id, status: v as never })}>
                  <SelectTrigger className="mt-1" aria-label="Status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(OFFICIAL_STATUS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-[#5D7086]">Member sees: {STATUS_LABELS[t.status]?.label}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5D7086]">Priority</p>
                <Select value={t.priority} onValueChange={(v) => setPriority.mutate({ id, priority: v as never })}>
                  <SelectTrigger className="mt-1" aria-label="Priority"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="urgent">Urgent (reply within 4h)</SelectItem>
                    <SelectItem value="high">High (24h)</SelectItem>
                    <SelectItem value="medium">Medium (48h)</SelectItem>
                    <SelectItem value="low">Low (72h)</SelectItem>
                  </SelectContent>
                </Select>
                {!t.firstRespondedAt && (
                  <p className={`mt-1 text-xs ${t.overdue ? "font-semibold text-red-600" : "text-[#5D7086]"}`}>{dueText(t.firstResponseDue)}</p>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5D7086]">Handled by</p>
                <p className="mt-1 text-[#1B355E]">{t.assignee?.name ?? "Nobody yet"}</p>
                <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => assign.mutate({ id, release: Boolean(t.assignee) })}>
                  <UserCheck className="mr-2 h-4 w-4" aria-hidden /> {t.assignee ? "Release" : "Take this request"}
                </Button>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5D7086]">Topic</p>
                <p className="mt-1 text-[#1B355E]">{CATEGORY_LABELS[t.category]}</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
