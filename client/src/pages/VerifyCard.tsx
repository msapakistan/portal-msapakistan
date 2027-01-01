import { trpc } from "@/lib/trpc";
import { MSAPLogo } from "@/components/MSAPLogo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Loader2, ShieldCheck, ShieldX } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link, useLocation, useSearch } from "wouter";

/**
 * Public card verification (the URL encoded in the card's QR code).
 * The server compares the code with the one saved when the card was issued, so
 * only genuinely issued cards verify.
 */
export default function VerifyCard() {
  const params = new URLSearchParams(useSearch());
  const membershipId = params.get("m") || "";
  const token = params.get("t") || "";
  const number = params.get("c") || "";
  const letter = params.get("d") || "";

  const verification = trpc.card.verify.useQuery(
    { membershipId, token },
    { retry: false, enabled: Boolean(membershipId && token) }
  );

  if (token !== "sample" && number) return <VerifyCertificate number={number} token={token || undefined} />;
  if (token !== "sample" && letter) return <VerifyLetter number={letter} token={token} />;
  if (!membershipId && !token) return <AskNumber />;

  if (token !== "sample" && (!membershipId || !token)) {
    return (
      <Shell>
        <ResultIcon tone="error">
          <ShieldX className="h-10 w-10" />
        </ResultIcon>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[#1B355E]">Missing data</h1>
        <p className="mt-2 text-sm text-[#5D7086]">
          This link is incomplete. Scan the full QR code on the card.
        </p>
      </Shell>
    );
  }

  if (token === "sample") {
    return (
      <Shell>
        <ResultIcon tone="ok">
          <ShieldCheck className="h-10 w-10" />
        </ResultIcon>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[#1B355E]">This is a sample</h1>
        <p className="mt-2 text-sm text-[#5D7086]">
          The QR code works. On a real letter, card or certificate it opens the official record.
        </p>
      </Shell>
    );
  }

  if (verification.isLoading) {
    return (
      <Shell>
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#E7F4F0]">
          <Loader2 className="h-8 w-8 animate-spin text-[#106E5B]" />
        </div>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[#1B355E]">
          Verifying card…
        </h1>
      </Shell>
    );
  }

  const data = verification.data;
  const okData = data && data.valid === true ? data : null;
  const ok = Boolean(okData);
  const current = okData?.status === "Active" && !okData.expired;
  // No answer is not the same as a wrong code.
  const unreachable = Boolean(verification.error);

  return (
    <Shell>
      <ResultIcon tone={ok ? "ok" : "error"}>
        {ok ? <CheckCircle2 className="h-10 w-10" /> : <ShieldX className="h-10 w-10" />}
      </ResultIcon>

      <Badge
        className={`mt-5 border px-3 py-1 text-xs ${
          ok
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : "border-red-200 bg-red-50 text-red-700"
        }`}
      >
        {ok ? "GENUINE" : unreachable ? "NOT CHECKED" : "VERIFICATION FAILED"}
      </Badge>

      <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#1B355E]">
        {!ok
          ? unreachable ? "We could not check this right now" : "This card could not be verified"
          : current ? "This membership is genuine and active" : "This card is genuine, but the membership is not active"}
      </h1>

      <div className="mt-5 w-full max-w-sm space-y-3 rounded-2xl border border-[#D9E4E1] bg-white p-5 text-left text-sm">
        <Row label="Membership ID" value={okData?.memberId ?? membershipId} mono />
        {okData && (
          <>
            <Row label="Holder" value={okData.name || "—"} />
            <Row label="Status" value={okData.status === "Active" && okData.expired ? "Expired" : okData.status} />
            <Row
              label="Issued"
              value={
                okData.issuedAt
                  ? new Date(okData.issuedAt).toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })
                  : "—"
              }
            />
            <Row
              label="Expires"
              value={
                okData.expiresAt
                  ? new Date(okData.expiresAt).toLocaleDateString("en-GB", {
                      month: "short",
                      year: "numeric",
                    })
                  : "—"
              }
            />
            <Row label="Revision" value={String(okData.version ?? "")} />
          </>
        )}
      </div>

      {!ok && (
        <p className="mt-4 max-w-sm text-xs leading-5 text-[#66788D]">
          {unreachable
            ? verification.error?.message || "Please try again in a few minutes."
            : "This QR code does not match an issued card. The card may have been replaced by a newer one, so ask the holder to open their card in the portal."}
        </p>
      )}

      <div className="mt-6">
        <a href="/" className="inline-block">
          <Button variant="outline" className="border-[#B9CBC6] text-[#1B355E]">
            Back to MSAP portal
          </Button>
        </a>
      </div>
    </Shell>
  );
}

/** A certificate's own page: genuine or not, and the download for its holder. */
function VerifyCertificate({ number, token }: { number: string; token?: string }) {
  const { data: d, error, isLoading } = trpc.certificate.verify.useQuery({ number, token }, { retry: false });
  if (isLoading) return <Shell note="Certificate verification"><Loader2 className="mx-auto h-8 w-8 animate-spin text-[#106E5B]" /><h1 className="mt-5 text-2xl font-extrabold text-[#1B355E]">Checking the certificate…</h1></Shell>;
  const ok = d?.valid && !d.cancelled;
  return (
    <Shell note="Certificate verification">
      <div className="flex justify-center"><ResultIcon tone={ok ? "ok" : "error"}>{ok ? <CheckCircle2 className="h-10 w-10" /> : <ShieldX className="h-10 w-10" />}</ResultIcon></div>
      <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[#1B355E]">
        {error ? "We could not check this right now" : !d?.valid ? "This certificate could not be verified" : d.cancelled ? "This certificate has been cancelled" : "This certificate is genuine"}
      </h1>
      {d?.valid ? (
        <dl className="mt-5 space-y-3 rounded-2xl border border-[#D9E4E1] bg-white p-5 text-left text-sm">
          {[["Awarded to", d.name], ["As", d.role], ["Activity", d.activity], ["Date", d.when.replace(/^(on|in) /, "").replace(/^from /, "")], ["Number", d.number], ["Issued", new Date(d.issuedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })]].filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt className="text-xs text-[#5D7086]">{k}</dt><dd className="break-words font-semibold text-[#1B355E]">{v}</dd></div>
          ))}
        </dl>
      ) : <p className="mt-3 text-sm text-[#5D7086]">{error ? error.message : token ? "The number and code don't match a certificate issued by MSA-Pakistan. Scan the QR code again, or ask the holder for the original." : `No certificate has the number ${number}. Check that you typed it exactly as printed.`}</p>}
      {ok && !token && <p className="mt-3 text-sm text-[#5D7086]">Compare the name, activity and date with the certificate you have.</p>}
      {!d?.valid && !token && !error && <Button asChild variant="outline" className="mt-5"><Link href="/verify">Try another number</Link></Button>}
      {d?.valid && d.url && <Button asChild className="mt-5 bg-[#138A73] text-white hover:bg-[#106E5B]"><a href={d.url.replace("&inline=1", "")}>Download the certificate</a></Button>}
    </Shell>
  );
}

