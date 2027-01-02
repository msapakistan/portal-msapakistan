import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { GUARDIAN_TEXT, OPTIONAL_CONSENTS, PRIVACY_PATH, REQUIRED_CONSENTS, type Consent, type ConsentAnswers } from "@shared/consents";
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
      <Checkbox id={`consent-${c.key}`} className="mt-1" checked={checked} onCheckedChange={(v) => onChange(v === true)} aria-required={c.required || undefined} />
      <div className="text-sm leading-6">
        <label htmlFor={`consent-${c.key}`} className="cursor-pointer text-[#334B61]">
          <span className="block font-semibold text-[#1B355E]">{c.title}{c.required && <span className="msap-required"> *</span>}</span>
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
        <p className="mt-1 text-sm leading-6 text-[#42566E]">The ones marked <span className="msap-required">*</span> are needed to process your application. The others are your choice and don't affect it.</p>
      </div>
      <div className="divide-y divide-[#E7EFEC] rounded-2xl border border-[#D9E4E1]">{REQUIRED_CONSENTS.map(row)}</div>
      {minor && (
        <div className="space-y-4 rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <div><p className="font-semibold text-[#1B355E]">Parent or guardian <span className="msap-required">*</span></p><p className="mt-1 text-sm leading-6 text-[#334B61]">{GUARDIAN_TEXT}</p></div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="guardian-name">Name of parent or guardian</Label><Input id="guardian-name" maxLength={150} value={guardianName} onChange={(e) => onGuardian("guardianName", e.target.value)} className="h-12 bg-white" /></div>
            <div className="space-y-2"><Label htmlFor="guardian-contact">Their phone number or email</Label><Input id="guardian-contact" maxLength={100} value={guardianContact} onChange={(e) => onGuardian("guardianContact", e.target.value)} className="h-12 bg-white" /></div>
          </div>
        </div>
      )}
      <div>
        <p className="mb-2 text-sm font-semibold text-[#1B355E]">Optional</p>
        <div className="divide-y divide-[#E7EFEC] rounded-2xl border border-[#D9E4E1]">{OPTIONAL_CONSENTS.map(row)}</div>
      </div>
    </section>
  );
}

/** Shorter form for people whose details the association already has. */
export function AccountConsents({ privacy, newsletter, onPrivacy, onNewsletter }: { privacy: boolean; newsletter: boolean; onPrivacy: (on: boolean) => void; onNewsletter: (on: boolean) => void }) {
  return (
    <div className="space-y-3 text-sm leading-6 text-[#334B61]">
      <div className="flex items-start gap-3">
        <Checkbox id="account-privacy" className="mt-1" checked={privacy} onCheckedChange={(v) => onPrivacy(v === true)} aria-required />
        <label htmlFor="account-privacy">I have read the <PolicyLink>Privacy Policy</PolicyLink> and agree that my information is used as it describes. <span className="msap-required">*</span></label>
      </div>
      <div className="flex items-start gap-3">
        <Checkbox id="account-newsletter" className="mt-1" checked={newsletter} onCheckedChange={(v) => onNewsletter(v === true)} />
        <label htmlFor="account-newsletter">Send me the newsletter by email. I can stop it at any time. (Optional)</label>
      </div>
    </div>
  );
}

/** Asks members who joined before the policy, or before its latest change. */
export function PolicyNotice() {
  const utils = trpc.useUtils();
  const mine = trpc.member.consent.get.useQuery(undefined, { staleTime: 5 * 60_000 });
  const [privacy, setPrivacy] = useState(false);
  const [newsletter, setNewsletter] = useState<boolean | null>(null);
  const agree = trpc.member.consent.agree.useMutation({
    onSuccess: (data) => { utils.member.consent.get.setData(undefined, data); toast.success("Thank you. Your choices are saved."); },
    onError: (e) => toast.error(e.message),
  });
  if (!mine.data || mine.data.agreedAt) return null;
  const wants = newsletter ?? mine.data.newsletter;
  return (
    <section aria-label="Privacy Policy" className="m-4 rounded-2xl border border-[#A8D8CD] bg-[#E7F4F0] p-5 md:mx-8">
      <p className="mb-3 flex items-center gap-2 font-semibold text-[#1B355E]"><ShieldCheck className="h-5 w-5 text-[#106E5B]" aria-hidden />Please agree to our Privacy Policy</p>
      <AccountConsents privacy={privacy} newsletter={wants} onPrivacy={setPrivacy} onNewsletter={setNewsletter} />
      <Button className="mt-4 bg-[#106E5B] text-white hover:bg-[#0B4E40]" disabled={!privacy || agree.isPending} onClick={() => agree.mutate({ newsletter: wants })}>Save</Button>
    </section>
  );
}

/** Settings: what the member agreed to, and the two choices they can change. */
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
        {OPTIONAL_CONSENTS.map((c) => {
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
