import { useState } from "react";
import { Link } from "wouter";
import { Palette } from "lucide-react";
import { CertificateExport } from "@/components/CertificateExport";
import { Choose, councilsOf, CouncilSelect, inTerm, lcName, termsOf, TermSelect } from "@/components/TermCouncil";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

const PAGE = 50;
type State = "" | "none" | "some" | "all";

/** Where officials start with certificates: pick the activity, or change the design, or export. */
export default function AdminCertificatesHome() {
  const query = trpc.admin.activities.certificates.overview.useQuery(undefined, { retry: false });
  const [text, setText] = useState(""), [term, setTerm] = useState(""), [council, setCouncil] = useState(""), [state, setState] = useState<State>(""), [most, setMost] = useState(PAGE);
  const d = query.data, all = d?.activities ?? [];
  const stateOf = (a: (typeof all)[number]): State => (!a.issued ? "none" : a.issued < a.people ? "some" : "all");
  const shown = all.filter((a) => inTerm(a.term, term) && (!council || a.councils.includes(council)) && (!state || stateOf(a) === state) && `${a.title} ${a.councils.join(" ")}`.toLowerCase().includes(text.trim().toLowerCase()));
  const unready = Array.from(new Set(shown.filter((a) => !a.ready).map((a) => a.term)));
  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-bold text-[#1B355E]">Certificates</h1><p className="max-w-2xl text-sm text-[#5D7086]">Choose an activity to add its people and issue their certificates. Only completed activities are listed.</p></div>
        <div className="flex flex-wrap gap-2">{d?.mayDesign && <Button variant="outline" asChild><Link href="/admin/certificate-design"><Palette className="mr-1.5 h-4 w-4" aria-hidden /> Design and signatures</Link></Button>}<CertificateExport /></div>
      </div>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && (
        <>
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Search activities" placeholder="Search by activity or council" className="w-full bg-white sm:w-72" value={text} onChange={(e) => setText(e.target.value)} />
            <TermSelect terms={termsOf(all.map((a) => a.term))} value={term} onChange={setTerm} />
            <CouncilSelect councils={councilsOf(all.flatMap((a) => a.councils))} value={council} onChange={setCouncil} />
            <Choose label="Certificates" all="With or without certificates" value={state} onChange={(v) => setState(v as State)} options={[["none", "None issued"], ["some", "Partly issued"], ["all", "All issued"]]} />
          </div>
          {unready.length > 0 && <p className="text-sm text-amber-800">No signatures yet for {unready.join(", ")}. {d.mayDesign ? "Add them under Design and signatures before issuing." : "The super admin or the National President adds them before certificates can be issued."}</p>}
          {!shown.length ? <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{all.length ? "No activity matches." : "No activity is marked as completed yet."}</p> : (
            <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">{shown.slice(0, most).map((a) => (
              <li key={a.id}><Link href={`/admin/activities/${a.id}/certificates`} className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm hover:bg-[#F3FAF7]">
                <span className="min-w-0 flex-1 basis-60"><span className="block break-words font-bold text-[#106E5B]">{a.title}</span><span className="block break-words text-[#5D7086]">{[a.when, a.councils.map(lcName).join(", "), a.committee].filter(Boolean).join(" · ")}</span></span>
                <span className="text-right text-[#1B355E]">{a.people ? `${a.issued} of ${a.people} issued` : "No people yet"}</span>
              </Link></li>))}</ul>)}
          {shown.length > most && <Button variant="outline" onClick={() => setMost(most + PAGE)}>Show more</Button>}
          <p className="text-sm text-[#5D7086]">{shown.length} of {all.length} activities</p>
        </>
      )}
    </div>
  );
}
