import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Send } from "lucide-react";

export type NoticeRecipient = { id: number; name: string | null; canEmail: boolean };

/** Write a notice to the given members. It shows in their portal, and by email if chosen. */
export default function SendNoticeDialog({ recipients, onClose, onSent }: { recipients: NoticeRecipient[] | null; onClose: () => void; onSent?: () => void }) {
  const utils = trpc.useUtils();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [email, setEmail] = useState(false);
  const open = recipients !== null;
  useEffect(() => {
    if (open) { setTitle(""); setBody(""); setEmail(false); }
  }, [open]);
  const send = trpc.admin.members.directory.sendNotice.useMutation({
    onSuccess: (r) => {
      toast.success(`Notice sent to ${r.recipients} member${r.recipients === 1 ? "" : "s"}.${r.emails ? ` ${r.emails} email${r.emails === 1 ? " is" : "s are"} on the way.` : ""}`);
      void utils.admin.members.directory.invalidate();
      onSent?.();
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  if (!recipients) return null;
  const count = recipients.length;
  const emailable = recipients.filter((r) => r.canEmail).length;
  const who = count === 1 ? recipients[0].name || "this member" : `${count} members`;

  return (
    <Dialog open onOpenChange={(o) => !o && !send.isPending && onClose()}>
      <DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-lg">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          send.mutate({ userIds: recipients.map((r) => r.id), title, body, email: email && emailable > 0 });
        }}>
          <DialogHeader>
            <DialogTitle className="text-[#1B355E]">Send a notice to {who}</DialogTitle>
            <DialogDescription>It appears under Notices in the member&apos;s portal straight away.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="notice-title">Title</Label>
            <Input id="notice-title" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={150} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="notice-body">Message</Label>
            <Textarea id="notice-body" rows={8} value={body} onChange={(e) => setBody(e.target.value)} required minLength={5} maxLength={5000} />
          </div>
          <div className="flex items-start gap-2.5 rounded-lg border border-[#D9E4E1] bg-[#F8FBFA] p-3">
            <Checkbox id="notice-email" checked={email && emailable > 0} disabled={!emailable} onCheckedChange={(v) => setEmail(v === true)} className="mt-0.5" />
            <Label htmlFor="notice-email" className="block text-sm font-normal leading-relaxed text-[#23344E]">
              <span className="font-semibold">Also send it by email</span>
              <span className="block text-xs text-[#5D7086]">
                {emailable === 0
                  ? count === 1 ? "This member hasn't been invited to the portal yet, so they can't be emailed." : "None of these members has been invited to the portal yet, so they can't be emailed."
                  : `${emailable === count ? (count === 1 ? "They" : "All of them") : `${emailable} of them`} can be emailed. Emails leave a few at a time and count towards the daily limit. A sent email can't be taken back.`}
              </span>
            </Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={send.isPending} onClick={onClose}>Cancel</Button>
            <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={send.isPending || title.trim().length < 3 || body.trim().length < 5}>
              <Send className="mr-1.5 h-4 w-4" aria-hidden /> {send.isPending ? "Sending…" : count === 1 ? "Send notice" : `Send to ${count} members`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
