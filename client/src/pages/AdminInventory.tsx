import { useState } from "react";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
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
import { AlertTriangle, ArrowRightLeft, Boxes, Clock, Loader2, Package, Pencil, Plus, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";

// The association's physical items, stock and loans (admin.inventory).

const CATEGORY_LABELS: Record<string, string> = {
  banner: "Banners and standees",
  medical_kit: "Medical kits",
  electronics: "Electronics",
  stationery: "Stationery",
  merchandise: "Merchandise",
  furniture: "Furniture",
  other: "Other",
};
const CONDITION_LABELS: Record<string, { label: string; className: string }> = {
  good: { label: "Good", className: "bg-green-100 text-green-800" },
  needs_repair: { label: "Needs repair", className: "bg-amber-100 text-amber-800" },
  damaged: { label: "Damaged", className: "bg-red-100 text-red-800" },
  lost: { label: "Lost", className: "bg-gray-200 text-gray-700" },
};

type Item = inferRouterOutputs<AppRouter>["admin"]["inventory"]["list"][number];
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");

export default function AdminInventory() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [lending, setLending] = useState<Item | null>(null);
  const utils = trpc.useUtils();
  const stats = trpc.admin.inventory.stats.useQuery();
  const list = trpc.admin.inventory.list.useQuery({
    category: category === "all" ? undefined : (category as never),
    query: query.trim() || undefined,
  });
  const refresh = () => {
    utils.admin.inventory.list.invalidate();
    utils.admin.inventory.stats.invalidate();
  };
  const giveBack = trpc.admin.inventory.returnLoan.useMutation({
    onSuccess: () => { toast.success("Marked as returned."); refresh(); },
    onError: (e) => toast.error(e.message),
  });

  const s = stats.data;
  const tiles = [
    { label: "Items", value: s?.items ?? 0, icon: Package, color: "text-[#138A73]" },
    { label: "Units in stock", value: s?.units ?? 0, icon: Boxes, color: "text-blue-600" },
    { label: "On loan", value: s?.onLoan ?? 0, icon: ArrowRightLeft, color: "text-purple-600" },
    { label: "Overdue returns", value: s?.overdueLoans ?? 0, icon: Clock, color: "text-red-600" },
  ];

  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Inventory</h1>
          <p className="text-sm text-[#5D7086]">The association's banners, kits and equipment: how many, where they are, and who has them.</p>
        </div>
        <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => setEditing("new")}>
          <Plus className="mr-2 h-4 w-4" aria-hidden /> Add item
        </Button>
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
      {(s?.needsAttention ?? 0) > 0 && (
        <p className="flex items-center gap-2 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4" aria-hidden /> {s?.needsAttention} item(s) need repair or are damaged or lost.
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D7086]" aria-hidden />
          <Input className="pl-9" aria-label="Search items" placeholder="Search by name, location or custodian…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-[200px]" aria-label="Filter by category"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {Object.entries(CATEGORY_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {list.isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>
      ) : list.error ? (
        <Card><CardContent className="py-10 text-center text-sm text-red-600">{list.error.message}</CardContent></Card>
      ) : (list.data ?? []).length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-[#5D7086]">
            <Package className="mx-auto mb-3 h-12 w-12 opacity-30" aria-hidden />
            <p className="font-medium">No items yet</p>
            <p className="mt-1 text-sm">Add the association's banners, kits and equipment to track them.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {(list.data ?? []).map((item) => {
            const c = CONDITION_LABELS[item.condition];
            const openLoans = item.loans.filter((l) => !l.returnedAt);
            return (
              <Card key={item.id}>
                <CardContent className="space-y-3 pt-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1B355E]">{item.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.className}`}>{c.label}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#5D7086]">
                        {CATEGORY_LABELS[item.category]}{item.location ? ` · ${item.location}` : ""}{item.custodian ? ` · custodian ${item.custodian}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right text-sm">
                        <p className="font-bold text-[#1B355E]">{item.available} of {item.quantity}</p>
                        <p className="text-xs text-[#5D7086]">available</p>
                      </div>
                      <Button variant="outline" size="sm" disabled={item.available < 1} onClick={() => setLending(item)}>
                        <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Lend
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setEditing(item)} aria-label={`Edit ${item.name}`}>
                        <Pencil className="h-4 w-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                  {openLoans.length > 0 && (
                    <ul className="space-y-1.5 rounded-lg bg-[#F8FBFA] p-3 text-sm">
                      {openLoans.map((l) => {
                        const overdue = l.dueAt && new Date(l.dueAt) < new Date();
                        return (
                          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[#23344E]">
                              <strong>{l.quantity}</strong> with {l.toName}{l.purpose ? ` for ${l.purpose}` : ""} · since {day(l.outAt)}
                              {l.dueAt && <span className={overdue ? "font-semibold text-red-600" : "text-[#5D7086]"}> · due {day(l.dueAt)}</span>}
                            </span>
                            <Button variant="ghost" size="sm" onClick={() => giveBack.mutate({ id: item.id, loanId: l.id })}>
                              <Undo2 className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Returned
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {item.notes && <p className="text-xs text-[#5D7086]">{item.notes}</p>}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {editing && <ItemDialog item={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      {lending && <LendDialog item={lending} onClose={() => setLending(null)} onSaved={refresh} />}
    </div>
  );
}

function ItemDialog({ item, onClose, onSaved }: { item: Item | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [category, setCategory] = useState<string>(item?.category ?? "banner");
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const [location, setLocation] = useState(item?.location ?? "");
  const [custodian, setCustodian] = useState(item?.custodian ?? "");
  const [condition, setCondition] = useState<string>(item?.condition ?? "good");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const save = trpc.admin.inventory.save.useMutation({
    onSuccess: () => { toast.success(item ? "Item updated." : "Item added."); onSaved(); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? "Edit item" : "Add item"}</DialogTitle>
          <DialogDescription>Record what the association owns and where it is kept.</DialogDescription>
        </DialogHeader>
        <form
          id="item-form"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({ id: item?.id, name, category: category as never, quantity: Number(quantity) || 0, location, custodian, condition: condition as never, notes });
          }}
        >
          <div className="space-y-1.5"><Label htmlFor="inv-name">Name</Label><Input id="inv-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="inv-cat">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger id="inv-cat"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(CATEGORY_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="inv-qty">Quantity</Label><Input id="inv-qty" type="number" min={0} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="inv-loc">Kept at</Label><Input id="inv-loc" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="National Office, Lahore" /></div>
            <div className="space-y-1.5"><Label htmlFor="inv-cus">Custodian</Label><Input id="inv-cus" value={custodian} onChange={(e) => setCustodian(e.target.value)} placeholder="Who is responsible" /></div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inv-cond">Condition</Label>
            <Select value={condition} onValueChange={setCondition}>
              <SelectTrigger id="inv-cond"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(CONDITION_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="inv-notes">Notes</Label><Textarea id="inv-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} /></div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="item-form" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={save.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LendDialog({ item, onClose, onSaved }: { item: Item; onClose: () => void; onSaved: () => void }) {
  const [quantity, setQuantity] = useState("1");
  const [toName, setToName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [dueAt, setDueAt] = useState("");
  const lend = trpc.admin.inventory.lend.useMutation({
    onSuccess: () => { toast.success("Loan recorded."); onSaved(); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Lend {item.name}</DialogTitle>
          <DialogDescription>{item.available} available. The loan stays on record until it's marked returned.</DialogDescription>
        </DialogHeader>
        <form
          id="lend-form"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            lend.mutate({ id: item.id, quantity: Number(quantity) || 0, toName, purpose, dueAt: dueAt || null });
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="lend-qty">How many</Label><Input id="lend-qty" type="number" min={1} max={item.available} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="lend-due">Due back</Label><Input id="lend-due" type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="lend-to">Lent to</Label><Input id="lend-to" value={toName} onChange={(e) => setToName(e.target.value)} placeholder="Person or local council" required minLength={2} /></div>
          <div className="space-y-1.5"><Label htmlFor="lend-purpose">For</Label><Input id="lend-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Event or activity" /></div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="lend-form" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={lend.isPending}>Record loan</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
