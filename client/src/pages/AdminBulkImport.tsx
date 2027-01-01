import { hasFullAccess } from "@shared/officialPositions";
import { useState } from "react";
import { Link } from "wouter";
import { Download } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import { SpreadsheetInput } from "@/components/SpreadsheetInput";
import { showDate } from "@/components/MemberProfileSheet";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { downloadCsv } from "@/lib/readSpreadsheet";

type Overview = inferRouterOutputs<AppRouter>["admin"]["bulkImport"]["overview"];
type KindId = Overview["kinds"][number]["id"];
const MAX_LISTED = 100;

/** Super admin: bring existing records into a module from Excel, Google Sheets or CSV. */
export default function AdminBulkImport() {
  const { user, loading } = useAuth();
  const isSuperAdmin = hasFullAccess(user);
  const utils = trpc.useUtils();
  const overview = trpc.admin.bulkImport.overview.useQuery(undefined, { enabled: isSuperAdmin });
  const settings = trpc.memberInvites.updateSettings.useMutation({
    onSuccess: () => { void utils.admin.bulkImport.invalidate(); void utils.memberInvites.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const [kindId, setKindId] = useState<KindId | null>(null);

  if (loading) return null;
  if (!isSuperAdmin) return <AccessDenied />;
  if (overview.error) return <p role="alert" className="py-6 text-sm text-red-700">{overview.error.message}</p>;
  const data = overview.data;
  const kind = data?.kinds.find((k) => k.id === kindId) ?? null;

  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Bulk Import</h1>
          <p className="text-sm text-[#5D7086]">Add many records at once from Excel, Google Sheets or CSV. You see every row before anything is saved.</p>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="bulk-enabled" checked={data?.enabled ?? false} disabled={!data || settings.isPending} onCheckedChange={(on) => settings.mutate({ importEnabled: on })} />
          <Label htmlFor="bulk-enabled">Bulk import is {data?.enabled ? "on" : "off"}</Label>
        </div>
      </div>

      {data && !data.enabled && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9E4E1] bg-[#F6F9F8] p-4 text-sm text-[#1B355E]">
          <p>Bulk import stays off until you need it, so no list is added by mistake. It stays on until you turn it off.</p>
          <Button disabled={settings.isPending} onClick={() => settings.mutate({ importEnabled: true })}>Turn on bulk import</Button>
        </div>
      )}

      {data?.enabled && (
        <div>
          <h2 className="mb-2 text-sm font-semibold text-[#1B355E]">What are you importing?</h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild><Link href="/admin/member-invites">Members</Link></Button>
            {data.kinds.map((k) => (
              <Button key={k.id} variant="outline" aria-pressed={k.id === kindId} className={k.id === kindId ? "border-[#138A73] bg-[#E7F4F0] hover:bg-[#E7F4F0]" : ""} onClick={() => setKindId(k.id)}>{k.label}</Button>
            ))}
          </div>
        </div>
      )}

      {data?.enabled && kind && <Importer key={kind.id} kind={kind} />}

      {data && data.history.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-[#1B355E]">Past imports</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-1.5 text-sm text-[#1B355E]">
              {data.history.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-x-4">
                  <span>{data.kinds.find((k) => k.id === h.type)?.label ?? h.type}: {h.successRows} saved{h.errorRows ? `, ${h.errorRows} with a problem` : ""}</span>
                  <span className="text-[#5D7086]">{h.fileName ? `${h.fileName}, ` : ""}{showDate(h.createdAt)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Importer({ kind }: { kind: Overview["kinds"][number] }) {
  const utils = trpc.useUtils();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const onError = (e: { message: string }) => toast.error(e.message);
  const preview = trpc.admin.bulkImport.preview.useMutation({ onError });
  const run = trpc.admin.bulkImport.run.useMutation({
    onSuccess: (r) => {
      toast.success(`${r.saved} saved.`);
      setText("");
      preview.reset();
      void utils.invalidate();
    },
    onError,
  });
  const plan = preview.data;
  const count = (o: string) => plan?.rows.filter((r) => r.outcome === o).length ?? 0;
  const ready = count("create") + count("update");
  const noted = plan?.rows.filter((r) => r.outcome === "problem" || (r.outcome !== "exists" && r.notes.length)) ?? [];
  const ignored = plan?.columns.filter((c) => !c.field && c.heading).map((c) => c.heading) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[#1B355E]">{kind.label}</CardTitle>
        <CardDescription>{kind.hint}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <details className="text-sm text-[#1B355E]">
          <summary className="cursor-pointer font-semibold">Columns this list can have</summary>
          <ul className="mt-2 space-y-1">
            {kind.columns.map((c) => (
              <li key={c.label}><strong>{c.label}</strong>{c.required ? " (required)" : ""}{c.choices ? `: ${c.choices.join(", ")}` : ""}</li>
            ))}
          </ul>
        </details>
        <SpreadsheetInput label={`${kind.label} list`} text={text} checking={preview.isPending}
          onText={(t, name) => { setText(t); setFileName(name); preview.reset(); }}
          onCheck={(t) => preview.mutate({ kind: kind.id, text: t })}>
          <Button type="button" variant="ghost" onClick={() => downloadCsv(`${kind.id}-example.csv`, [kind.columns.map((c) => c.label), kind.columns.map((c) => c.example)])}>
            <Download className="mr-1 h-4 w-4" aria-hidden /> Example file
          </Button>
        </SpreadsheetInput>

        {plan?.error && <p role="alert" className="text-sm text-red-700">{plan.error}</p>}
        {plan && !plan.error && (
          <div className="space-y-3 rounded-xl border border-[#D9E4E1] bg-[#F6F9F8] p-4 text-sm text-[#1B355E]">
            <p>
              <strong>{count("create")}</strong> new{count("update") > 0 && <>, <strong>{count("update")}</strong> to update</>}, <strong>{count("exists")}</strong> already in the portal, <strong>{count("problem")}</strong> with a problem.
            </p>
            {ignored.length > 0 && <p className="text-[#5D7086]">Columns not used: {ignored.join(", ")}</p>}
            {noted.length > 0 && (
              <ul className="max-h-60 space-y-1 overflow-y-auto">
                {noted.slice(0, MAX_LISTED).map((r) => (
                  <li key={r.row}><span className={r.outcome === "problem" ? "font-semibold text-red-700" : "font-semibold"}>Row {r.row}</span>{r.title ? ` (${r.title})` : ""}: {r.notes.join("; ")}</li>
                ))}
                {noted.length > MAX_LISTED && <li>and {noted.length - MAX_LISTED} more</li>}
              </ul>
            )}
            <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={!ready || run.isPending} onClick={() => run.mutate({ kind: kind.id, text, fileName: fileName || undefined })}>
              {run.isPending ? "Saving…" : `Import ${ready}`}
            </Button>
            {count("problem") > 0 && <p className="text-[#5D7086]">Rows with a problem are left out. Fix them in your sheet and import again; rows already saved are not added twice.</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
