import type { ReactNode } from "react";
import { Link } from "wouter";
import { COUNCIL_POST_IDS, COUNCIL_POSTS } from "@shared/councilPosts";
import { PageHeader } from "@/components/PageHeader";

// From the Introduction Manual 2025-26.
const COMMITTEES: Array<{ id: string; field: string; colour: string; text: string; national: string; local: string }> = [
  { id: "SCOME", field: "Medical Education", colour: "#37313D", national: "NOME", local: "LOME", text: "Teaches students about medical education issues and helps them take part in decisions about it. Students are stakeholders in how medical education is made and run." },
  { id: "SCOPH", field: "Public Health", colour: "#B9430B", national: "NPO", local: "LPO", text: "Brings students together to learn, build skills and share ideas on public health: global health issues, health policy, health promotion and education." },
  { id: "SCORP", field: "Human Rights and Peace", colour: "#4C7D30", national: "NORP", local: "LORP", text: "Works for a peaceful world where everyone has full and equal access to their human rights, and where vulnerable groups are supported first." },
  { id: "SCORA", field: "Sexual and Reproductive Health and Rights, including HIV and AIDS", colour: "#B01C2A", national: "NORA", local: "LORA", text: "Takes part in work on HIV and sexually transmitted infections, supports people living with HIV, and works against stigma and discrimination." },
  { id: "SCORE", field: "Research Exchange", colour: "#2D489B", national: "NORE", local: "LORE", text: "Gives students the chance to join research exchanges and learn the basics of research: literature, data, writing, lab work, statistics and ethics." },
  { id: "SCOPE", field: "Professional Exchange", colour: "#0677B5", national: "NEO", local: "LEO", text: "Promotes cultural understanding and co-operation through international student exchanges, organized by medical students with the help of their faculties." },
  { id: "SCOWA", field: "Social Welfare and Advocacy", colour: "#7B3587", national: "NOWA", local: "LOWA", text: "Promotes social responsibility and community welfare through welfare initiatives, donation programmes and scholarships." },
];
const LINKS: Array<[string, string]> = [
  ["Website", "https://msapakistan.org"], ["Facebook", "https://www.facebook.com/msap.pakistan"], ["Instagram", "https://www.instagram.com/msapakistan/"],
  ["LinkedIn", "https://www.linkedin.com/company/msapakistan/"], ["YouTube", "https://www.youtube.com/@msap_pakistan"], ["X", "https://x.com/msapakistan"],
];
const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="space-y-3"><h2 className="text-lg font-bold text-[#1B355E]">{title}</h2>{children}</section>;
const box = "rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm leading-6 text-[#23344E]";

/** A short introduction for new members. */
export default function MemberGuide() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
      <PageHeader title="About MSA-Pakistan" description="How the association works, and where you can take part." />
      <Part title="Standing committees">
        <p className="text-sm text-[#5D7086]">Most activities belong to one of seven committees. Each has a National Officer, and a Local Officer in your council.</p>
        <ul className="grid gap-3 md:grid-cols-2">
          {COMMITTEES.map((c) => (
            <li key={c.id} className="flex flex-col overflow-hidden rounded-xl border border-[#D9E4E1] bg-white">
              <div className="px-5 py-3 text-white" style={{ backgroundColor: c.colour }}><h3 className="text-lg font-bold">{c.id}</h3><p className="text-sm">{c.field}</p></div>
              <p className="flex-1 px-5 pt-4 text-sm leading-6 text-[#23344E]">{c.text}</p>
              <p className="px-5 pb-4 pt-2 text-sm text-[#5D7086]">National Officer: {c.national}. Local Officer: {c.local}.</p>
            </li>
          ))}
        </ul>
      </Part>
      <Part title="Your local council">
        <div className="grid gap-3 md:grid-cols-2">
          <div className={box}><h3 className="font-bold text-[#1B355E]">Positions you can hold</h3><ul className="mt-2 space-y-1">{COUNCIL_POST_IDS.map((p) => <li key={p}>{COUNCIL_POSTS[p]}</li>)}</ul></div>
          <div className={box}>
            <h3 className="font-bold text-[#1B355E]">How a council grows</h3>
            <ol className="ml-5 mt-2 list-decimal space-y-1"><li>Coordinator Institute, led by a coordinator</li><li>Candidate Local Council</li><li>Temporary Local Council</li><li>Permanent Local Council</li></ol>
            <h3 className="mt-5 font-bold text-[#1B355E]">Activities</h3>
            <p className="mt-2">Any member can host, coordinate or attend an activity. One or more committees or councils can run it together, as a local or a national activity.</p>
          </div>
        </div>
      </Part>
      <Part title="National General Assembly">
        <div className={box}><p>Delegations from councils across Pakistan meet at the National General Assembly (NGA). Plenary sessions and elections choose the new Executive Board and Team of Officials.</p>
          <p className="mt-2">The programme also has workshops before the assembly, sessions for presidents and boards, committee sessions, the Activities Fair, and social evenings.</p></div>
      </Part>
      <Part title="Follow and ask">
        <div className={box}>
          <ul className="flex flex-wrap gap-x-5 gap-y-2">{LINKS.map(([name, url]) => <li key={name}><a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#106E5B] underline">{name}</a></li>)}</ul>
          <p className="mt-3">Questions about your council go to its President or Coordinator. For your membership, use <Link href="/help" className="font-semibold text-[#106E5B] underline">Help and feedback</Link>.</p>
        </div>
      </Part>
    </div>
  );
}
