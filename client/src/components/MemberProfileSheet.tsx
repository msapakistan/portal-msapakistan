import { hasFullAccess } from "@shared/officialPositions";
import { MANUAL_STATUSES } from "@shared/moduleAccess";
import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule } from "@/_core/access";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isNationalOfficial } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { MEMBERSHIP_ID_EXAMPLE } from "@shared/localCouncils";
import { OfficialRecord } from "./MemberRecord";
import CardMediaEditor from "./CardMediaEditor";
import { Crop, Mail, Pencil, Scale, Send } from "lucide-react";

export type DirectoryRow = inferRouterOutputs<AppRouter>["admin"]["members"]["directory"]["list"][number];

export const ACCESS = {
  joined: { label: "Joined", tone: "bg-emerald-100 text-emerald-800" },
  invited: { label: "Invited", tone: "bg-sky-100 text-sky-800" },
  "not-invited": { label: "Not invited", tone: "bg-slate-100 text-slate-700" },
} as const;

export const statusTone = (status: string | null) =>
  status === "Active" ? "bg-emerald-100 text-emerald-800"
    : status === "Suspended" ? "bg-amber-100 text-amber-800"
      : status === "Terminated" || status === "Expired" ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-700";

export const showDate = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export const FIELDS = [
  { key: "name", label: "Full name", max: 255 },
  { key: "phone", label: "Phone", max: 25 },
  { key: "institution", label: "Institution", max: 255 },
  { key: "localCouncil", label: "Local council", max: 255 },
  { key: "discipline", label: "Programme", max: 100, options: ["MBBS", "BDS", "Pharm-D", "DPT", "BSc Nursing", "Allied Health"] },
  { key: "yearOfStudy", label: "Year of study", max: 50, options: ["1st Year", "2nd Year", "3rd Year", "4th Year", "Final Year", "House Job", "Graduate"] },
  { key: "graduationYear", label: "Graduation year", max: 4 },
] as const;

