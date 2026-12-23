import { useState } from "react";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { CheckCircle, Clock, Loader2, Plane, Plus, Wallet, XCircle } from "lucide-react";
import { toast } from "sonner";

// Travel for association work (admin.travel). Any official requests;
// a finance official approves, never their own request.

const STATUS: Record<string, { label: string; className: string }> = {
  submitted: { label: "Waiting for approval", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", className: "bg-green-100 text-green-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
  completed: { label: "Completed", className: "bg-blue-100 text-blue-800" },
  cancelled: { label: "Cancelled", className: "bg-gray-100 text-gray-600" },
};
const MODE: Record<string, string> = { road: "Road", rail: "Rail", air: "Air" };
const pkr = (n: number | null | undefined) => (n == null ? "—" : `PKR ${n.toLocaleString("en-PK")}`);
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

type Req = inferRouterOutputs<AppRouter>["admin"]["travel"]["mine"][number];

export default function AdminTravel() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const canDecide = trpc.admin.travel.canDecide.useQuery();
  const finance = Boolean(canDecide.data);
  const [tab, setTab] = useState<"mine" | "all">("mine");
  const [status, setStatus] = useState("all");
  const [showNew, setShowNew] = useState(false);
  const [deciding, setDeciding] = useState<Req | null>(null);
  const [completing, setCompleting] = useState<Req | null>(null);
  const mine = trpc.admin.travel.mine.useQuery();
  const all = trpc.admin.travel.list.useQuery({ status: status === "all" ? undefined : (status as never) }, { enabled: finance });
  const stats = trpc.admin.travel.stats.useQuery(undefined, { enabled: finance });
  const refresh = () => {
    utils.admin.travel.mine.invalidate();
    utils.admin.travel.list.invalidate();
    utils.admin.travel.stats.invalidate();
  };
  const cancel = trpc.admin.travel.cancel.useMutation({ onSuccess: () => { toast.success("Request cancelled."); refresh(); }, onError: (e) => toast.error(e.message) });

  const rows = tab === "all" && finance ? all.data ?? [] : mine.data ?? [];
  const loading = tab === "all" && finance ? all.isLoading : mine.isLoading;
  const s = stats.data;

  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Travel</h1>
          <p className="text-sm text-[#5D7086]">
            Request travel for association work. A finance official approves it, never their own, and the actual cost is recorded afterwards.
          </p>
        </div>
        <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => setShowNew(true)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden /> Request travel
        </Button>
      </div>

      {finance && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { label: "Waiting for approval", value: s?.submitted ?? 0, icon: Clock, color: "text-amber-600" },
            { label: "Approved", value: s?.approved ?? 0, icon: CheckCircle, color: "text-green-600" },
            { label: "Approved budget", value: pkr(s?.approvedAmount ?? 0), icon: Wallet, color: "text-[#138A73]" },
            { label: "Actually spent", value: pkr(s?.spent ?? 0), icon: Plane, color: "text-blue-600" },
          ].map((t) => (
            <Card key={t.label}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className={`rounded-lg bg-gray-50 p-2 ${t.color}`}><t.icon className="h-5 w-5" aria-hidden /></div>
                <div>
                  <p className="text-xl font-bold text-[#1B355E]">{t.value}</p>
                  <p className="text-xs text-[#5D7086]">{t.label}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {finance && (
          <div className="flex rounded-lg border border-[#D9E4E1] p-0.5" role="tablist">
            {(["mine", "all"] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-[#1B355E] text-white" : "text-[#5D7086]"}`}>
                {k === "mine" ? "My requests" : "All requests"}
              </button>
            ))}
          </div>
        )}
        {tab === "all" && finance && (
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-[200px]" aria-label="Filter by status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every status</SelectItem>
              {Object.entries(STATUS).map(([v, l]) => <SelectItem key={v} value={v}>{l.label}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-[#5D7086]">
            <Plane className="mx-auto mb-3 h-12 w-12 opacity-30" aria-hidden />
            <p className="font-medium">No travel requests</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((t) => {
            const st = STATUS[t.status];
            const own = t.requester.userId === user?.id;
            return (
              <Card key={t.id}>
                <CardContent className="space-y-2 pt-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1B355E]">{t.fromCity} → {t.toCity}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.className}`}>{st.label}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#5D7086]">
                        {t.number} · {t.requester.name} · {day(t.departDate)} to {day(t.returnDate)} · {MODE[t.mode]}
                      </p>
                    </div>
                    <div className="text-right text-sm">
                      <p className="font-bold text-[#1B355E]">{pkr(t.decision?.approvedAmount ?? t.estimatedCost)}</p>
                      <p className="text-xs text-[#5D7086]">{t.decision?.approvedAmount != null ? "approved" : "estimated"}{t.actualCost != null ? ` · spent ${pkr(t.actualCost)}` : ""}</p>
                    </div>
                  </div>
                  <p className="text-sm text-[#23344E]">{t.purpose}</p>
                  {t.decision && (
                    <p className="text-xs text-[#5D7086]">
                      {t.status === "rejected" ? "Rejected" : "Approved"} by {t.decision.byName} on {day(t.decision.at)}{t.decision.note ? `: ${t.decision.note}` : ""}
                    </p>
                  )}
                  <div className="flex flex-wrap justify-end gap-2">
                    {finance && !own && t.status === "submitted" && (
                      <Button size="sm" className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => setDeciding(t)}>Review</Button>
                    )}
                    {t.status === "approved" && (own || t.decision?.byUserId === user?.id) && (
                      <Button size="sm" variant="outline" onClick={() => setCompleting(t)}>Record actual cost</Button>
                    )}
                    {own && (t.status === "submitted" || t.status === "approved") && (
                      <Button size="sm" variant="ghost" onClick={() => cancel.mutate({ id: t.id })}>Cancel request</Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {showNew && <NewTravel onClose={() => setShowNew(false)} onSaved={refresh} />}
      {deciding && <DecideTravel req={deciding} onClose={() => setDeciding(null)} onSaved={refresh} />}
      {completing && <CompleteTravel req={completing} onClose={() => setCompleting(null)} onSaved={refresh} />}
    </div>
  );
}

function NewTravel({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ purpose: "", fromCity: "", toCity: "", departDate: "", returnDate: "", mode: "road", estimatedCost: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const create = trpc.admin.travel.request.useMutation({
    onSuccess: (t) => { toast.success(`Request ${t.number} sent for approval.`); onSaved(); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request travel</DialogTitle>
          <DialogDescription>A finance official will approve or reject it.</DialogDescription>
        </DialogHeader>
        <form id="travel-form" className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ ...f, mode: f.mode as never, estimatedCost: Number(f.estimatedCost) || 0 });
        }}>
          <div className="space-y-1.5"><Label htmlFor="tr-purpose">Purpose</Label><Textarea id="tr-purpose" rows={2} value={f.purpose} onChange={set("purpose")} required minLength={5} placeholder="For example: NGA 2026 delegation, Islamabad" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="tr-from">From</Label><Input id="tr-from" value={f.fromCity} onChange={set("fromCity")} required minLength={2} /></div>
            <div className="space-y-1.5"><Label htmlFor="tr-to">To</Label><Input id="tr-to" value={f.toCity} onChange={set("toCity")} required minLength={2} /></div>
            <div className="space-y-1.5"><Label htmlFor="tr-dep">Departure</Label><Input id="tr-dep" type="date" value={f.departDate} onChange={set("departDate")} required /></div>
            <div className="space-y-1.5"><Label htmlFor="tr-ret">Return</Label><Input id="tr-ret" type="date" value={f.returnDate} onChange={set("returnDate")} required /></div>
            <div className="space-y-1.5">
              <Label htmlFor="tr-mode">Travel by</Label>
              <Select value={f.mode} onValueChange={(v) => setF({ ...f, mode: v })}>
                <SelectTrigger id="tr-mode"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(MODE).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="tr-cost">Estimated cost (PKR)</Label><Input id="tr-cost" type="number" min={0} value={f.estimatedCost} onChange={set("estimatedCost")} required /></div>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="travel-form" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={create.isPending}>Send for approval</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DecideTravel({ req, onClose, onSaved }: { req: Req; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState(String(req.estimatedCost));
  const [note, setNote] = useState("");
  const decide = trpc.admin.travel.decide.useMutation({
    onSuccess: (t) => { toast.success(t.status === "approved" ? "Approved." : "Rejected."); onSaved(); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Review {req.number}</DialogTitle>
          <DialogDescription>{req.requester.name}: {req.fromCity} → {req.toCity}, {day(req.departDate)} to {day(req.returnDate)}. Estimated {pkr(req.estimatedCost)}.</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-[#23344E]">{req.purpose}</p>
        <div className="space-y-1.5"><Label htmlFor="tr-amount">Approved amount (PKR)</Label><Input id="tr-amount" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="tr-note">Note (required to reject)</Label><Textarea id="tr-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></div>
        <DialogFooter>
          <Button variant="outline" className="text-red-700" disabled={decide.isPending} onClick={() => decide.mutate({ id: req.id, approve: false, note })}>
            <XCircle className="mr-1.5 h-4 w-4" aria-hidden /> Reject
          </Button>
          <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={decide.isPending}
            onClick={() => decide.mutate({ id: req.id, approve: true, note, approvedAmount: Number(amount) || 0 })}>
            <CheckCircle className="mr-1.5 h-4 w-4" aria-hidden /> Approve
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CompleteTravel({ req, onClose, onSaved }: { req: Req; onClose: () => void; onSaved: () => void }) {
  const [cost, setCost] = useState(String(req.decision?.approvedAmount ?? req.estimatedCost));
  const [note, setNote] = useState("");
  const complete = trpc.admin.travel.complete.useMutation({
    onSuccess: () => { toast.success("Trip completed and cost recorded."); onSaved(); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record the actual cost</DialogTitle>
          <DialogDescription>{req.number}, approved {pkr(req.decision?.approvedAmount)}.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5"><Label htmlFor="tr-actual">Actual cost (PKR)</Label><Input id="tr-actual" type="number" min={0} value={cost} onChange={(e) => setCost(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="tr-cnote">Notes (receipts, differences)</Label><Textarea id="tr-cnote" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={complete.isPending}
            onClick={() => complete.mutate({ id: req.id, actualCost: Number(cost) || 0, note })}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
