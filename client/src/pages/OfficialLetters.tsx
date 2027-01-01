import { useState } from "react";
import { showPartialDate } from "@shared/councilProfile";
import { DOCUMENT_STATUS, DOCUMENT_TYPES } from "@shared/registry";
import { PageHeader } from "@/components/PageHeader";
import { DocumentDialog } from "@/components/registry/DocumentDialog";
import { SignatureDialog, STATUS_TONE, type DocumentRow } from "@/components/registry/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** Letters a member has been sent, and documents they were asked to sign. */
export default function OfficialLetters() {
  const query = trpc.registry.forMe.useQuery(undefined, { retry: false });
  const [openId, setOpenId] = useState<number | null>(null), [pen, setPen] = useState(false);
  const all = query.data?.documents ?? [];
  const groups: Array<[string, DocumentRow[]]> = [["Waiting for your signature", all.filter((d) => d.toSign)], ["Sent to you", all.filter((d) => d.forMe && !d.toSign)], ["Signed by you", all.filter((d) => !d.forMe && !d.toSign)]];
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
      <PageHeader title="Official letters" description="Appointment, appreciation and completion letters sent to you, and documents you are asked to sign." />
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-48 animate-pulse rounded-xl bg-white" />}
      {query.data && !all.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">You have no official letters yet.</p>}
      {groups.filter(([, l]) => l.length).map(([label, list]) => (
        <section key={label} className="space-y-2"><h2 className="text-lg font-bold text-[#1B355E]">{label}</h2>
          <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">{list.map((d) => <li key={d.id}><button className="flex w-full items-start justify-between gap-3 p-4 text-left text-sm" onClick={() => setOpenId(d.id)}><span className="min-w-0"><span className="block break-words font-bold text-[#106E5B] underline">{d.title}</span><span className="block break-words text-[#5D7086]">{[DOCUMENT_TYPES[d.type].label, d.number, showPartialDate(d.on)].filter(Boolean).join(" · ")}</span></span><Badge className={STATUS_TONE[d.status]}>{DOCUMENT_STATUS[d.status]}</Badge></button></li>)}</ul></section>
      ))}
      {query.data?.signature && all.some((d) => d.toSign) && <Button variant="outline" onClick={() => setPen(true)}>Your signature</Button>}
      {openId !== null && <DocumentDialog key={openId} id={openId} onClose={() => setOpenId(null)} />}
      <SignatureDialog open={pen} onClose={() => setPen(false)} />
    </div>
  );
}
