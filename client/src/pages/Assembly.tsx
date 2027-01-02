import { useState } from "react";
import { AssemblyDesk } from "@/components/AssemblyDesk";
import { AssemblyRegister } from "@/components/AssemblyRegister";
import { InvitationPackage } from "@/components/InvitationPackage";
import { CouncilRegistrations } from "@/components/CouncilRegistrations";
import { PageHeader } from "@/components/PageHeader";
import { trpc } from "@/lib/trpc";

/** Registration for members. */
export function MemberAssembly() {
  const q = trpc.assembly.home.useQuery(undefined, { retry: false });
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
      <PageHeader title="NGA / SGA Registration" description="Take part in the next National or Special General Assembly." />
      {q.error ? <p role="alert" className="text-sm text-red-700">{q.error.message}</p> : q.data ? <AssemblyRegister home={q.data} /> : <div className="h-64 animate-pulse rounded-xl bg-white" />}
    </div>
  );
}

/** The same for officials, with their council's members and the desk of the assembly when those are theirs. */
export default function Assembly() {
  const q = trpc.assembly.home.useQuery(undefined, { retry: false }), [tab, setTab] = useState<string | null>(null), h = q.data;
  const tabs = h ? [h.may.desk && ["desk", "All registrations"], h.may.council && ["council", "Our council"], h.may.register && ["own", "Register myself"]].filter((t): t is string[] => Boolean(t)) : [], at = tab ?? tabs[0]?.[0];
  return (
    <div className="space-y-5 py-6">
      <PageHeader title="Assembly Registration" description="Who takes part in the NGA or SGA: members through their council, and observers who are not members." />
      {q.error && <p role="alert" className="text-sm text-red-700">{q.error.message}</p>}
      {!h && !q.error && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {tabs.length > 1 && <div role="tablist" aria-label="Parts" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg border border-[#D9E4E1] bg-white p-1 text-sm">{tabs.map(([t, label]) => <button key={t} role="tab" aria-selected={at === t} onClick={() => setTab(t)} className={`whitespace-nowrap rounded-md px-3 py-1.5 font-semibold ${at === t ? "bg-[#138A73] text-white" : "text-[#1B355E] hover:bg-[#F3F8F6]"}`}>{label}</button>)}</div>}
      {h && at === "desk" && <AssemblyDesk />}
      {h?.assembly && at === "council" && <InvitationPackage kind={h.assembly.kind} files={h.package} />}
      {h && at === "council" && <CouncilRegistrations />}
      {h && at === "own" && <AssemblyRegister home={h} />}
      {h && !tabs.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#5D7086]">This account is archived with its assembly.</p>}
    </div>
  );
}