/** One member's record: details, card, portal access, notices, and the actions on them. */
export default function MemberProfileSheet({ member, councils, onClose, onNotice }: { member: DirectoryRow | null; councils: string[]; onClose: () => void; onNotice: (m: DirectoryRow) => void }) {
  return (
    <Sheet open={member !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {member && <Profile key={member.id} member={member} councils={councils} onNotice={onNotice} />}
      </SheetContent>
    </Sheet>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-[#E3ECE9] pt-4">
      <h3 className="mb-2 text-sm font-semibold text-[#1B355E]">{title}</h3>
      {children}
    </section>
  );
}

export function Rows({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-[#5D7086]">{label}</dt>
          <dd className="break-words text-[#1B355E]">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function Profile({ member, councils, onNotice }: { member: DirectoryRow; councils: string[]; onNotice: (m: DirectoryRow) => void }) {
  const { user } = useAuth();
  const mayInvite = useModuleAccess().hasAccess("members", "edit");
  const utils = trpc.useUtils();
  const details = trpc.admin.members.directory.get.useQuery({ userId: member.id }, { retry: false });
  const [editing, setEditing] = useState(false);
  const [media, setMedia] = useState(false);
  const refresh = () => utils.admin.members.invalidate();
  const onError = (e: { message: string }) => toast.error(e.message);
  const invite = trpc.memberInvites.invite.useMutation({ onSuccess: () => { toast.success("Setup link sent."); void refresh(); }, onError });
  const d = details.data;

  return (
    <div className="space-y-5 p-5">
      <SheetHeader className="p-0 pr-8">
        <div className="flex items-center gap-4">
          <div className="flex h-[90px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#D9E4E1] bg-[#EEF3F2] text-xs text-[#5D7086]">
            {d?.photoUrl ? <img src={d.photoUrl} alt={`Photo of ${member.name ?? "member"}`} className="h-full w-full object-cover" /> : "No photo"}
          </div>
          <div className="min-w-0">
            <SheetTitle className="break-words text-xl text-[#1B355E]">{member.name || "Unnamed member"}</SheetTitle>
            <SheetDescription>{member.membershipId || "No membership ID"}</SheetDescription>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge className={statusTone(member.membershipStatus)}>{member.membershipStatus ?? "Unknown"}</Badge>
              <Badge className={ACCESS[member.access].tone}>{ACCESS[member.access].label}</Badge>
            </div>
          </div>
        </div>
      </SheetHeader>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => onNotice(member)}><Send className="mr-1.5 h-4 w-4" aria-hidden /> Send notice</Button>
        {!editing && <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="mr-1.5 h-4 w-4" aria-hidden /> Edit details</Button>}
        {canAccessModule(user, "cards") && (
          <Button size="sm" variant="outline" onClick={() => setMedia(true)}><Crop className="mr-1.5 h-4 w-4" aria-hidden /> Photo and signature</Button>
        )}
        {mayInvite && member.access !== "joined" && member.membershipStatus === "Active" && (
          <Button size="sm" variant="outline" disabled={invite.isPending} onClick={() => invite.mutate({ userId: member.id })}>
            <Mail className="mr-1.5 h-4 w-4" aria-hidden /> {member.access === "invited" ? "Send a new setup link" : "Send setup link"}
          </Button>
        )}
        {canAccessModule(user, "lifecycle") && (
          <Button size="sm" variant="outline" asChild><Link href="/admin/lifecycle"><Scale className="mr-1.5 h-4 w-4" aria-hidden /> Suspend or terminate</Link></Button>
        )}
      </div>

      {editing ? (
        <EditForm member={member} councils={councils} onDone={() => setEditing(false)} onSaved={refresh} />
      ) : (
        <Section title="Details">
          <Rows items={[
            ["Email", member.email], ["Phone", member.phone], ["Institution", member.institution], ["Local council", member.localCouncil && isNationalOfficial(user) ? <Link key="lc" href={`/admin/councils/${encodeURIComponent(member.localCouncil)}`} className="text-[#106E5B] underline">{member.localCouncil}</Link> : member.localCouncil],
            ["Programme", member.discipline], ["Year of study", member.yearOfStudy], ["Graduation year", member.graduationYear],
            ["Joined MSAP", showDate(member.joinDate)], ["Last sign-in", member.lastSignedIn ? showDate(member.lastSignedIn) : "Never"],
            ...(d?.bio ? [["About", d.bio] as [string, string]] : []),
          ]} />
        </Section>
      )}

      {details.error && <p className="text-sm text-red-700">{details.error.message}</p>}
      {d && (
        <>
          <Section title="Membership card">
            <Rows items={[
              ["Card", d.card?.issued ? `Issued ${showDate(d.card.issuedAt)}` : "Not issued yet"],
              ...(d.card?.issued ? [["Valid until", showDate(d.card.expiresAt)] as [string, string]] : []),
              ["Signature", { none: "Not added", pending: "Waiting for approval", approved: "Approved", rejected: "Not approved" }[d.card?.signature ?? "none"]],
              ...(d.card?.reissueRequested ? [["Re-issue", <Link key="q" href="/admin/cards" className="text-[#106E5B] underline">Waiting in the Card Queue</Link>] as [string, React.ReactNode]] : []),
            ]} />
          </Section>
          <OfficialRecord userId={member.id} mayEdit={mayInvite} />
          {d.statusHistory.length > 0 && (
            <Section title="Status history">
              <ul className="space-y-1 text-sm text-[#1B355E]">
                {d.statusHistory.map((c) => <li key={c.id}><span className="capitalize">{c.action}</span>: {c.status.replace(/_/g, " ")}, {showDate(c.requestedAt)}</li>)}
              </ul>
            </Section>
          )}
          <Section title="Notices sent to this member">
            {d.notices.length === 0 ? <p className="text-sm text-[#5D7086]">None yet.</p> : (
              <ul className="space-y-1.5 text-sm text-[#1B355E]">
                {d.notices.map((n) => <li key={n.id} className="flex justify-between gap-3"><span className="break-words">{n.title}</span><span className="shrink-0 text-xs text-[#5D7086]">{showDate(n.sentAt)}, {n.read ? "read" : "not read"}</span></li>)}
              </ul>
            )}
          </Section>
        </>
      )}
      <CardMediaEditor member={media ? { userId: member.id, name: member.name ?? "" } : null} onClose={() => setMedia(false)} onSaved={refresh} />
    </div>
  );
}

function EditForm({ member, councils, onDone, onSaved }: { member: DirectoryRow; councils: string[]; onDone: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const isSuperAdmin = hasFullAccess(user);
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(member[f.key] ?? "")])));
  const [email, setEmail] = useState(member.email ?? "");
  const [membershipId, setMembershipId] = useState(member.membershipId ?? "");
  const suggested = trpc.admin.members.directory.nextMembershipId.useQuery({ localCouncil: draft.localCouncil, institution: draft.institution }, { retry: false });
  const changeId = trpc.admin.members.directory.changeMembershipId.useMutation();
  const savedJoinDate = pakistanDay(new Date(member.joinDate));
  const [joinDate, setJoinDate] = useState(savedJoinDate);
  const changeJoinDate = trpc.admin.members.directory.changeJoinDate.useMutation();
  const statusLocked = member.membershipStatus === "Suspended" || member.membershipStatus === "Terminated";
  const [status, setStatus] = useState(member.membershipStatus ?? "Pending");
  const changeStatus = trpc.admin.members.directory.changeStatus.useMutation();
  const update = trpc.admin.members.directory.update.useMutation();
  const changeEmail = trpc.admin.members.directory.changeEmail.useMutation();
  const saving = update.isPending || changeEmail.isPending || changeId.isPending || changeJoinDate.isPending || changeStatus.isPending;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    // Only what was changed here, so a member's own edit made meanwhile isn't undone.
    const fields: Record<string, string | number | null> = {};
    for (const { key } of FIELDS) {
      const value = draft[key].trim();
      if (value === String(member[key] ?? "")) continue;
      fields[key] = value === "" ? null : key === "graduationYear" ? Number(value) : value;
    }
    const newEmail = email.trim().toLowerCase();
    const emailChanged = isSuperAdmin && newEmail !== (member.email ?? "").toLowerCase();
    const newId = membershipId.trim().toUpperCase();
    const idChanged = newId !== (member.membershipId ?? "");
    try {
      // The ID and email first: they are the parts that can be refused.
      const e0 = idChanged ? await changeId.mutateAsync({ userId: member.id, membershipId: newId }) : null;
      const e1 = emailChanged ? await changeEmail.mutateAsync({ userId: member.id, email: newEmail }) : null;
      const joinChanged = joinDate !== savedJoinDate;
      if (joinChanged) await changeJoinDate.mutateAsync({ userId: member.id, joinDate });
      const statusChanged = status !== (member.membershipStatus ?? "Pending");
      if (statusChanged) await changeStatus.mutateAsync({ userId: member.id, status: status as (typeof MANUAL_STATUSES)[number] });
      const r = Object.keys(fields).length ? await update.mutateAsync({ userId: member.id, fields }) : null;
      toast.success(e0 || e1 || joinChanged || statusChanged || r?.changed ? "Saved." : "Nothing was changed.");
      if (e1?.linkCancelled) toast.message("The setup link sent to the old address no longer works. Send a new one.");
      if (r?.reissue) toast.message("The issued card shows the old details until the re-issue is approved in the Card Queue.");
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      onSaved();
    }
  };

  return (
    <form onSubmit={save} className="space-y-3 border-t border-[#E3ECE9] pt-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="member-id">Membership ID</Label>
          <Input id="member-id" value={membershipId} maxLength={50} required={Boolean(member.membershipId)} className="font-mono" placeholder={MEMBERSHIP_ID_EXAMPLE} onChange={(e) => setMembershipId(e.target.value)} />
          <p className="text-xs text-[#5D7086]">
            Written like {MEMBERSHIP_ID_EXAMPLE}: council code, number, year.
            {suggested.data?.membershipId && suggested.data.membershipId !== membershipId && (
              <> Next free ID for {suggested.data.council}: <button type="button" className="font-semibold text-[#106E5B] underline" onClick={() => setMembershipId(suggested.data!.membershipId!)}>{suggested.data.membershipId}</button></>
            )}
          </p>
        </div>
        {FIELDS.map((f) => {
          const options = f.key === "localCouncil" ? councils : "options" in f ? f.options : null;
          return (
            <div key={f.key} className={`space-y-1 ${f.key === "name" || f.key === "institution" || f.key === "localCouncil" ? "sm:col-span-2" : ""}`}>
              <Label htmlFor={`member-${f.key}`}>{f.label}</Label>
              <Input id={`member-${f.key}`} value={draft[f.key]} maxLength={f.max} required={f.key === "name"} list={options ? `list-${f.key}` : undefined}
                {...(f.key === "graduationYear" ? { type: "number", min: 1990, max: 2100 } : {})}
                onChange={(e) => setDraft((p) => ({ ...p, [f.key]: e.target.value }))} />
              {options && <datalist id={`list-${f.key}`}>{options.map((o) => <option key={o} value={o} />)}</datalist>}
            </div>
          );
        })}
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="member-status">Member status</Label>
          <select id="member-status" className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" value={status} disabled={statusLocked} onChange={(e) => setStatus(e.target.value as typeof status)}>
            {!(MANUAL_STATUSES as readonly string[]).includes(member.membershipStatus ?? "Pending") && <option value={member.membershipStatus ?? "Pending"}>{member.membershipStatus ?? "Pending"}</option>}
            {MANUAL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <p className="text-xs text-[#5D7086]">{statusLocked ? "Reinstate this member in Lifecycle to change it." : "Each status can have its own access, set under Module Permissions. To suspend or terminate, open a case in Lifecycle."}</p>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="member-joined">Joined MSAP on</Label>
          <Input id="member-joined" type="date" value={joinDate} required max={pakistanDay(new Date())} onChange={(e) => setJoinDate(e.target.value)} />
          <p className="text-xs text-[#5D7086]">The officials of the term this date falls in sign the member&apos;s letter.</p>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="member-email">Email</Label>
          <Input id="member-email" type="email" value={email} required disabled={!isSuperAdmin} onChange={(e) => setEmail(e.target.value)} />
          <p className="text-xs text-[#5D7086]">{isSuperAdmin ? "The member signs in with this address and receives password links there." : "Members sign in with this address, so only the super admin can change it."}</p>
        </div>
      </div>
      <p className="text-xs text-[#5D7086]">A new membership ID shows on the card and letter at once, and QR codes already printed keep working. Every change is recorded in the audit log.</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone} disabled={saving}>Cancel</Button>
        <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
      </div>
    </form>
  );
}
