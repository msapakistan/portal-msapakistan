import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { CHANGEABLE_CONSENTS, CONSENTS, GUARDIAN_TEXT, PRIVACY_PATH, type Consent, type ConsentAnswers } from "@shared/consents";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { trpc } from "@/lib/trpc";

const PolicyLink = ({ children = "Read the Privacy Policy" }: { children?: string }) => (
  <a href={PRIVACY_PATH} target="_blank" rel="noreferrer" className="font-semibold text-[#106E5B] underline underline-offset-2">{children}</a>
);

function Row({ consent: c, checked, onChange }: { consent: Consent; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-start gap-3 p-4">
      <Checkbox id={`consent-${c.key}`} className="mt-1" checked={checked} onCheckedChange={(v) => onChange(v === true)} aria-required />
      <div className="text-sm leading-6">
        <label htmlFor={`consent-${c.key}`} className="cursor-pointer text-[#334B61]">
          <span className="block font-semibold text-[#1B355E]">{c.title}<span className="msap-required"> *</span></span>
          {c.text}
        </label>
        {c.key === "privacy" && <p><PolicyLink /></p>}
      </div>
    </div>
  );
}

/** The consents of the membership form. Nothing is ticked beforehand. */
export function ApplicationConsents({ answers, onChange, minor, guardianName, guardianContact, onGuardian }: {
  answers: ConsentAnswers; onChange: (answers: ConsentAnswers) => void;
  minor: boolean; guardianName: string; guardianContact: string; onGuardian: (field: "guardianName" | "guardianContact", value: string) => void;
}) {
  const row = (c: Consent) => <Row key={c.key} consent={c} checked={answers[c.key]} onChange={(on) => onChange({ ...answers, [c.key]: on })} />;
  return (
    <section aria-labelledby="consents-title" className="space-y-5">
      <div>
        <h3 id="consents-title" className="text-lg font-bold text-[#1B355E]">Your consents</h3>
        <p className="mt-1 text-sm leading-6 text-[#42566E]">Please read and tick each one. All of them are needed to apply.</p>
      </div>
      <div className="divide-y divide-[#E7EFEC] rounded-2xl border border-[#D9E4E1]">{CONSENTS.map(row)}</div>
      {minor && (
        <div className="space-y-4 rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <div><p className="font-semibold text-[#1B355E]">Parent or guardian <span className="msap-required">*</span></p><p className="mt-1 text-sm leading-6 text-[#334B61]">{GUARDIAN_TEXT}</p></div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="guardian-name">Name of parent or guardian</Label><Input id="guardian-name" maxLength={150} value={guardianName} onChange={(e) => onGuardian("guardianName", e.target.value)} className="h-12 bg-white" /></div>
            <div className="space-y-2"><Label htmlFor="guardian-contact">Their phone number or email</Label><Input id="guardian-contact" maxLength={100} value={guardianContact} onChange={(e) => onGuardian("guardianContact", e.target.value)} className="h-12 bg-white" /></div>
          </div>
        </div>
      )}
    </section>
  );
}

export type AccountAnswers = { privacy: boolean; newsletter: boolean; media: boolean };
export const allGiven = (a: AccountAnswers): a is { privacy: true; newsletter: true; media: true } => a.privacy && a.newsletter && a.media;

/** Shorter form for people whose details the association already has. All three are needed. */
export function AccountConsents({ answers, onChange }: { answers: AccountAnswers; onChange: (answers: AccountAnswers) => void }) {
  const row = (key: keyof AccountAnswers, text: ReactNode) => (
    <div className="flex items-start gap-3">
      <Checkbox id={`account-${key}`} className="mt-1" checked={answers[key]} onCheckedChange={(v) => onChange({ ...answers, [key]: v === true })} aria-required />
      <label htmlFor={`account-${key}`}>{text} <span className="msap-required">*</span></label>
    </div>
  );
  return (
    <div className="space-y-3 text-sm leading-6 text-[#334B61]">
      {row("privacy", <>I have read the <PolicyLink>Privacy Policy</PolicyLink> and agree that my information is used as it describes.</>)}
      {row("newsletter", "I agree to receive the newsletter by email. I can stop it in Settings.")}
      {row("media", "I agree that MSA-Pakistan may use photos and videos of me from its activities. I can withdraw this in Settings.")}
    </div>
  );
}

/** Asks members who joined before the policy, or before its latest change. */
export function PolicyNotice() {
  const utils = trpc.useUtils();
  const mine = trpc.member.consent.get.useQuery(undefined, { staleTime: 5 * 60_000 });
  const [answers, setAnswers] = useState<AccountAnswers>({ privacy: false, newsletter: false, media: false });
  const agree = trpc.member.consent.agree.useMutation({
    onSuccess: (data) => { utils.member.consent.get.setData(undefined, data); toast.success("Thank you. Your consents are saved."); },
    onError: (e) => toast.error(e.message),
  });
  if (!mine.data || mine.data.agreedAt) return null;
  return (
    <section aria-label="Your consents" className="m-4 rounded-2xl border border-[#A8D8CD] bg-[#E7F4F0] p-5 md:mx-8">
      <p className="mb-3 flex items-center gap-2 font-semibold text-[#1B355E]"><ShieldCheck className="h-5 w-5 text-[#106E5B]" aria-hidden />Please give your consents</p>
      <AccountConsents answers={answers} onChange={setAnswers} />
      <Button className="mt-4 bg-[#106E5B] text-white hover:bg-[#0B4E40]" disabled={!allGiven(answers) || agree.isPending} onClick={() => allGiven(answers) && agree.mutate(answers)}>Save</Button>
    </section>
  );
}

/** Settings: what the member agreed to, and the two they can take back. */
export function ConsentSettings() {
  const utils = trpc.useUtils();
  const mine = trpc.member.consent.get.useQuery();
  const change = trpc.member.consent.change.useMutation({
    onSuccess: (data) => { utils.member.consent.get.setData(undefined, data); toast.success("Saved"); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Card className="msap-card">
      <CardHeader>
        <CardTitle className="text-[#1B355E]">Your consents</CardTitle>
        <CardDescription>
          {mine.data?.agreedAt ? `You agreed to the Privacy Policy on ${new Date(mine.data.agreedAt).toLocaleDateString("en-GB", { dateStyle: "long" })}.` : "How we use your information."} <PolicyLink />
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {CHANGEABLE_CONSENTS.map((c) => {
          const key = c.key as "newsletter" | "media";
          return (
            <div key={key} className="flex items-center justify-between gap-4 rounded-xl border border-[#E7EFEC] bg-[#F6F9F8] p-4">
              <div>
                <Label htmlFor={`settings-${key}`} className="font-semibold text-[#1B355E]">{c.title}</Label>
                <p className="text-sm text-[#66788D]">{c.text}</p>
              </div>
              <Switch id={`settings-${key}`} checked={mine.data?.[key] ?? false} disabled={!mine.data || change.isPending} onCheckedChange={(on) => change.mutate({ [key]: on })} />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export const PrivacyFooterLink = ({ className = "" }: { className?: string }) => <Link href={PRIVACY_PATH} className={`underline-offset-2 hover:underline ${className}`}>Privacy Policy</Link>;
