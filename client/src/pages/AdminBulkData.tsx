import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule } from "@/_core/access";
import { AccessDenied } from "@/components/AccessDenied";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { AlertTriangle, Download, Lock, RefreshCw, Save, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";

// ============================================================================
// Bulk Data Manager: edit many member records at once, then save in one go.
// Data comes from the member store (admin.members.bulkList) and saves through
// admin.members.bulkUpdate, which audits every changed member. Status changes
// are left to Lifecycle, so suspensions and terminations follow the bylaws.
// ============================================================================

type Row = {
  id: number;
  membershipId: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  institution: string | null;
  localCouncil: string | null;
  discipline: string | null;
  yearOfStudy: string | null;
  graduationYear: number | null;
  membershipStatus: string | null;
  joinDate: string | Date | null;
};

type EditableKey = "name" | "phone" | "institution" | "localCouncil" | "discipline" | "yearOfStudy" | "graduationYear";

type Column =
  | { key: EditableKey; label: string; width: number; editable: true; kind: "text" | "number" | "select"; options?: string[] }
  | { key: keyof Row; label: string; width: number; editable: false };

const COLUMNS: Column[] = [
  { key: "membershipId", label: "Membership ID", width: 140, editable: false },
  { key: "name", label: "Full name", width: 170, editable: true, kind: "text" },
  { key: "email", label: "Email", width: 190, editable: false },
  { key: "phone", label: "Phone", width: 130, editable: true, kind: "text" },
  { key: "institution", label: "Institution", width: 200, editable: true, kind: "text" },
  { key: "localCouncil", label: "Local council", width: 160, editable: true, kind: "text" },
  { key: "discipline", label: "Discipline", width: 120, editable: true, kind: "select", options: ["MBBS", "BDS", "Pharm-D", "DPT", "BSc Nursing", "Allied Health"] },
  { key: "yearOfStudy", label: "Year", width: 110, editable: true, kind: "select", options: ["1st Year", "2nd Year", "3rd Year", "4th Year", "Final Year", "House Job", "Graduate"] },
  { key: "graduationYear", label: "Graduation", width: 100, editable: true, kind: "number" },
  { key: "membershipStatus", label: "Status", width: 100, editable: false },
  { key: "joinDate", label: "Joined", width: 110, editable: false },
];

const PAGE_SIZE = 100;

function display(value: unknown, key: keyof Row): string {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "joinDate") {
    const d = new Date(value as string);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }
  return String(value);
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function AdminBulkData() {
  const { user, loading } = useAuth();
  const allowed = Boolean(user && canAccessModule(user, "members"));
  const utils = trpc.useUtils();
  const list = trpc.admin.members.bulkList.useQuery(undefined, { enabled: allowed });

  // Pending edits: member id -> changed fields.
  const [edits, setEdits] = useState<Record<number, Partial<Record<EditableKey, string | number | null>>>>({});
  const [history, setHistory] = useState<Array<typeof edits>>([]);
  const [editing, setEditing] = useState<{ id: number; key: EditableKey } | null>(null);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [council, setCouncil] = useState("all");
  const [page, setPage] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const save = trpc.admin.members.bulkUpdate.useMutation({
    onSuccess: (r) => {
      toast.success(`Saved ${r.updated} member record(s).${r.skipped ? ` ${r.skipped} skipped.` : ""}`);
      setEdits({});
      setHistory([]);
      setConfirmOpen(false);
      utils.admin.members.bulkList.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const rows: Row[] = (list.data as Row[] | undefined) ?? [];
  const councils = useMemo(
    () => Array.from(new Set(rows.map((r) => r.localCouncil).filter(Boolean) as string[])).sort(),
    [rows]
  );
  const valueOf = (row: Row, key: keyof Row) =>
    key in (edits[row.id] ?? {}) ? (edits[row.id] as Record<string, unknown>)[key] : row[key];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (council !== "all" && r.localCouncil !== council) return false;
      if (!q) return true;
      return [r.membershipId, r.name, r.email, r.institution, r.localCouncil, r.phone]
        .some((v) => String(v ?? "").toLowerCase().includes(q));
    });
  }, [rows, query, council]);
  useEffect(() => setPage(0), [query, council]);
  const pageRows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const changedCount = Object.keys(edits).length;

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!changedCount) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [changedCount]);

  if (loading) return null;
  if (!allowed) return <AccessDenied />;

  const startEdit = (row: Row, key: EditableKey) => {
    setEditing({ id: row.id, key });
    const v = valueOf(row, key);
    setDraft(v === null || v === undefined ? "" : String(v));
  };

  const commit = (row: Row, key: EditableKey, raw: string) => {
    setEditing(null);
    let value: string | number | null = raw.trim() === "" ? null : raw.trim();
    if (key === "graduationYear" && value !== null) {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1990 || n > 2100) {
        toast.error("Graduation year must be a year such as 2028.");
        return;
      }
      value = n;
    }
    if (key === "name" && value === null) {
      toast.error("A member's name can't be blank.");
      return;
    }
    const original = row[key] ?? null;
    if (value === (valueOf(row, key) ?? null)) return;
    setHistory((h) => [...h, edits]);
    setEdits((prev) => {
      const next = { ...prev, [row.id]: { ...(prev[row.id] ?? {}) } };
      if (value === original) delete next[row.id][key];
      else next[row.id][key] = value;
      if (Object.keys(next[row.id]).length === 0) delete next[row.id];
      return next;
    });
  };

  const undo = () => {
    if (!history.length) return;
    setEdits(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
  };

  const exportCsv = () => {
    const header = COLUMNS.map((c) => c.label).join(",");
    const body = filtered
      .map((r) => COLUMNS.map((c) => csvCell(c.key === "joinDate" ? display(r.joinDate, "joinDate") : valueOf(r, c.key))).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([`${header}\n${body}`], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `members_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Bulk Data Manager</h1>
          <p className="text-sm text-[#5D7086]">
            Edit many member records at once, then save them together. Every saved change is recorded in the audit log.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {changedCount > 0 && (
            <Badge className="bg-amber-100 text-amber-800">
              <AlertTriangle className="mr-1 h-3 w-3" aria-hidden /> {changedCount} member(s) changed, not saved
            </Badge>
          )}
          <Button variant="outline" size="sm" onClick={undo} disabled={!history.length}>
            <Undo2 className="mr-1 h-3.5 w-3.5" aria-hidden /> Undo
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
            <Download className="mr-1 h-3.5 w-3.5" aria-hidden /> Export CSV
          </Button>
          <Button size="sm" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={!changedCount} onClick={() => setConfirmOpen(true)}>
            <Save className="mr-1 h-3.5 w-3.5" aria-hidden /> Save changes
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 pt-6 text-sm text-[#5D7086]">
          <div className="relative">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-[#8A9BAE]" aria-hidden />
            <Input aria-label="Search members" placeholder="Search name, ID, email, institution…" value={query}
              onChange={(e) => setQuery(e.target.value)} className="h-9 w-72 pl-8" />
          </div>
          <Select value={council} onValueChange={setCouncil}>
            <SelectTrigger className="h-9 w-56" aria-label="Filter by local council"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All local councils</SelectItem>
              {councils.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" onClick={() => list.refetch()} disabled={list.isFetching} aria-label="Reload members">
            <RefreshCw className={`h-4 w-4 ${list.isFetching ? "animate-spin" : ""}`} aria-hidden />
          </Button>
          <span className="ml-auto">
            {filtered.length} of {rows.length} members. Click a cell to edit it.{" "}
            <Lock className="inline h-3 w-3" aria-hidden /> columns are read-only: change status under{" "}
            <Link href="/admin/lifecycle" className="text-[#106E5B] underline">Lifecycle</Link>.
          </span>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-[#F6F9F8]">
                {COLUMNS.map((c) => (
                  <TableHead key={c.key} className="whitespace-nowrap bg-[#F6F9F8] text-xs font-semibold text-[#1B355E]" style={{ minWidth: c.width }}>
                    {c.label} {!c.editable && <Lock className="ml-0.5 inline h-3 w-3 text-[#8A9BAE]" aria-label="read-only" />}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isLoading && (
                <TableRow><TableCell colSpan={COLUMNS.length} className="py-10 text-center text-[#5D7086]">Loading members…</TableCell></TableRow>
              )}
              {list.error && (
                <TableRow><TableCell colSpan={COLUMNS.length} className="py-10 text-center text-red-600">{list.error.message}</TableCell></TableRow>
              )}
              {!list.isLoading && !list.error && pageRows.length === 0 && (
                <TableRow><TableCell colSpan={COLUMNS.length} className="py-10 text-center text-[#5D7086]">
                  {rows.length ? "No members match your search." : "No member records yet."}
                </TableCell></TableRow>
              )}
              {pageRows.map((row) => (
                <TableRow key={row.id} className={edits[row.id] ? "bg-amber-50/60" : undefined}>
                  {COLUMNS.map((c) => {
                    const changed = c.editable && edits[row.id] && c.key in edits[row.id];
                    const isEditing = c.editable && editing?.id === row.id && editing.key === c.key;
                    if (!c.editable) {
                      return <TableCell key={c.key} className="text-sm text-[#5D7086]">{display(row[c.key], c.key)}</TableCell>;
                    }
                    if (isEditing) {
                      return (
                        <TableCell key={c.key} className="p-1">
                          {c.kind === "select" ? (
                            <Select defaultOpen value={draft || undefined} onValueChange={(v) => commit(row, c.key, v)}
                              onOpenChange={(open) => { if (!open) setEditing(null); }}>
                              <SelectTrigger className="h-8 text-sm" aria-label={c.label}><SelectValue placeholder="Choose" /></SelectTrigger>
                              <SelectContent>
                                {Array.from(new Set([...(c.options ?? []), ...(draft ? [draft] : [])])).map((o) => (
                                  <SelectItem key={o} value={o}>{o}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input autoFocus aria-label={c.label} className="h-8 text-sm" value={draft}
                              inputMode={c.kind === "number" ? "numeric" : undefined}
                              onChange={(e) => setDraft(e.target.value)}
                              onBlur={() => commit(row, c.key, draft)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commit(row, c.key, draft);
                                if (e.key === "Escape") setEditing(null);
                              }} />
                          )}
                        </TableCell>
                      );
                    }
                    return (
                      <TableCell key={c.key} className={`text-sm ${changed ? "font-semibold text-amber-800" : "text-[#1B355E]"}`}>
                        <button type="button" className="w-full rounded px-1 py-0.5 text-left hover:bg-[#E7F4F0]"
                          onClick={() => startEdit(row, c.key)} aria-label={`Edit ${c.label} for ${row.name ?? row.membershipId}`}>
                          {display(valueOf(row, c.key), c.key)}
                        </button>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-[#E7F4F0] p-3 text-sm text-[#5D7086]">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span>Page {page + 1} of {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        )}
      </Card>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save changes to {changedCount} member(s)?</DialogTitle>
            <DialogDescription>
              Each change is recorded in the audit log. Members whose card details change will need a card re-issue.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-60 space-y-1 overflow-y-auto text-sm text-[#1B355E]">
            {Object.entries(edits).map(([id, fields]) => {
              const row = rows.find((r) => r.id === Number(id));
              return (
                <li key={id}>
                  <span className="font-semibold">{row?.name ?? row?.membershipId}</span>:{" "}
                  {Object.entries(fields).map(([k, v]) => `${COLUMNS.find((c) => c.key === k)?.label ?? k} → ${v ?? "(blank)"}`).join(", ")}
                </li>
              );
            })}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>Keep editing</Button>
            <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={save.isPending}
              onClick={() => save.mutate({ changes: Object.entries(edits).map(([id, fields]) => ({ id: Number(id), fields })) })}>
              {save.isPending ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