/** An official letter or MOU, opened from the QR code on it. */
function VerifyLetter({ number, token }: { number: string; token: string }) {
  const { data: d, error, isLoading } = trpc.registry.verify.useQuery({ number, token }, { retry: false, enabled: Boolean(token) });
  if (isLoading) return <Shell note="Document verification"><Loader2 className="mx-auto h-8 w-8 animate-spin text-[#106E5B]" /><h1 className="mt-5 text-2xl font-extrabold text-[#1B355E]">Checking the document…</h1></Shell>;
  const ok = d?.valid && !d.cancelled, day = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <Shell note="Document verification">
      <div className="flex justify-center"><ResultIcon tone={ok ? "ok" : "error"}>{ok ? <CheckCircle2 className="h-10 w-10" /> : <ShieldX className="h-10 w-10" />}</ResultIcon></div>
      <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[#1B355E]">{error ? "We could not check this right now" : !d?.valid ? "This document could not be verified" : d.cancelled ? "This document has been cancelled" : "This document is genuine"}</h1>
      {d?.valid ? (
        <dl className="mt-5 space-y-3 rounded-2xl border border-[#D9E4E1] bg-white p-5 text-left text-sm">
          {[["Document", d.kind], ["Subject", d.title], ["For", d.name], ["Number", d.number], ["Date", day(d.on)], ["Valid until", d.until && day(d.until)], ["Signed by", d.signers.join("; ")]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs text-[#5D7086]">{k}</dt><dd className="break-words font-semibold text-[#1B355E]">{v}</dd></div>)}
        </dl>
      ) : <p className="mt-3 text-sm text-[#5D7086]">{error ? error.message : "The number and code don't match a document issued by MSA-Pakistan. Scan the QR code again, or ask for the original."}</p>}
      {ok && <p className="mt-3 text-sm text-[#5D7086]">Compare these details with the document you have.</p>}
    </Shell>
  );
}

function AskNumber() {
  const [, go] = useLocation();
  const [number, setNumber] = useState("");
  return (
    <Shell note="Certificate verification">
      <h1 className="text-2xl font-extrabold tracking-tight text-[#1B355E]">Verify a certificate</h1>
      <p className="mt-2 text-sm text-[#5D7086]">Type the reference number printed on the certificate, or scan its QR code with your phone.</p>
      <form className="mt-6 space-y-3 text-left" onSubmit={(e) => { e.preventDefault(); if (number.trim()) go(`/verify?c=${encodeURIComponent(number.trim().toUpperCase())}`); }}>
        <Label htmlFor="certificate-number">Reference number</Label>
        <Input id="certificate-number" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="MSAP-P-PH-00020-26" maxLength={60} autoComplete="off" required />
        <Button type="submit" className="w-full bg-[#138A73] text-white hover:bg-[#106E5B]">Verify</Button>
      </form>
    </Shell>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs uppercase tracking-wide text-[#8A9BAE]">{label}</span>
      <span
        className={`truncate font-semibold text-[#1B355E] ${
          mono ? "font-mono text-[13px]" : "text-sm"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function ResultIcon({ tone, children }: { tone: "ok" | "error"; children: React.ReactNode }) {
  return (
    <div
      className={`flex h-20 w-20 items-center justify-center rounded-full border ${
        tone === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-600"
          : "border-red-200 bg-red-50 text-red-500"
      }`}
    >
      {children}
    </div>
  );
}

function Shell({ children, note = "Official card verification" }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="msap-page min-h-screen flex items-center justify-center px-4 py-12">
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <div className="mb-8">
          <MSAPLogo variant="horizontal-expanded" className="mx-auto w-44" />
        </div>
        <div className="w-full rounded-[2rem] border border-[#D9E4E1] bg-white px-6 py-10 shadow-[0_30px_90px_-48px_rgba(27,53,94,.42)] sm:px-10">
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-[#66788D]">
          Medical Students' Association of Pakistan · <ShieldCheck className="inline h-3 w-3" />{" "}
          {note}
        </p>
      </div>
    </div>
  );
}
