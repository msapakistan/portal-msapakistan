import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { PRIVACY_VERSION } from "@shared/consents";
import { PrivacyFooterLink } from "@/components/Consents";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { download } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

const SHOW = { all: "Everyone", newsletter: "Wants the newsletter", media: "Agreed to photos and videos", policy: "Has not agreed to the current policy" } as const;
/** Names are typed by applicants: a leading sign would run as a formula in a spreadsheet. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
const showDay = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "—");

export default function AdminConsent() {
  const list = trpc.admin.consent.list.useQuery();
  const [show, setShow] = useState<keyof typeof SHOW>("all");
  const [query, setQuery] = useState("");
  const people = list.data ?? [];
  const is = { all: () => true, newsletter: (p: (typeof people)[number]) => p.newsletter, media: (p: (typeof people)[number]) => p.media, policy: (p: (typeof people)[number]) => p.policy !== PRIVACY_VERSION };
  const q = query.trim().toLowerCase();
  const rows = people.filter((p) => is[show](p) && (!q || `${p.name} ${p.email}`.toLowerCase().includes(q)));
  const subscribers = people.filter(is.newsletter);

  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Consents</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5D7086]">What applicants and members agreed to, and who wants the newsletter. They change their own choices in Settings. <PrivacyFooterLink className="font-semibold text-[#106E5B]" /></p>
        </div>
        <Button disabled={!subscribers.length} className="gap-2 bg-[#106E5B] text-white hover:bg-[#0B4E40]" onClick={() => download(`\uFEFFEmail,Name\r\n${subscribers.map((p) => `${cell(p.email)},${cell(p.name)}`).join("\r\n")}\r\n`, "text/csv", "newsletter-subscribers.csv")}>
          <Download className="h-4 w-4" aria-hidden /> Newsletter list ({subscribers.length})
        </Button>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or email" aria-label="Search name or email" className="sm:max-w-xs" />
        <select value={show} onChange={(e) => setShow(e.target.value as keyof typeof SHOW)} aria-label="Show" className="h-9 rounded-md border border-input bg-white px-2 text-sm">
          {(Object.keys(SHOW) as Array<keyof typeof SHOW>).map((k) => <option key={k} value={k}>{SHOW[k]} ({people.filter(is[k]).length})</option>)}
        </select>
      </div>
      <Card>
        <CardContent className="overflow-x-auto p-0">
          {list.isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" aria-label="Loading" /></div>
            : list.error ? <p className="p-6 text-sm text-destructive">{list.error.message}</p>
            : !rows.length ? <p className="p-8 text-center text-sm text-[#5D7086]">{people.length ? "Nobody matches." : "Nobody has answered yet. Answers appear here when someone applies, opens their account or changes a choice in Settings."}</p>
            : (
              <Table>
                <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Privacy Policy</TableHead><TableHead>Newsletter</TableHead><TableHead>Photos and videos</TableHead><TableHead>Parent or guardian</TableHead></TableRow></TableHeader>
                <TableBody>
                  {rows.map((p) => (
                    <TableRow key={p.email}>
                      <TableCell><p className="font-semibold text-[#1B355E]">{p.name}</p><p className="text-xs text-[#5D7086]">{p.email}{!p.member && " · applicant"}</p></TableCell>
                      <TableCell>{p.policy === PRIVACY_VERSION ? showDay(p.agreedAt) : p.policy ? "Older version" : "Not yet"}</TableCell>
                      <TableCell>{p.newsletter ? "Yes" : "No"}</TableCell>
                      <TableCell>{p.media ? "Yes" : "No"}</TableCell>
                      <TableCell>{p.guardian ? `${p.guardian.name}, ${p.guardian.contact}` : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </CardContent>
      </Card>
    </div>
  );
}
