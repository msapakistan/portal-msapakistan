import { Link } from "wouter";
import { CheckCircle2, Download, Mail, ShieldCheck } from "lucide-react";
import { pdfBytes, readApplicationCopy } from "@/lib/applicationCopy";
import { download } from "@/lib/letterFiles";

export default function MembershipSubmitted() {
  const recruitmentApplication = new URLSearchParams(window.location.search).get("type") === "recruitment";
  const copy = readApplicationCopy();
  return (
    <main className="msap-page min-h-screen px-4 py-16">
      <div className="mx-auto max-w-xl text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-[#E7F4F0] text-[#106E5B]">
          <CheckCircle2 size={30} />
        </div>
        <p className="mt-7 text-xs font-extrabold uppercase tracking-[0.2em] text-[#106E5B]">
          Application received
        </p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-[#1B355E]">
          {recruitmentApplication ? "Your recruitment application is received." : "Thank you for applying to MSAP."}
        </h1>
        <p className="mt-4 text-sm leading-7 text-[#5D7086]">
          Your application has been sent to the MSAP membership workflow. The VPM will review your information
          {recruitmentApplication ? " and recruitment materials" : " and payment documents"}.
        </p>
        {copy?.number && <p className="mt-4 text-sm text-[#5D7086]">Application number: <strong className="text-[#1B355E]">{copy.number}</strong></p>}
        {copy?.pdf && (
          <div className="mt-6 rounded-2xl border border-[#A8D8CD] bg-[#E7F4F0] p-5">
            <p className="font-semibold text-[#1B355E]">Keep a copy of your form</p>
            <p className="mt-1 text-sm leading-6 text-[#42566E]">
              {copy.emailed ? <>We also emailed a copy to <strong>{copy.email}</strong>. Check your spam folder if you don't see it.</> : "Download it now. It is not available here after you close this page."}
            </p>
            <button type="button" onClick={() => download(pdfBytes(copy.pdf!), "application/pdf", `${copy.number}.pdf`)} className="msap-primary-action mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white">
              <Download size={17} aria-hidden /> Download my form (PDF)
            </button>
          </div>
        )}
        <div className="mt-8 space-y-3 text-left">
          <div className="msap-card flex gap-3 p-4">
            <ShieldCheck className="mt-0.5 shrink-0 text-[#106E5B]" size={19} />
            <div>
              <p className="font-semibold text-[#1B355E]">Verification comes first</p>
              <p className="mt-1 text-sm text-[#5D7086]">
                After approval, your membership ID is assigned and your portal account is created.
              </p>
            </div>
          </div>
          <div className="msap-card flex gap-3 p-4">
            <Mail className="mt-0.5 shrink-0 text-[#106E5B]" size={19} />
            <div>
              <p className="font-semibold text-[#1B355E]">Watch your email</p>
              <p className="mt-1 text-sm text-[#5D7086]">
                After approval, you will receive a secure link to create your portal password.
              </p>
            </div>
          </div>
        </div>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link
            href="/"
            className="msap-primary-action rounded-xl px-5 py-3 text-sm font-semibold text-white"
          >
            Back to MSAP
          </Link>
          <Link
            href="/login"
            className="rounded-xl border border-[#BFD4CD] bg-white px-5 py-3 text-sm font-semibold text-[#106E5B] transition-colors hover:bg-[#E7F4F0]"
          >
            Member login
          </Link>
        </div>
      </div>
    </main>
  );
}
