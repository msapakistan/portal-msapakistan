import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";

const PART = 200;
/** The PDFs (in parts when there are many) and the list, for one activity, one term or everything. */
export function ExportLinks({ query, files, part = PART }: { query: string; files: number; part?: number }) {
  const parts = Math.ceil(files / part);
  const link = (extra: string) => `/api/certificates-export?${[query, extra].filter(Boolean).join("&")}`;
  return (
    <>
      {Array.from({ length: parts }, (_, i) => (
        <Button key={i} variant="outline" asChild><a href={link(`part=${i + 1}`)} download><Download className="mr-1.5 h-4 w-4" aria-hidden /> {parts > 1 ? `PDFs, part ${i + 1} of ${parts}` : "All PDFs (ZIP)"}</a></Button>
      ))}
      <Button variant="outline" asChild><a href={link("list")} download><FileSpreadsheet className="mr-1.5 h-4 w-4" aria-hidden /> List for the website (CSV)</a></Button>
    </>
  );
}

export function CertificateExport() {
  const [open, setOpen] = useState(false);
  const counts = trpc.admin.activities.certificates.exportCounts.useQuery(undefined, { enabled: open, retry: false });
  const d = counts.data;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Download className="mr-1.5 h-4 w-4" aria-hidden /> Export certificates</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Export certificates</DialogTitle>
            <DialogDescription>The ZIP holds each certificate as a PDF named by its reference number, and the list. Upload the list on the website under MSAP Verification, Bulk import. Numbers already there are skipped. It has no email addresses or phone numbers.</DialogDescription>
          </DialogHeader>
          {counts.error && <p role="alert" className="text-sm text-red-700">{counts.error.message}</p>}
          {counts.isLoading && <div className="h-24 animate-pulse rounded-xl bg-[#F0F7F4]" />}
          {d && !d.listed && <p className="text-sm text-[#5D7086]">No certificate has been issued yet. Open an activity, then People and certificates.</p>}
          {d && d.listed > 0 && (
            <ul className="divide-y divide-[#E7EFEC]">
              {[...(d.terms.length > 1 ? [{ id: 0, name: "Every term", listed: d.listed, files: d.files }] : []), ...d.terms].map((t) => (
                <li key={t.id} className="space-y-2 py-4">
                  <p className="text-sm text-[#5D7086]"><span className="font-bold text-[#1B355E]">{t.name}</span>, {t.listed} {t.listed === 1 ? "certificate" : "certificates"}{t.listed > t.files ? `, ${t.listed - t.files} cancelled or without signatures, so without a PDF. Cancelled ones are not in the list; if the website already has them, revoke them there` : ""}</p>
                  <div className="flex flex-wrap gap-2"><ExportLinks query={t.id ? `term=${t.id}` : ""} files={t.files} part={d.part} /></div>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
