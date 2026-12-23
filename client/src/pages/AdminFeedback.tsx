import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { AlertTriangle, Loader2, MessageSquare, Search, Send, Star, ThumbsUp, Lightbulb } from "lucide-react";
import { toast } from "sonner";
import { FEEDBACK_AREA_LABELS, FEEDBACK_STATUS_LABELS, FEEDBACK_TYPE_LABELS, Stars } from "./MemberFeedback";

// Officials with membership access review member feedback (admin.feedback).

const TYPE_STYLES: Record<string, string> = {
  complaint: "bg-red-100 text-red-800",
  suggestion: "bg-blue-100 text-blue-800",
  compliment: "bg-green-100 text-green-800",
};

export default function AdminFeedback() {
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("open");
  const [query, setQuery] = useState("");
  const utils = trpc.useUtils();
  const stats = trpc.admin.feedback.stats.useQuery();
  const list = trpc.admin.feedback.list.useQuery({
    type: type === "all" ? undefined : (type as never),
    status: status === "all" ? undefined : (status as never),
    query: query.trim() || undefined,
  });
  const refresh = () => {
    utils.admin.feedback.list.invalidate();
    utils.admin.feedback.stats.invalidate();
  };
  const setItemStatus = trpc.admin.feedback.setStatus.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });

  const s = stats.data;
  const tiles = [
    { label: "Waiting for review", value: s?.open ?? 0, icon: MessageSquare, color: "text-[#138A73]" },
    { label: "Complaints", value: s?.complaint ?? 0, icon: AlertTriangle, color: "text-red-600" },
    { label: "Suggestions", value: s?.suggestion ?? 0, icon: Lightbulb, color: "text-blue-600" },
    { label: "Compliments", value: s?.compliment ?? 0, icon: ThumbsUp, color: "text-green-600" },
  ];

  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Feedback</h1>
          <p className="text-sm text-[#5D7086]">
            Suggestions, compliments and complaints from members. Anonymous feedback carries no name, so it can't be answered.
          </p>
        </div>
        {s?.averageRating != null && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2">
            <Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden />
            <span className="text-lg font-bold text-[#1B355E]">{s.averageRating}</span>
            <span className="text-xs text-[#5D7086]">average from {s.ratings} rating(s)</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className={`rounded-lg bg-gray-50 p-2 ${t.color}`}><t.icon className="h-5 w-5" aria-hidden /></div>
              <div>
                <p className="text-2xl font-bold text-[#1B355E]">{t.value}</p>
                <p className="text-xs text-[#5D7086]">{t.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D7086]" aria-hidden />
          <Input className="pl-9" aria-label="Search feedback" placeholder="Search feedback…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger className="w-[160px]" aria-label="Filter by type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {Object.entries(FEEDBACK_TYPE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-[180px]" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="open">Waiting for review</SelectItem>
            {Object.entries(FEEDBACK_STATUS_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
            <SelectItem value="all">Everything</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {list.isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>
      ) : (list.data ?? []).length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-[#5D7086]">
            <MessageSquare className="mx-auto mb-3 h-12 w-12 opacity-30" aria-hidden />
            <p className="font-medium">No feedback here</p>
            <p className="mt-1 text-sm">Members send feedback from "Give feedback" in their portal.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {(list.data ?? []).map((f) => (
            <Card key={f.id}>
              <CardContent className="space-y-3 pt-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#1B355E]">{f.subject}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${TYPE_STYLES[f.type]}`}>{FEEDBACK_TYPE_LABELS[f.type]}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#5D7086]">
                      {f.submitter ? `${f.submitter.name}${f.submitter.membershipId ? ` (${f.submitter.membershipId})` : ""}` : "Anonymous"} ·{" "}
                      {FEEDBACK_AREA_LABELS[f.area]} · {new Date(f.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {f.rating != null && <Stars value={f.rating} />}
                    <Select value={f.status} onValueChange={(v) => setItemStatus.mutate({ id: f.id, status: v as never })}>
                      <SelectTrigger className="h-8 w-[150px]" aria-label={`Status of ${f.subject}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(FEEDBACK_STATUS_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <p className="whitespace-pre-wrap text-sm text-[#23344E]">{f.body}</p>
                {f.response ? (
                  <div className="rounded-lg border border-[#BFE3D7] bg-[#F1FAF7] p-3 text-sm">
                    <p className="text-xs font-semibold text-[#106E5B]">Response by {f.response.byName}</p>
                    <p className="mt-1 whitespace-pre-wrap text-[#23344E]">{f.response.body}</p>
                  </div>
                ) : f.submitter ? (
                  <RespondBox id={f.id} onDone={refresh} />
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function RespondBox({ id, onDone }: { id: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const respond = trpc.admin.feedback.respond.useMutation({
    onSuccess: () => {
      toast.success("Response sent. The member sees it on their feedback page.");
      setOpen(false);
      setBody("");
      onDone();
    },
    onError: (e) => toast.error(e.message),
  });
  if (!open) {
    return <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Respond to member</Button>;
  }
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); respond.mutate({ id, body }); }}>
      <Textarea rows={3} aria-label="Response" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} autoFocus />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
        <Button type="button" variant="outline" size="sm" disabled={respond.isPending || body.trim().length < 2}
          onClick={() => respond.mutate({ id, body, status: "actioned" })}>
          Send and mark acted on
        </Button>
        <Button type="submit" size="sm" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={respond.isPending || body.trim().length < 2}>
          <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Send response
        </Button>
      </div>
    </form>
  );
}
