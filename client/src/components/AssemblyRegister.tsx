import { useState } from "react";
import { Flag } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { memberInput, packageTitle, type PackageFile } from "@shared/assemblyCall";
import { showPartialDate } from "@shared/councilProfile";
import type { AppRouter } from "../../../server/routers";
import { PackageFiles } from "@/components/InvitationPackage";
import { Field, primary } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

export type AssemblyHome = inferRouterOutputs<AppRouter>["assembly"]["home"];
const card = "rounded-xl border border-[#D9E4E1] bg-white p-5", soft = "text-[#5D7086]";
const TONE = { waiting: "bg-amber-100 text-amber-900", accepted: "bg-emerald-100 text-emerald-900", declined: "bg-red-100 text-red-900", withdrawn: "bg-slate-200 text-slate-800" } as const;
const LABEL = { waiting: "Waiting for an answer", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn" } as const;
export const StateBadge = ({ state }: { state: keyof typeof TONE }) => <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[state]}`}>{LABEL[state]}</span>;

/** When, where and until when, above every registration form. */
export function AssemblyFacts({ assembly: a, call, package: files, guest }: { guest?: boolean; package: PackageFile[]; assembly: { kind: "nga" | "sga"; title: string; venue: string; on: string }; call: { opensOn: string; closesOn: string; about: string; fees: string } }) {
  return (
    <section className={`${card} space-y-3`}>
      <div><h2 className="text-xl font-extrabold">{a.title}</h2><p className={soft}>{[a.on && showPartialDate(a.on), a.venue].filter(Boolean).join(", ")}</p></div>
      <p><strong>Registration:</strong> {showPartialDate(call.opensOn)} to {showPartialDate(call.closesOn)}</p>
      {call.about && <p className="whitespace-pre-line break-words leading-relaxed">{call.about}</p>}
      {call.fees && <p className="whitespace-pre-line break-words"><strong>Fee:</strong> {call.fees}</p>}
      {files.length > 0 && <div className="space-y-2"><h3 className="font-bold">{packageTitle(a.kind)}</h3><PackageFiles files={files} guest={guest} /></div>}
    </section>
  );
}

/** A member or official registers for the coming assembly, and sees the answer. */
export function AssemblyRegister({ home: h }: { home: AssemblyHome }) {
  const utils = trpc.useUtils(), done = (words: string) => ({ onSuccess: () => { toast.success(words); void utils.assembly.invalidate(); }, onError: (e: { message: string }) => { toast.error(e.message); } });
  const [form, setForm] = useState({ phone: h.me.phone, reason: "", needs: "", wantsVote: false });
  const send = trpc.assembly.register.useMutation(done("Registered.")), withdraw = trpc.assembly.withdraw.useMutation(done("Withdrawn."));
  if (!h.assembly || !h.call) return <p className={`${card} text-sm ${soft}`}>No registration is open at the moment. You will see it here as soon as the national office opens the call for the next National or Special General Assembly.</p>;
  const r = h.registration, live = r && r.state !== "withdrawn", early = h.today < h.call.opensOn;
  return (
    <div className="space-y-4 text-sm text-[#1B355E]">
      <AssemblyFacts assembly={h.assembly} call={h.call} package={h.package} />
      {live ? (
        <section className={`${card} space-y-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold">Your registration</h3><StateBadge state={r.state} /></div>
          <p className={soft}>Reference {r.ref}, sent on {new Date(r.at).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "Asia/Karachi" })}.{r.state === "waiting" && ` It waits for ${h.me.decider}.`}</p>
          {r.note && <p className="whitespace-pre-line"><strong>Note:</strong> {r.note}</p>}
          {(r.state === "waiting" || r.state === "accepted") && <Button size="sm" variant="outline" disabled={withdraw.isPending} onClick={() => { if (window.confirm("Withdraw your registration?")) withdraw.mutate(); }}>Withdraw</Button>}
        </section>
      ) : !h.open ? <p className={`${card} ${soft}`}>{early ? `You can register from ${showPartialDate(h.call.opensOn)}.` : "Registration is closed."}</p>
        : !h.me.active ? <p className={`${card} ${soft}`}>Only active members can register.</p> : (
          <form className={`${card} grid gap-4 sm:grid-cols-2`} onSubmit={(e) => { e.preventDefault(); const ready = memberInput.safeParse(form); if (!ready.success) return void toast.error(ready.error.issues[0].message); send.mutate(ready.data); }}>
            <div className="sm:col-span-2"><h3 className="text-base font-bold">Register</h3><p className={soft}>Your registration goes to {h.me.decider}.</p></div>
            <Field id="ar-name" label="Name"><Input id="ar-name" readOnly value={h.me.name} className="bg-[#F7FAF9]" /></Field>
            <Field id="ar-phone" label="Phone"><Input id="ar-phone" type="tel" required maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field id="ar-reason" label="Why do you want to take part?" wide><Textarea id="ar-reason" required rows={4} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
            <Field id="ar-needs" label="Anything the organisers should plan for, such as food or access (optional)" wide><Input id="ar-needs" maxLength={500} value={form.needs} onChange={(e) => setForm({ ...form, needs: e.target.value })} /></Field>
            {h.me.votes && <label className="flex items-start gap-2 sm:col-span-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#138A73]" checked={form.wantsVote} onChange={(e) => setForm({ ...form, wantsVote: e.target.checked })} /><span>I would like to be a voting delegate. The President or Coordinator chooses them, up to the council&apos;s number of votes.</span></label>}
            <div className="sm:col-span-2"><Button className={primary} disabled={send.isPending}>{send.isPending ? "Sending" : "Register"}</Button></div>
          </form>
        )}
    </div>
  );
}

/** On the home pages, while registration is open and this person has not registered. */
export function AssemblyCallBanner({ path }: { path: string }) {
  const h = trpc.assembly.home.useQuery(undefined, { retry: false, staleTime: 60_000 }).data;
  if (!h?.assembly || !h.call || !h.open || !h.may.register || !h.me.active || (h.registration && h.registration.state !== "withdrawn")) return null;
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-xl border border-[#BFE3D7] bg-[#F1FAF7] p-4">
      <Flag className="h-6 w-6 shrink-0 text-[#106E5B]" aria-hidden />
      <div className="min-w-0 flex-1 basis-60"><h2 className="font-bold text-[#1B355E]">{h.assembly.title}: registration is open</h2><p className="text-sm text-[#42566E]">Register until {showPartialDate(h.call.closesOn)}.</p></div>
      <Button asChild className={primary}><Link href={path}>Register</Link></Button>
    </section>
  );
}
