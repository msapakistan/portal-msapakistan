import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { OBSERVER_KINDS, observerInput, type ObserverKind } from "@shared/assemblyCall";
import { PRIVACY_PATH } from "@shared/consents";
import { showPartialDate } from "@shared/councilProfile";
import { AssemblyFacts } from "@/components/AssemblyRegister";
import { MSAPLogo } from "@/components/MSAPLogo";
import { Field, primary, selectClass, todayHere } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

const card = "rounded-xl border border-[#D9E4E1] bg-white p-5", soft = "text-[#5D7086]";

/** Public: people who are not members register as observers of the coming assembly (bylaws 8.1.19). */
export default function ObserverForm() {
  const q = trpc.assembly.observer.info.useQuery(undefined, { retry: false }), d = q.data;
  const [f, setF] = useState({ kind: "" as ObserverKind | "", name: "", email: "", phone: "", institution: "", programme: "", reason: "", needs: "", notMember: false, agreed: false });
  const send = trpc.assembly.observer.register.useMutation({ onSuccess: () => window.scrollTo(0, 0), onError: (e) => { toast.error(e.message); } });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="min-h-screen bg-[#F3F8F6] text-sm text-[#1B355E]">
      <header className="sticky top-0 z-40 border-b border-[#D9E4E1] bg-white"><div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6"><Link href="/" aria-label="Home"><MSAPLogo className="h-10 w-auto" /></Link><Link href="/login" className="font-semibold text-[#106E5B] hover:underline">Member sign in</Link></div></header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:px-6">
        <div><h1 className="text-2xl font-extrabold">Observer registration</h1><p className={`mt-1 ${soft}`}>For people who are not members of MSA-Pakistan. Members register in the portal after signing in.</p></div>
        {q.error && <p role="alert" className="text-red-700">{q.error.message}</p>}
        {q.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
        {q.isSuccess && !d && <p className={`${card} ${soft}`}>No observer registration is open at the moment.</p>}
        {d && <AssemblyFacts {...d} guest />}
        {send.data ? (
          <section className={`${card} space-y-2`} role="status"><h2 className="text-base font-bold">We have your registration</h2><p>Your reference is <strong className="text-lg tabular-nums">{send.data.ref}</strong>. Write it down: with it and your email you can see the answer on this page.</p><p className={soft}>You take part only after your registration is accepted.</p></section>
        ) : d && !d.open ? <p className={`${card} ${soft}`}>{todayHere() < d.call.opensOn ? `The form opens on ${showPartialDate(d.call.opensOn)}.` : "The form is closed."}</p> : d && (
          <form className={`${card} grid gap-4 sm:grid-cols-2`} onSubmit={(e) => { e.preventDefault(); const ready = observerInput.safeParse(f); if (!ready.success) return void toast.error(ready.error.issues[0].message); send.mutate(ready.data); }}>
            <Field id="ob-kind" label="I am" wide><select id="ob-kind" required className={selectClass} value={f.kind} onChange={set("kind")}><option value="">Choose one</option>{Object.entries(OBSERVER_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
            <Field id="ob-name" label="Full name"><Input id="ob-name" required autoComplete="name" maxLength={150} value={f.name} onChange={set("name")} /></Field>
            <Field id="ob-email" label="Email"><Input id="ob-email" type="email" required autoComplete="email" value={f.email} onChange={set("email")} /></Field>
            <Field id="ob-phone" label="Phone"><Input id="ob-phone" type="tel" required autoComplete="tel" maxLength={40} value={f.phone} onChange={set("phone")} /></Field>
            <Field id="ob-inst" label="Institute or organization"><Input id="ob-inst" required autoComplete="organization" maxLength={255} value={f.institution} onChange={set("institution")} /></Field>
            <Field id="ob-prog" label="Programme and year, or your position" wide><Input id="ob-prog" maxLength={200} value={f.programme} onChange={set("programme")} /></Field>
            <Field id="ob-reason" label="Why do you want to attend?" wide><Textarea id="ob-reason" required rows={4} value={f.reason} onChange={set("reason")} /></Field>
            <Field id="ob-needs" label="Anything the organisers should plan for, such as food or access (optional)" wide><Input id="ob-needs" maxLength={500} value={f.needs} onChange={set("needs")} /></Field>
            <div className="space-y-2 sm:col-span-2">
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#138A73]" checked={f.notMember} onChange={(e) => setF({ ...f, notMember: e.target.checked })} /> I am not a member of MSA-Pakistan.</label>
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#138A73]" checked={f.agreed} onChange={(e) => setF({ ...f, agreed: e.target.checked })} /><span>MSA-Pakistan may use these details to organise this assembly, as the <a href={PRIVACY_PATH} target="_blank" rel="noreferrer" className="font-semibold text-[#106E5B] underline">Privacy Policy</a> says.</span></label>
              <p className={soft}>Observers can speak in the plenary when they are on the Credential Form. They don&apos;t vote and don&apos;t propose motions.</p>
            </div>
            <div className="sm:col-span-2"><Button className={primary} disabled={send.isPending}>{send.isPending ? "Sending" : "Send registration"}</Button></div>
          </form>
        )}
        {d && !send.data && <Check />}
      </main>
    </div>
  );
}

function Check() {
  const [ref, setRef] = useState(""), [email, setEmail] = useState(""), check = trpc.assembly.observer.status.useMutation();
  return (
    <form className={`${card} space-y-3`} onSubmit={(e) => { e.preventDefault(); check.mutate({ ref, email }); }}>
      <h2 className="text-base font-bold">Already registered? See the answer</h2>
      <div className="grid gap-3 sm:grid-cols-2"><Field id="ck-ref" label="Reference"><Input id="ck-ref" required maxLength={20} value={ref} onChange={(e) => setRef(e.target.value)} /></Field><Field id="ck-email" label="Email"><Input id="ck-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field></div>
      <Button variant="outline" disabled={check.isPending}>Check</Button>
      {check.error && <p role="alert" className="text-red-700">{check.error.message}</p>}
      {check.data && <p role="status"><strong>{check.data.state === "waiting" ? "Waiting for an answer" : check.data.label}.</strong> {check.data.note}</p>}
    </form>
  );
}
