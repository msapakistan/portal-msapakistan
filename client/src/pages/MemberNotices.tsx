import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Lock, Send } from "lucide-react";
import { toast } from "sonner";
import { ConfirmRequests } from "@/components/EditRequests";

// Notices from the National Office (member.officeNotices), and below them a
// member's own show-cause notices and their reply (member.notices).
// Bylaw 7.7.6.2: written notice and at least seven days to explain.

const OUTCOME: Record<string, string> = {
  no_action: "No action was taken.",
  warning: "A written warning was issued.",
  withhold_certificates: "Your MSA-Pakistan certificates are withheld (bylaw 6.22).",
  deny_opportunities: "You are not eligible for MSA-Pakistan opportunities for now (bylaw 6.22).",
  expulsion: "Your membership has been terminated (bylaw 6.23).",
  dismissed: "The complaint was dismissed.",
};
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });

export default function MemberNotices() {
  const utils = trpc.useUtils();
  const notices = trpc.member.notices.mine.useQuery();
  const office = trpc.member.officeNotices.mine.useQuery();
  const markRead = trpc.member.officeNotices.markRead.useMutation({ onSuccess: () => utils.member.officeNotices.mine.invalidate() });
  // Keep the "New" labels for this visit although opening the page marks them read.
  const [fresh, setFresh] = useState<number[]>([]);
  useEffect(() => {
    const unread = (office.data ?? []).filter((n) => !n.read && !fresh.includes(n.id)).map((n) => n.id);
    if (!unread.length) return;
    setFresh((f) => [...f, ...unread]);
    markRead.mutate({ ids: unread });
  }, [office.data]);
  const formal = notices.data ?? [];
  // A link from My achievements names the notice after the #.
  const loaded = Boolean(notices.data && office.data);
  useEffect(() => {
    if (loaded && /^#notice-\d+$/.test(window.location.hash)) document.querySelector(window.location.hash)?.scrollIntoView();
  }, [loaded]);
  const general = office.data ?? [];
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <PageHeader title="Notices" description="Messages to you from the National Office of MSA-Pakistan." />
      <ConfirmRequests />
      {notices.isLoading || office.isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-[#138A73]" />
      ) : notices.error || office.error ? (
        <Card><CardContent className="py-10 text-center text-sm text-red-700">{(notices.error ?? office.error)?.message}</CardContent></Card>
      ) : formal.length + general.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-[#5D7086]">You have no notices.</CardContent></Card>
      ) : (
        <>
          {formal.length > 0 && <h2 className="text-lg font-semibold text-[#1B355E]">Formal notices from the President</h2>}
          {formal.map((n) => <Notice key={`formal-${n.id}`} n={n} />)}
          {formal.length > 0 && general.length > 0 && <h2 className="text-lg font-semibold text-[#1B355E]">Other notices</h2>}
          {general.map((n) => (
            <Card key={n.id}>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-[#1B355E]">{n.title}</h3>
                  {fresh.includes(n.id) && <span className="rounded-full bg-[#138A73] px-2 py-0.5 text-xs font-semibold text-white">New</span>}
                </div>
                <p className="text-xs text-[#5D7086]">{day(n.sentAt)}</p>
                <p className="whitespace-pre-wrap break-words text-sm text-[#23344E]">{n.body}</p>
              </CardContent>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

function Notice({ n }: { n: inferRouterOutputs<AppRouter>["member"]["notices"]["mine"][number] }) {
  const utils = trpc.useUtils();
  const [text, setText] = useState("");
  const respond = trpc.member.notices.respond.useMutation({
    onSuccess: () => { toast.success("Your explanation was sent to the President."); utils.member.notices.mine.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const overdue = new Date(n.respondBy) < new Date();
  return (
    <Card id={`notice-${n.id}`} className="scroll-mt-24">
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[#1B355E]">Show-cause notice {n.number}</p>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-slate-700">{n.stage}</span>
        </div>
        <p className="text-xs text-[#5D7086]">Issued {day(n.issuedAt)} · reply by {day(n.respondBy)}</p>
        <p className="whitespace-pre-wrap rounded-lg bg-[#F8FBFA] p-4 text-sm text-[#23344E]">{n.notice}</p>
        {n.response ? (
          <div className="rounded-lg border border-[#BFE3D7] bg-[#F1FAF7] p-3 text-sm">
            <p className="text-xs font-semibold text-[#106E5B]">Your explanation, sent {day(n.response.at)}</p>
            <p className="mt-1 whitespace-pre-wrap text-[#23344E]">{n.response.text}</p>
          </div>
        ) : n.canRespond ? (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); respond.mutate({ id: n.id, text }); }}>
            <label htmlFor={`reply-${n.id}`} className="text-sm font-medium text-[#1B355E]">Your explanation</label>
            <Textarea id={`reply-${n.id}`} rows={6} value={text} onChange={(e) => setText(e.target.value)} maxLength={10000} required minLength={10} />
            <p className="text-xs text-[#5D7086]">
              {overdue ? "The deadline has passed, but you can still send your explanation until the panel decides." : "A 3-member Judging Panel will hear both sides before any decision."} You can send it once.
            </p>
            <div className="flex justify-end">
              <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={respond.isPending || text.trim().length < 10}>
                <Send className="mr-2 h-4 w-4" aria-hidden /> Send explanation
              </Button>
            </div>
          </form>
        ) : null}
        {n.outcome && <p className="text-sm font-semibold text-[#1B355E]">Outcome: {OUTCOME[n.outcome]}</p>}
        <p className="flex items-center gap-1.5 text-xs text-[#5D7086]"><Lock className="h-3.5 w-3.5" aria-hidden /> Only you, the President, the Supervising Council and the Judging Panel can see this.</p>
      </CardContent>
    </Card>
  );
}
