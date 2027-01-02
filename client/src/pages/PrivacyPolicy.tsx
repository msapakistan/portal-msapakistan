import { PRIVACY_VERSION } from "@shared/consents";
import { PRIVACY_POLICY } from "@shared/privacyPolicy";
import { MSAPLogo } from "@/components/MSAPLogo";

export default function PrivacyPolicy() {
  return (
    <main className="msap-page min-h-screen px-4 py-10 sm:py-14">
      <article className="mx-auto max-w-3xl rounded-[2rem] border border-[#D9E4E1] bg-white px-6 py-8 sm:px-10 sm:py-12">
        <MSAPLogo variant="horizontal-expanded" tone="brand" className="w-52" />
        <h1 className="mt-8 text-3xl font-extrabold tracking-tight text-[#1B355E]">Privacy Policy</h1>
        <p className="mt-2 text-sm text-[#5D7086]">What the member portal collects, why, and what you can ask of us. Last updated: {new Date(PRIVACY_VERSION).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" })}</p>
        {PRIVACY_POLICY.map((s) => (
          <section key={s.title} className="mt-8">
            <h2 className="text-lg font-bold text-[#1B355E]">{s.title}</h2>
            {s.text && <p className="mt-2 text-sm leading-7 text-[#42566E]">{s.text}</p>}
            {s.points && <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-7 text-[#42566E] marker:text-[#138A73]">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>}
          </section>
        ))}
      </article>
    </main>
  );
}
