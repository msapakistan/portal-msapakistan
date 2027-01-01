import { useState } from "react";
import { Link } from "wouter";
import { Award, ExternalLink, FileText } from "lucide-react";
import { toast } from "sonner";
import { showPartialDate } from "@shared/councilProfile";
import { showTerm } from "@shared/memberRecord";
import { isOfficePaper, positionFor } from "@shared/positionPapers";
import { DOCUMENT_STATUS, DOCUMENT_TYPES, type DocumentType } from "@shared/registry";
import { CaseSections, roleName, type RecordData } from "@/components/MemberRecord";
import { PageHeader } from "@/components/PageHeader";
import { DocumentDialog } from "@/components/registry/DocumentDialog";
import { SignatureDialog, type DocumentRow } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Paper = RecordData["certificates"][number];
const LETTERS: Array<[string, DocumentType[], Paper["group"] | null]> = [
  ["Appreciation letters", ["appreciation", "thanks"], null],
  ["Appointment letters", ["elected", "appointment"], "appointment"],
  ["Term completion letters", ["completion"], null],
  ["Other letters", ["proposal", "circular", "letter", "mou"], null],
];
const CERTIFICATES: Array<[string, Paper["group"]]> = [["Activity coordinator certificates", "coordinator"], ["Organizing committee certificates", "committee"], ["Participation certificates", "participant"], ["Other certificates", "other"]];

/** Everything a member has earned in MSA-Pakistan, each thing once: certificates, letters, positions, awards and activities. */
export default function MyAchievements() {
  const utils = trpc.useUtils();
  const query = trpc.member.record.get.useQuery(), letters = trpc.registry.forMe.useQuery(undefined, { retry: false });
  const [openId, setOpenId] = useState<number | null>(null), [pen, setPen] = useState(false);
  const r = query.data, docs = letters.data?.documents ?? [];
  const toSign = docs.filter((d) => d.toSign), mine = docs.filter((d) => d.forMe && !d.toSign), signed = docs.filter((d) => !d.forMe && !d.toSign);
  const file = async (entryId: number) => { try { await openDataUrl(() => utils.member.record.file.fetch({ entryId })); } catch (e) { toast.error((e as Error).message); } };
  // A position comes with its appointment, term completion and everything else given for it in that term.
  const held = r?.positions ?? [];
  const withPosition = new Map<object, number>();
  for (const d of mine) { const at = positionFor({ term: d.term, text: `${d.position} ${d.council} ${d.title}`, office: ["elected", "appointment", "completion"].includes(d.type) }, held); if (at >= 0) withPosition.set(d, at); }
  for (const c of r?.certificates ?? []) { const at = ["appointment", "other"].includes(c.group) ? positionFor({ term: c.term, text: `${c.title} ${c.details}`, office: c.group === "appointment" || isOfficePaper(c.title) }, held) : -1; if (at >= 0) withPosition.set(c, at); }
  const free = <T extends object>(list: T[]) => list.filter((x) => !withPosition.has(x));
  const letter = (d: DocumentRow) => <Row key={`l${d.id}`} title={d.title} under={[DOCUMENT_TYPES[d.type].label, d.number, d.status !== "final" && DOCUMENT_STATUS[d.status]].filter(Boolean).join(", ")} side={showPartialDate(d.on)} onOpen={() => setOpenId(d.id)} />;
  const paper = (c: Omit<Paper, "term">, i: number) => <Row key={`c${i}`} title={c.title} under={[c.issuer, c.details].filter(Boolean).join(". ")} side={c.on ? showPartialDate(c.on) : undefined} onOpen={c.entryId !== null ? () => void file(c.entryId!) : undefined} href={c.entryId === null ? c.url : null} />;
  // An activity with a certificate is already listed with it.
  const listed = new Set((r?.certificates ?? []).map((c) => `${c.title}|${c.on}`)), other = (r?.activities ?? []).filter((a) => !listed.has(`${a.title}|${a.on}`));
  const groups = r ? [
    ["Positions held", held.map((p, i) => {
      const papers = [...mine.filter((d) => withPosition.get(d) === i).sort((a, b) => a.on.localeCompare(b.on)).map(letter), ...r.certificates.filter((c) => withPosition.get(c) === i).map(paper)];
      return <Row key={i} title={p.title} under={p.body} side={showTerm(p.term)}>{papers.length > 0 && <ul aria-label={`Letters and certificates as ${p.title}, ${showTerm(p.term)}`} className="basis-full divide-y divide-[#E7EFEC] rounded-lg border border-[#E7EFEC] bg-[#F7FAF9]">{papers}</ul>}</Row>;
    })] as const,
    ...CERTIFICATES.map(([label, group]) => [label, free(r.certificates).filter((c) => c.group === group).map(paper)] as const),
    ...LETTERS.map(([label, types, group]) => [label, [...free(mine).filter((d) => types.includes(d.type)).map(letter), ...(group ? free(r.certificates).filter((c) => c.group === group).map(paper) : [])]] as const),
    ["Awards and achievements", r.achievements.map(paper)] as const,
    ["Other activities you took part in", other.map((a, i) => <Row key={i} title={a.title} under={roleName(a.role)} side={a.on ? showPartialDate(a.on) : undefined} />)] as const,
    ["Documents you signed", signed.map(letter)] as const,
  ].filter(([, rows]) => rows.length) : [];
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader title="My achievements" description="Your certificates, letters, positions and awards from MSA-Pakistan, in one place." action={<Button asChild className="bg-[#138A73] text-white hover:bg-[#106E5B]"><Link href="/cv-maker">Use them in your CV</Link></Button>} />
      {[query.error, letters.error].map((e, i) => e && <p key={i} role="alert" className="text-sm text-red-700">{e.message}</p>)}
      {(query.isLoading || letters.isLoading) && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {toSign.length > 0 && <Group title="Waiting for your signature" strong>{toSign.map(letter)}</Group>}
      {letters.data?.signature && toSign.length > 0 && <Button variant="outline" onClick={() => setPen(true)}>Your signature</Button>}
      {groups.map(([label, rows]) => <Group key={label} title={label} count={rows.length}>{rows}</Group>)}
      {r && !letters.isLoading && !groups.length && !toSign.length && <div className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]"><Award className="mx-auto mb-3 h-10 w-10 opacity-40" aria-hidden />Nothing here yet. Certificates and letters appear as soon as they are issued to you.</div>}
      {r && <CaseSections record={r} caseHref={(id) => `/notices#notice-${id}`} />}
      <p className="text-sm text-[#5D7086]">Something missing or wrong? Ask the National Office through <Link href="/help" className="font-semibold text-[#106E5B] underline">Help and feedback</Link>. Only you, your council&apos;s board and national officials can see this page.</p>
      {openId !== null && <DocumentDialog key={openId} id={openId} onClose={() => setOpenId(null)} />}
      <SignatureDialog open={pen} onClose={() => setPen(false)} />
    </div>
  );
}

