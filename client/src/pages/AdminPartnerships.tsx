import { useState } from "react";
import { toast } from "sonner";
import type { DocumentInput } from "@shared/registry";
import { AccessDenied } from "@/components/AccessDenied";
import { DocumentDialog } from "@/components/registry/DocumentDialog";
import { DocumentEditor } from "@/components/registry/DocumentEditor";
import { MouImport } from "@/components/registry/MouImport";
import { Partners } from "@/components/registry/Partners";
import { primary } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** Partners, their MOUs and the history of each partnership. */
export default function AdminPartnerships() {
  const home = trpc.registry.home.useQuery(undefined, { retry: false });
  const utils = trpc.useUtils();
  const [openId, setOpenId] = useState<number | null>(null), [view, setView] = useState<{ at: "list" | "new" | "signed" | "import" } | { at: "edit"; id: number; start: DocumentInput }>({ at: "list" });
  const back = () => setView({ at: "list" }), saved = (id: number) => { back(); setOpenId(id); };
  const edit = async (id: number) => {
    try {
      const { type, on, term, title, body, recipient, position, council, group, partnerId, from, until, signerId } = await utils.registry.open.fetch({ id });
      setOpenId(null);
      setView({ at: "edit", id, start: { type, on, term, title, body, recipient, position, council, group, partnerId, from, until, signerId } });
    } catch (e) { toast.error((e as Error).message); }
  };
  const d = home.data, writes = Boolean(d?.types.includes("mou"));
  if (d && !d.all && !writes) return <AccessDenied />;
  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-bold text-[#1B355E]">Partnerships</h1><p className="max-w-2xl text-sm text-[#5D7086]">Every partner with its MOUs, contact person and history. An MOU is signed by the National President and the VPE, and by anyone the President invites.</p></div>
        {writes && view.at === "list" && <div className="flex flex-wrap gap-2"><Button className={primary} onClick={() => setView({ at: "new" })}>Write an MOU</Button><Button variant="outline" onClick={() => setView({ at: "signed" })}>Add a signed MOU</Button><Button variant="outline" onClick={() => setView({ at: "import" })}>Import signed MOUs</Button></div>}
      </div>
      {home.error && <p role="alert" className="text-sm text-red-700">{home.error.message}</p>}
      {d && view.at === "list" && <Partners onOpen={setOpenId} />}
      {d && view.at === "import" && <MouImport onClose={back} />}
      {d && (view.at === "new" || view.at === "signed" || view.at === "edit") && <DocumentEditor key={view.at} home={d} id={view.at === "edit" ? view.id : null} start={view.at === "edit" ? view.start : undefined} signed={view.at === "signed"} type="mou" mouOnly onClose={back} onSaved={saved} />}
      {openId !== null && <DocumentDialog key={openId} id={openId} onClose={() => setOpenId(null)} onEdit={edit} />}
    </div>
  );
}
