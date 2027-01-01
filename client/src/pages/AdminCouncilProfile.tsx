import { hasFullAccess } from "@shared/officialPositions";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, ExternalLink, FileText, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { COUNCIL_DOCUMENTS, COUNCIL_EVENTS, COUNCIL_STATUS, councilDocumentInput, councilProfileSchema, personKey, showPartialDate, UPGRADES, type CouncilDocumentType, type CouncilEvent, type CouncilProfile, type CouncilStatus } from "@shared/councilProfile";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { canAccessModule } from "@/_core/access";
import { FilePick, RecordSections } from "@/components/MemberRecord";
import { Rows, Section, showDate, statusTone } from "@/components/MemberProfileSheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PositionPick, TermPick } from "@/components/PositionPick";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { NATIONAL_GROUPS } from "@shared/nationalOfficials";

type Overview = inferRouterOutputs<AppRouter>["admin"]["councils"]["profile"];
type Official = { name: string; position: string; until?: string };

const TONE: Record<CouncilStatus, string> = {
  permanent: "bg-emerald-100 text-emerald-800",
  temporary: "bg-sky-100 text-sky-800",
  candidate: "bg-amber-100 text-amber-800",
  coordinator: "bg-slate-100 text-slate-700",
  suspended: "bg-red-100 text-red-800",
  closed: "bg-red-100 text-red-800",
};
const keysOf = <T extends object>(o: T) => Object.keys(o) as Array<keyof T & string>;
const selectClass = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
const sameTerm = (a: string, b: string) => a.replace("/", "-") === b.replace("/", "-");

/** One local council: its status, key dates, officials of every term and history. */
export default function AdminCouncilProfile() {
  const { name = "" } = useParams<{ name: string }>();
  const { user } = useAuth();
  const query = trpc.admin.councils.profile.useQuery({ name }, { retry: false });
  const [editing, setEditing] = useState(false);
  const d = query.data;
  return (
    <div className="space-y-5 py-6">
      <Link href="/admin/councils" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B] hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> All local councils</Link>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && (editing ? <Editor data={d} onClose={() => setEditing(false)} /> : <Profile data={d} onEdit={hasFullAccess(user) ? () => setEditing(true) : undefined} />)}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[#D9E4E1] bg-white p-5">
      <h2 className="mb-3 text-base font-bold text-[#1B355E]">{title}</h2>
      {children}
    </section>
  );
}

const nameLink = "text-left font-semibold text-[#106E5B] underline-offset-2 hover:underline";

/** A name leads to the member's record when the council has exactly one member by that name. */
function People({ list, people, onOpen }: { list: Official[]; people: Record<string, number>; onOpen: (id: number) => void }) {
  return (
    <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {list.map((o, i) => {
        const id = people[personKey(o.name)];
        return <li key={i} className="text-sm">{id ? <button type="button" className={nameLink} onClick={() => onOpen(id)}>{o.name}</button> : <span className="font-semibold text-[#1B355E]">{o.name}</span>}<span className="block text-[#5D7086]">{o.position}{o.until && `, until ${showPartialDate(o.until)}`}</span></li>;
      })}
    </ul>
  );
}

const MEMBERS_SHOWN = 25;
function Members({ list, onOpen }: { list: Overview["memberList"]; onOpen: (id: number) => void }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(MEMBERS_SHOWN);
  const q = query.trim().toLowerCase();
  const found = q ? list.filter((m) => `${m.name} ${m.membershipId ?? ""}`.toLowerCase().includes(q)) : list;
  return (
    <Panel title={`Members (${list.length})`}>
      {list.length === 0 ? <p className="text-sm text-[#5D7086]">No members of this council are in the portal yet.</p> : (
        <>
          <div className="relative mb-3 sm:w-72">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#5D7086]" aria-hidden />
            <Input aria-label="Search this council's members" placeholder="Name or membership ID" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(MEMBERS_SHOWN); }} className="h-9 bg-white pl-8" />
          </div>
          <ul className="divide-y divide-[#E7EFEC]">
            {found.slice(0, limit).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0"><button type="button" className={`${nameLink} break-words`} onClick={() => onOpen(m.id)}>{m.name || "Unnamed member"}</button><span className="block text-xs text-[#5D7086]">{m.membershipId ?? "No membership ID"}, joined {showDate(m.joined)}</span></span>
                <Badge className={statusTone(m.status)}>{m.status ?? "Unknown"}</Badge>
              </li>
            ))}
          </ul>
          {!found.length && <p className="text-sm text-[#5D7086]">No member matches.</p>}
          {found.length > limit && <Button size="sm" variant="outline" className="mt-3" onClick={() => setLimit(limit + 100)}>Show more ({found.length - limit} left)</Button>}
        </>
      )}
    </Panel>
  );
}

