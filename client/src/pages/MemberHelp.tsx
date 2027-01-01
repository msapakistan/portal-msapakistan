import { Link } from "wouter";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, LifeBuoy, Loader2, Plus, Send } from "lucide-react";
import { toast } from "sonner";

// Members raise support requests and follow the replies (member.helpdesk).

export const CATEGORY_LABELS: Record<string, string> = {
  membership: "Membership",
  card: "Membership card or letter",
  account: "Account and sign-in",
  events: "Events and activities",
  finance: "Fees and payments",
  elections: "Elections and voting",
  other: "Something else",
};

export const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  open: { label: "Received", className: "bg-amber-100 text-amber-800" },
  in_progress: { label: "Being handled", className: "bg-blue-100 text-blue-800" },
  waiting_member: { label: "Waiting for your reply", className: "bg-purple-100 text-purple-800" },
  resolved: { label: "Resolved", className: "bg-green-100 text-green-800" },
  closed: { label: "Closed", className: "bg-gray-100 text-gray-700" },
};

const when = (d: string) =>
  new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export default function MemberHelp() {
  const utils = trpc.useUtils();
  const mine = trpc.member.helpdesk.mine.useQuery();
  const [view, setView] = useState<"list" | "new" | number>("list");

  if (view === "new") {
    return (
      <NewRequest
        onCancel={() => setView("list")}
        onCreated={(id) => {
          utils.member.helpdesk.mine.invalidate();
          setView(id);
        }}
      />
    );
  }
  if (typeof view === "number") return <RequestThread id={view} onBack={() => setView("list")} />;

  const tickets = mine.data ?? [];
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <PageHeader
        label="Support"
        title="Help and feedback"
        description="Ask the National Office about your membership, card, account or anything else. You'll see every reply here."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild><Link href="/feedback">Give feedback</Link></Button>
            <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => setView("new")}>
              <Plus className="mr-2 h-4 w-4" aria-hidden /> New request
            </Button>
          </div>
        }
      />
      <Card>
        <CardContent className="p-0">
          {mine.isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>
          ) : tickets.length === 0 ? (
            <div className="py-12 text-center text-[#5D7086]">
              <LifeBuoy className="mx-auto mb-3 h-10 w-10 opacity-30" aria-hidden />
              <p className="font-medium text-[#1B355E]">No requests yet</p>
              <p className="mt-1 text-sm">If something isn't right with your membership, start a new request.</p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E7F4F0]">
              {tickets.map((t) => {
                const s = STATUS_LABELS[t.status] ?? STATUS_LABELS.open;
                const last = t.messages[t.messages.length - 1];
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => setView(t.id)} className="w-full px-5 py-4 text-left hover:bg-[#F8FBFA]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1B355E]">{t.subject}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.className}`}>{s.label}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#66788D]">
                        {t.number} · {CATEGORY_LABELS[t.category]} · updated {when(t.updatedAt)}
                        {last?.fromStaff ? " · new reply from the National Office" : ""}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function NewRequest({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: number) => void }) {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("membership");
  const [priority, setPriority] = useState("medium");
  const [body, setBody] = useState("");
  const create = trpc.member.helpdesk.create.useMutation({
    onSuccess: (t) => {
      toast.success(`Request ${t.number} sent. The National Office will reply here.`);
      onCreated(t.id);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Button variant="ghost" size="sm" onClick={onCancel}><ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> All requests</Button>
      <PageHeader label="Support" title="New request" description="Tell us what you need. Please don't share passwords." />
      <Card>
        <CardContent className="space-y-4 pt-6">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ subject, category: category as never, priority: priority as never, body });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="hd-subject">Subject</Label>
              <Input id="hd-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={160}
                placeholder="For example: My card shows the wrong institution" required minLength={4} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="hd-category">Topic</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger id="hd-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORY_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hd-priority">How urgent is it?</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger id="hd-priority"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Not urgent</SelectItem>
                    <SelectItem value="medium">Normal</SelectItem>
                    <SelectItem value="high">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hd-body">Details</Label>
              <Textarea id="hd-body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} required minLength={2}
                placeholder="What happened, and what would you like us to do?" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
              <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={create.isPending}>
                {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                Send request
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function RequestThread({ id, onBack }: { id: number; onBack: () => void }) {
  const utils = trpc.useUtils();
  const ticket = trpc.member.helpdesk.get.useQuery({ id });
  const [reply, setReply] = useState("");
  const send = trpc.member.helpdesk.reply.useMutation({
    onSuccess: () => {
      setReply("");
      utils.member.helpdesk.get.invalidate({ id });
      utils.member.helpdesk.mine.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const t = ticket.data;
  const s = t ? STATUS_LABELS[t.status] ?? STATUS_LABELS.open : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-8">
      <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> All requests</Button>
      {!t ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>
      ) : (
        <>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[#1B355E]">{t.subject}</h1>
              {s && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.className}`}>{s.label}</span>}
            </div>
            <p className="mt-1 text-xs text-[#66788D]">
              {t.number} · {CATEGORY_LABELS[t.category]}{t.assigneeName ? ` · handled by ${t.assigneeName}` : ""}
            </p>
          </div>
          <ol className="space-y-3">
            {t.messages.map((m) => (
              <li key={m.id} className={`rounded-xl border p-4 ${m.fromStaff ? "border-[#BFE3D7] bg-[#F1FAF7]" : "border-[#E2E8F0] bg-white"}`}>
                <div className="flex items-center justify-between gap-2 text-xs text-[#66788D]">
                  <span className="font-semibold text-[#1B355E]">
                    {m.fromStaff ? `${m.authorName} · National Office` : "You"}
                  </span>
                  <span>{when(m.at)}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-[#23344E]">{m.body}</p>
              </li>
            ))}
          </ol>
          {t.status === "closed" ? (
            <p className="text-sm text-[#5D7086]">This request is closed. Start a new request if you still need help.</p>
          ) : (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                send.mutate({ id, body: reply });
              }}
            >
              <Label htmlFor="hd-reply">Your reply</Label>
              <Textarea id="hd-reply" rows={4} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={5000} required minLength={2} />
              <div className="flex justify-end">
                <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={send.isPending || reply.trim().length < 2}>
                  <Send className="mr-2 h-4 w-4" aria-hidden /> Send reply
                </Button>
              </div>
              {t.status === "resolved" && (
                <p className="text-xs text-[#66788D]">Replying will reopen this request.</p>
              )}
            </form>
          )}
        </>
      )}
    </div>
  );
}
