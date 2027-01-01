import { useState } from "react";
import { Link } from "wouter";
import { AccessDenied } from "@/components/AccessDenied";
import { DocumentDialog } from "@/components/registry/DocumentDialog";
import { Partners } from "@/components/registry/Partners";
import { primary } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** Partners, their MOUs and the history of each partnership. */
export default function AdminPartnerships() {
  const home = trpc.registry.home.useQuery(undefined, { retry: false });
  const [openId, setOpenId] = useState<number | null>(null);
  const d = home.data, writes = Boolean(d?.types.includes("mou"));
  if (d && !d.all && !writes) return <AccessDenied />;
  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-bold text-[#1B355E]">Partnerships</h1><p className="max-w-2xl text-sm text-[#5D7086]">Every partner with its MOUs, contact person and history. An MOU is signed by the National President and the VPE, and by anyone the President invites.</p></div>
        {writes && <div className="flex flex-wrap gap-2"><Button className={primary} asChild><Link href="/admin/registry?new=mou">Write an MOU</Link></Button><Button variant="outline" asChild><Link href="/admin/registry?new=signed">Add a signed MOU</Link></Button></div>}
      </div>
      {home.error && <p role="alert" className="text-sm text-red-700">{home.error.message}</p>}
      {d && <Partners onOpen={setOpenId} />}
      {openId !== null && <DocumentDialog key={openId} id={openId} onClose={() => setOpenId(null)} onEdit={(id) => { window.location.href = `/admin/registry?edit=${id}`; }} />}
    </div>
  );
}
