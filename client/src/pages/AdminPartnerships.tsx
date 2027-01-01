import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { toast } from "sonner";
import { STARTING_TEXT, type DocumentInput } from "@shared/registry";
import { AccessDenied } from "@/components/AccessDenied";
import { DocumentDialog } from "@/components/registry/DocumentDialog";
import { DocumentEditor } from "@/components/registry/DocumentEditor";
import { MouImport } from "@/components/registry/MouImport";
import { PartnerPage, type PartnerAction } from "@/components/registry/PartnerPage";
import { Partners } from "@/components/registry/Partners";
import { primary, todayHere, type Person } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** Partners, their MOUs and the history of each partnership. */
export default function AdminPartnerships() {
  const home = trpc.registry.home.useQuery(undefined, { retry: false });
  const utils = trpc.useUtils();
  const [openId, setOpenId] = useState<number | null>(null), [view, setView] = useState<{ at: "list" | "new" | "signed" | "import"; partner?: { id: number; name: string }; letter?: boolean; start?: DocumentInput } | { at: "edit"; id: number; start: DocumentInput; chosen?: Person[]; partner?: undefined; letter?: boolean }>({ at: "list" });
  const partnerId = Number(new URLSearchParams(useSearch()).get("partner")) || null, [, go] = useLocation();
  const show = (id: number | null) => go(id ? `/admin/partnerships?partner=${id}` : "/admin/partnerships");
  const back = () => setView({ at: "list" }), saved = (id: number) => { const on = view.at !== "list" && view.partner; back(); void utils.partner.invalidate(); if (!on) setOpenId(id); };
  const act = async (partner: { id: number; name: string }, a: PartnerAction) => {
    if (a.do === "letter") return setView({ at: "new", partner, letter: true });
    if (!a.renew) return setView({ at: a.do === "signed" ? "signed" : "new", partner });
    try {
      // The renewal starts the day after the old one ends, with the old text to work from.
      const old = await utils.registry.open.fetch({ id: a.renew.id });
      const from = old.until ? new Date(Date.parse(old.until) + 86_400_000).toISOString().slice(0, 10) : null, on = todayHere();
      setView({ at: a.do === "signed" ? "signed" : "new", partner, start: { type: "mou", on, term: home.data?.term ?? old.term, title: old.title, body: old.body || STARTING_TEXT.mou.body, recipient: { name: partner.name, detail: "", userId: null, email: home.data?.partners.find((p) => p.id === partner.id)?.email ?? "" }, position: "", council: "", group: null, partnerId: partner.id, from, until: null, renews: old.id, mail: !home.data?.testPeriod, signerId: null } });
    } catch (e) { toast.error((e as Error).message); }
  };
  const edit = async (id: number) => {
    try {
      const { type, on, term, title, body, recipient, position, council, group, partnerId, from, until, renews, mail, noStamp, signerId, chosen } = await utils.registry.open.fetch({ id });
      setOpenId(null);
      setView({ at: "edit", id, letter: type !== "mou", start: { type, on, term, title, body, recipient, position, council, group, partnerId, from, until, renews, mail, noStamp, signerId }, chosen });
    } catch (e) { toast.error((e as Error).message); }
  };
  const d = home.data, writes = Boolean(d?.types.includes("mou"));
  if (d && !d.all && !writes) return <AccessDenied />;
  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-bold text-[#1B355E]">Partnerships</h1><p className="max-w-2xl text-sm text-[#5D7086]">Every partner with its MOUs, contact person and history. An MOU is signed by the National President and the VPE, and by anyone the President invites.</p></div>
        {writes && view.at === "list" && !partnerId && <div className="flex flex-wrap gap-2"><Button className={primary} onClick={() => setView({ at: "new" })}>Write an MOU</Button><Button variant="outline" onClick={() => setView({ at: "signed" })}>Add a signed MOU</Button><Button variant="outline" onClick={() => setView({ at: "import" })}>Import signed MOUs</Button></div>}
      </div>
      {home.error && <p role="alert" className="text-sm text-red-700">{home.error.message}</p>}
      {d && view.at === "list" && (partnerId ? <PartnerPage key={partnerId} id={partnerId} onBack={() => show(null)} onOpen={setOpenId} onAction={act} /> : <Partners onOpen={show} />)}
      {d && view.at === "import" && <MouImport onClose={back} />}
      {d && (view.at === "new" || view.at === "signed" || view.at === "edit") && <DocumentEditor key={view.at} home={d} id={view.at === "edit" ? view.id : null} start={view.start} chosen={view.at === "edit" ? view.chosen : undefined} signed={view.at === "signed"} type={view.letter ? "letter" : "mou"} mouOnly={!view.letter} partner={view.partner} onClose={back} onSaved={saved} />}
      {openId !== null && <DocumentDialog key={openId} id={openId} onClose={() => setOpenId(null)} onEdit={edit} />}
    </div>
  );
}