function Group({ title, count, strong = false, children }: { title: string; count?: number; strong?: boolean; children: React.ReactNode }) {
  return <section className="space-y-2"><h2 className="text-lg font-bold text-[#1B355E]">{title}{count !== undefined && <span className="ml-2 text-sm font-semibold text-[#5D7086]">{count}</span>}</h2><ul className={`divide-y divide-[#E7EFEC] overflow-hidden rounded-xl border bg-white ${strong ? "border-amber-300" : "border-[#D9E4E1]"}`}>{children}</ul></section>;
}

function Row({ title, under, side, onOpen, href, children }: { title: string; under?: string; side?: string; onOpen?: () => void; href?: string | null; children?: React.ReactNode }) {
  const open = "inline-flex items-center gap-1 font-semibold text-[#106E5B] underline-offset-2 hover:underline";
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 text-sm">
      <span className="min-w-0 flex-1 basis-56 break-words"><span className="block font-bold text-[#1B355E]">{title}</span>{under && <span className="block text-[#5D7086]">{under}</span>}</span>
      <span className="flex shrink-0 items-center gap-4">{side && <span className="text-[#5D7086]">{side}</span>}
        {onOpen ? <button type="button" className={open} aria-label={`Open ${title}`} onClick={onOpen}><FileText className="h-4 w-4" aria-hidden /> Open</button> : href && <a className={open} href={href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${title}`}><ExternalLink className="h-4 w-4" aria-hidden /> Open</a>}</span>
      {children}
    </li>
  );
}