function MemberSheet({ userId, onClose }: { userId: number | null; onClose: () => void }) {
  return (
    <Sheet open={userId !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">{userId !== null && <MemberDetails key={userId} userId={userId} />}</SheetContent>
    </Sheet>
  );
}

/** One member, to read. Changes are made under All Members. */
function MemberDetails({ userId }: { userId: number }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const mayEditMembers = useModuleAccess().hasAccess("members", "edit");
  const query = trpc.admin.councils.member.useQuery({ userId }, { retry: false });
  const m = query.data;
  return (
    <div className="space-y-5 p-5">
      <SheetHeader className="p-0 pr-8">
        <div className="flex items-center gap-4">
          <div className="flex h-[90px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#D9E4E1] bg-[#EEF3F2] text-xs text-[#5D7086]">{m?.photoUrl ? <img src={m.photoUrl} alt={`Photo of ${m.name ?? "member"}`} className="h-full w-full object-cover" /> : "No photo"}</div>
          <div className="min-w-0">
            <SheetTitle className="break-words text-xl text-[#1B355E]">{m ? m.name || "Unnamed member" : "Member"}</SheetTitle>
            <SheetDescription>{m ? m.membershipId || "No membership ID" : "Loading…"}</SheetDescription>
            {m && <Badge className={`mt-2 ${statusTone(m.status)}`}>{m.status ?? "Unknown"}</Badge>}
          </div>
        </div>
      </SheetHeader>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {m && (
        <>
          {canAccessModule(user, "members") && <Button size="sm" variant="outline" asChild><Link href={`/admin/members?member=${m.id}`}>Open the full record</Link></Button>}
          <Section title="Details">
            <Rows items={[
              ["Institution", m.institution], ["Local council", m.localCouncil], ["Programme", m.discipline], ["Year of study", m.yearOfStudy], ["Graduation year", m.graduationYear], ["Joined MSAP", showDate(m.joined)],
              ...(m.contact ? [["Email", m.contact.email], ["Phone", m.contact.phone]] as [string, string | null][] : []),
            ]} />
          </Section>
          <RecordSections record={m.record} openFile={(entryId) => utils.admin.councils.memberFile.fetch({ userId, entryId })} caseHref={() => "/admin/disciplinary"} editPositionsOf={mayEditMembers ? userId : undefined} />
        </>
      )}
    </div>
  );
}

type Paper = Overview["documents"][number];
const docTypes = keysOf(COUNCIL_DOCUMENTS) as CouncilDocumentType[];

/** The ways to open one document. */
function PaperLinks({ short, paper: d }: { short: string; paper: Paper }) {
  const utils = trpc.useUtils();
  const open = async () => {
    try { await openDataUrl(() => utils.admin.councils.documentFile.fetch({ short, id: d.id })); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <span className="flex flex-wrap gap-x-4">
      {d.file && <button type="button" className="inline-flex items-center gap-1 font-semibold text-[#106E5B] hover:underline" onClick={() => void open()}><FileText className="h-3.5 w-3.5" aria-hidden /> Open document</button>}
      {d.link && <a href={d.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#106E5B] hover:underline"><ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open link</a>}
    </span>
  );
}

/** NOCs and letters with their dates and versions; the newest of each type is marked. */
function Documents({ short, list, mayEdit }: { short: string; list: Paper[]; mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const [editing, setEditing] = useState<Paper | "new" | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const remove = trpc.admin.councils.removeDocument.useMutation({ onSuccess: () => { toast.success("Removed."); setSure(null); void utils.admin.councils.invalidate(); }, onError: (e) => toast.error(e.message) });
  return (
    <Panel title="College documents">
      {!list.length && !editing && <p className="text-sm text-[#5D7086]">No NOC or letter has been added yet.</p>}
      <div className="space-y-4">
        {docTypes.filter((t) => list.some((d) => d.type === t)).map((t) => (
          <div key={t}>
            <h3 className="mb-1.5 border-b border-[#E7EFEC] pb-1 text-sm font-bold text-[#106E5B]">{COUNCIL_DOCUMENTS[t]}</h3>
            <ul className="space-y-3">
              {list.filter((d) => d.type === t).map((d, i, all) => (
                <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1B355E]">{showPartialDate(d.on)} <span className="ml-1 rounded-full bg-[#EEF3F2] px-2 py-0.5 text-xs">Version {d.version}</span>{i === 0 && all.length > 1 && <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">Latest</span>}</p>
                    {(d.title || d.reference) && <p className="break-words text-[#5D7086]">{[d.title, d.reference && `No. ${d.reference}`].filter(Boolean).join(", ")}</p>}
                    <PaperLinks short={short} paper={d} />
                  </div>
                  {mayEdit && (
                    <span className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(d)}>Edit</Button>
                      <Button size="sm" variant="ghost" className="text-red-700" disabled={remove.isPending} onClick={() => (sure === d.id ? remove.mutate({ short, id: d.id }) : setSure(d.id))}>{sure === d.id ? "Remove it?" : "Remove"}</Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {editing ? <DocumentForm key={editing === "new" ? "new" : editing.id} short={short} paper={editing === "new" ? null : editing} onDone={() => setEditing(null)} />
        : mayEdit && <Button size="sm" variant="outline" className="mt-4" onClick={() => setEditing("new")}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a document</Button>}
    </Panel>
  );
}

function DocumentForm({ short, paper, onDone }: { short: string; paper: Paper | null; onDone: () => void }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState({ type: paper?.type ?? ("noc" as CouncilDocumentType), on: paper?.on ?? "", version: paper ? String(paper.version) : "", title: paper?.title ?? "", reference: paper?.reference ?? "", link: paper?.link ?? "" });
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const save = trpc.admin.councils.saveDocument.useMutation({ onSuccess: () => { toast.success("Saved."); void utils.admin.councils.invalidate(); onDone(); }, onError: (e) => toast.error(e.message) });
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }));
  const field = (key: "on" | "version" | "title" | "reference" | "link", label: string, placeholder = "") => (
    <div className="space-y-1"><Label htmlFor={`doc-${key}`}>{label}</Label><Input id={`doc-${key}`} value={draft[key]} placeholder={placeholder} inputMode={key === "version" ? "numeric" : undefined} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  return (
    <form className="mt-4 space-y-3 rounded-lg bg-[#F6F9F8] p-4" onSubmit={(e) => {
      e.preventDefault();
      const checked = councilDocumentInput.safeParse({ ...draft, on: draft.on.trim() || null, version: draft.version.trim() ? Number(draft.version) : null, link: draft.link.trim() || null });
      if (!checked.success) return void toast.error(checked.error.issues[0].path[0] === "version" ? "The version is a number, like 2" : checked.error.issues[0].message);
      save.mutate({ short, id: paper?.id ?? null, document: checked.data, file });
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="doc-type">Document</Label><select id="doc-type" className={selectClass} value={draft.type} onChange={(e) => set({ type: e.target.value as CouncilDocumentType })}>{docTypes.map((t) => <option key={t} value={t}>{COUNCIL_DOCUMENTS[t]}</option>)}</select></div>
        {field("on", "Date on the document", "2023-06-20")}
        {field("version", "Version", "Next number")}
        {field("reference", "Letter number")}
      </div>
      {field("title", "Title or note")}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="doc-file">{paper?.file ? "Replace the file" : "File"}</Label><FilePick id="doc-file" file={file} onPick={setFile} /></div>
        {field("link", "Or a link, such as Google Drive", "https://")}
      </div>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onDone}>Cancel</Button><Button type="submit" disabled={save.isPending} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{save.isPending ? "Saving…" : "Save"}</Button></div>
    </form>
  );
}

function Profile({ data, onEdit }: { data: Overview; onEdit?: () => void }) {
  const { council, profile, members, firstMember, accounts, term, people } = data;
  const [openMember, setOpenMember] = useState<number | null>(null);
  const list = (officials: Official[]) => <People list={officials} people={people} onOpen={setOpenMember} />;
  const serving = data.nationalAccounts.filter((a) => !data.national.some((o) => sameTerm(o.term, term) && personKey(o.name) === personKey(a.name) && o.position === a.position));
  const national = [...serving.map((a) => ({ ...a, term })), ...data.national];
  const established = profile.history.find((h) => h.event === "established");
  const upgrades = profile.history.filter((h) => UPGRADES.includes(h.event));
  const last = upgrades[upgrades.length - 1];
  const key = (o: Official) => o.name.trim().toLowerCase();
  const listed = profile.officials.filter((o) => sameTerm(o.term, term));
  const current = [...accounts, ...listed.filter((o) => !accounts.some((a) => key(a) === key(o)))];
  const pastTerms = Array.from(new Set(profile.officials.filter((o) => !sameTerm(o.term, term)).map((o) => o.term))).sort().reverse();
  const facts: Array<[string, string, string?]> = [
    ["First member joined", firstMember ? showPartialDate(firstMember.on) : "Not recorded", firstMember?.name],
    ["Established", established ? showPartialDate(established.on) : "Not recorded", established?.note],
    ["Last upgraded", last ? showPartialDate(last.on) : "Not recorded", last && [COUNCIL_EVENTS[last.event], last.note].filter(Boolean).join(". ")],
    ["Members in the portal", String(members)],
  ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-[#1B355E]">{council.name}</h1>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${profile.status ? TONE[profile.status] : "bg-slate-100 text-slate-700"}`}>{profile.status ? COUNCIL_STATUS[profile.status] : "Status not recorded"}</span>
          </div>
          <p className="text-sm text-[#5D7086]">{[council.institute, council.institute.includes(profile.city) ? "" : profile.city, profile.province].filter(Boolean).join(", ")}</p>
          <p className="text-sm text-[#5D7086]">Code <span className="font-mono font-semibold text-[#1B355E]">{council.code}</span></p>
        </div>
        {onEdit && <Button variant="outline" onClick={onEdit}><Pencil className="mr-1.5 h-4 w-4" aria-hidden /> Edit</Button>}
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {facts.map(([label, value, note]) => (
          <div key={label} className="rounded-xl border border-[#D9E4E1] bg-white p-4">
            <dt className="text-xs font-semibold text-[#5D7086]">{label}</dt>
            <dd className="mt-1 text-lg font-bold text-[#1B355E]">{value}{note && <span className="mt-0.5 block break-words text-xs font-normal text-[#5D7086]">{note}</span>}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
        <div className="space-y-5">
          <Panel title={`Current officials, ${term}`}>
            {current.length ? list(current) : <p className="text-sm text-[#5D7086]">None recorded for this term yet.</p>}
          </Panel>
          <Panel title="Officials of past terms">
            {pastTerms.length ? (
              <div className="space-y-4">
                {pastTerms.map((t) => <div key={t}><h3 className="mb-1.5 border-b border-[#E7EFEC] pb-1 text-sm font-bold text-[#106E5B]">{t}</h3>{list(profile.officials.filter((o) => o.term === t))}</div>)}
              </div>
            ) : <p className="text-sm text-[#5D7086]">None recorded yet.</p>}
          </Panel>
          <Panel title="Served at national level">
            {national.length ? (
              <div className="space-y-4">
                {NATIONAL_GROUPS.filter((g) => national.some((o) => o.group === g)).map((g) => <div key={g}><h3 className="mb-1.5 border-b border-[#E7EFEC] pb-1 text-sm font-bold text-[#106E5B]">{g}</h3>{list(national.filter((o) => o.group === g).map((o) => ({ name: o.name, position: `${o.position}, ${o.term}` })))}</div>)}
              </div>
            ) : <p className="text-sm text-[#5D7086]">Nobody from this council is listed among the national officials yet.</p>}
          </Panel>
        </div>
        <div className="space-y-5">
        <Documents short={council.short} list={data.documents} mayEdit={Boolean(onEdit)} />
        <Panel title="History">
          {profile.history.length ? (
            <ol className="space-y-3 border-l-2 border-[#CFE3DD] pl-4">
              {profile.history.map((h, i) => (
                <li key={i} className="text-sm">
                  <span className="block text-xs text-[#5D7086]">{showPartialDate(h.on)}</span>
                  <span className="font-semibold text-[#1B355E]">{h.event === "other" && h.note ? h.note : COUNCIL_EVENTS[h.event]}</span>
                  {h.event !== "other" && h.note && <span className="block text-[#5D7086]">{h.note}</span>}
                  {h.on && data.documents.filter((d) => d.type === h.event && d.type !== "other" && d.on === h.on).map((d) => <PaperLinks key={d.id} short={council.short} paper={d} />)}
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-[#5D7086]">Nothing recorded yet.</p>}
        </Panel>
        </div>
      </div>
      <Members list={data.memberList} onOpen={setOpenMember} />
      <MemberSheet userId={openMember} onClose={() => setOpenMember(null)} />
    </>
  );
}

function Editor({ data: { council, profile, term }, onClose }: { data: Overview; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<CouncilProfile>(profile);
  const [first, setFirst] = useState({ on: profile.firstMember?.on ?? "", name: profile.firstMember?.name ?? "" });
  const save = trpc.admin.councils.saveProfile.useMutation({
    onSuccess: async () => { await utils.admin.councils.invalidate(); toast.success("Saved."); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  const set = (patch: Partial<CouncilProfile>) => setDraft((d) => ({ ...d, ...patch }));
  const setEvent = (i: number, patch: Partial<CouncilProfile["history"][number]>) => set({ history: draft.history.map((h, n) => (n === i ? { ...h, ...patch } : h)) });
  const setOfficial = (i: number, patch: Partial<CouncilProfile["officials"][number]>) => set({ officials: draft.officials.map((o, n) => (n === i ? { ...o, ...patch } : o)) });
  const remove = (label: string, onClick: () => void) => <Button type="button" size="icon" variant="ghost" aria-label={label} onClick={onClick}><Trash2 className="h-4 w-4 text-red-700" /></Button>;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const checked = councilProfileSchema.safeParse({ ...draft, firstMember: first.on.trim() || first.name.trim() ? { on: first.on.trim(), name: first.name } : null });
    if (!checked.success) return void toast.error(checked.error.issues[0].message);
    save.mutate({ short: council.short, profile: checked.data });
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <h1 className="text-2xl font-bold text-[#1B355E]">Edit {council.name}</h1>
      <Panel title="Status">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1"><Label htmlFor="c-status">Status</Label>
            <select id="c-status" className={selectClass} value={draft.status ?? ""} onChange={(e) => set({ status: (e.target.value || null) as CouncilStatus | null })}>
              <option value="">Not recorded</option>
              {keysOf(COUNCIL_STATUS).map((s) => <option key={s} value={s}>{COUNCIL_STATUS[s]}</option>)}
            </select></div>
          <div className="space-y-1"><Label htmlFor="c-city">City</Label><Input id="c-city" value={draft.city} onChange={(e) => set({ city: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="c-province">Province</Label><Input id="c-province" value={draft.province} onChange={(e) => set({ province: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="c-first">First member joined on</Label><Input id="c-first" placeholder="2023-05-12" value={first.on} onChange={(e) => setFirst({ ...first, on: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="c-first-name">First member</Label><Input id="c-first-name" value={first.name} onChange={(e) => setFirst({ ...first, name: e.target.value })} /></div>
        </div>
      </Panel>
      <Panel title="Dates and history">
        <p className="mb-3 text-sm text-[#5D7086]">A council is established on the day its first coordinator or president is appointed. Write dates like 2023-05-12, or 2023-05 when you only know the month.</p>
        <ul className="space-y-2">
          {draft.history.map((h, i) => (
            <li key={i} className="grid grid-cols-[1fr_2.25rem] gap-2 border-b border-[#E7EFEC] pb-2 sm:grid-cols-[13rem_9rem_1fr_2.25rem]">
              <select aria-label={`Event ${i + 1}`} className={selectClass} value={h.event} onChange={(e) => setEvent(i, { event: e.target.value as CouncilEvent })}>{keysOf(COUNCIL_EVENTS).map((k) => <option key={k} value={k}>{COUNCIL_EVENTS[k]}</option>)}</select>
              <Input aria-label={`Date of event ${i + 1}`} className="col-start-1 sm:col-start-auto" placeholder="2023-05-12" value={h.on ?? ""} onChange={(e) => setEvent(i, { on: e.target.value.trim() || null })} />
              <Input aria-label={`Note on event ${i + 1}`} className="col-start-1 sm:col-start-auto" placeholder="Note" value={h.note} onChange={(e) => setEvent(i, { note: e.target.value })} />
              {remove(`Remove event ${i + 1}`, () => set({ history: draft.history.filter((_, n) => n !== i) }))}
            </li>
          ))}
        </ul>
        <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => set({ history: [...draft.history, { event: "established", on: null, note: "" }] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a date</Button>
      </Panel>
      <Panel title="Officials">
        <ul className="space-y-2">
          {draft.officials.map((o, i) => (
            <li key={i} className="grid grid-cols-[1fr_2.25rem] gap-2 border-b border-[#E7EFEC] pb-2 sm:grid-cols-[7rem_1fr_1fr_2.25rem]">
              <TermPick label={`Term of official ${i + 1}`} value={o.term} onPick={(t) => setOfficial(i, { term: t })} />
              <Input aria-label={`Name of official ${i + 1}`} className="col-start-1 sm:col-start-auto" placeholder="Name" value={o.name} onChange={(e) => setOfficial(i, { name: e.target.value })} />
              <PositionPick scope="council" label={`Position of official ${i + 1}`} className="col-start-1 sm:col-start-auto" value={o.position} onPick={(position) => setOfficial(i, { position })} />
              {remove(`Remove official ${i + 1}`, () => set({ officials: draft.officials.filter((_, n) => n !== i) }))}
            </li>
          ))}
        </ul>
        <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => set({ officials: [...draft.officials, { term, name: "", position: "" }] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add an official</Button>
      </Panel>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={save.isPending} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{save.isPending ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  );
}
