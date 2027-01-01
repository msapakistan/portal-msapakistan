import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { showPartialDate } from "@shared/councilProfile";
import { OPPORTUNITY_TYPES } from "@shared/opportunities";
import { AssemblySeat } from "@/components/AssemblySeat";
import { HomeBanner, HomeLinks, HomeNumbers, HomeTitle, type HomeLinkItem } from "@/components/HomeParts";
import ProfilePhoto from "@/components/ProfilePhoto";
import { BookOpen, Briefcase, Calendar, ChevronRight, Circle, FileText, FolderOpen, GraduationCap, Info, LifeBuoy, Loader2, Megaphone, Scale, Users, Vote, Wallet } from "lucide-react";
import { Link } from "wouter";
import { canSeeMemberPage, type Audience } from "@/lib/memberNav";

function initialsOf(name: string | null | undefined): string {
  if (!name) return "M";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export default function MemberDashboard() {
  const { user, isAuthenticated, loading } = useAuth();
  const record = trpc.member.record.get.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const profile = trpc.member.portalProfile.useQuery(undefined, {
    enabled: isAuthenticated,
    retry: false,
  });
  const moduleAccess = useModuleAccess();
  const notices = trpc.member.notices.mine.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const officeNotices = trpc.member.officeNotices.mine.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const unreadNotices = (officeNotices.data ?? []).filter((n) => !n.read);
  const openNotice = (notices.data ?? []).find((n) => n.canRespond);
  const mayApply = canSeeMemberPage({ module: "recruitment", audience: "everyone" }, moduleAccess);
  const opportunities = trpc.opportunity.list.useQuery(undefined, { enabled: isAuthenticated && mayApply, retry: false });
  const cardQuery = trpc.member.card.get.useQuery(undefined, { enabled: isAuthenticated, retry: false });

  if (loading || (isAuthenticated && profile.isLoading)) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-[#138A73]" />
      </div>
    );
  }

  if (!user || !isAuthenticated) return null;

  const data = profile.data;
  const memberName = data?.name || user?.name || "Member";
  const membershipId = data?.membership.membershipId || user?.membershipId;
  const status = data?.membership.status || "Pending";
  const isActive = status === "Active";

  const accountSetup = data?.setupComplete;

  const cardData = cardQuery.data;
  const photoUrl = data?.profilePhotoUrl || cardData?.photoUrl || "";
  const sigStatus = cardData?.holderSignature?.status;
  const nextSteps: { label: string; hint: string; done: boolean; to: string }[] = [
    {
      label: "Set your password",
      hint: "Use the setup email we sent you, or reset it from Settings.",
      done: accountSetup !== false,
      to: "/settings",
    },
    {
      label: "Add your phone number",
      hint: "So your council can reach you about events and activities.",
      done: Boolean(data?.phone),
      to: "/settings",
    },
    {
      label: "Upload your card photo",
      hint: "A recent passport-style photo for your membership card.",
      done: Boolean(photoUrl),
      to: "/membership-card",
    },
    {
      label: "Add your signature to your card",
      hint:
        sigStatus === "pending"
          ? "Sent. The National Office will approve it soon."
          : sigStatus === "rejected"
            ? "Your last signature wasn't approved. Please sign again."
          : "Sign once; the National Office approves it and issues your card.",
      done: sigStatus === "approved" || sigStatus === "pending",
      to: "/membership-card",
    },
  ];

  const details: [string, string | null][] = [
    ["Email", data?.email || user.email || null], ["Phone", data?.phone ?? null], ["Institute", data?.institution ?? null], ["Local council", data?.localCouncil ?? null],
    ["Programme", data?.discipline ?? null], ["Year of study", data?.yearOfStudy ?? null], ["Graduation year", data?.graduationYear ? String(data.graduationYear) : null],
  ];
  const r = record.data;
  const toDo = nextSteps.filter((s) => !s.done);
  const open = (opportunities.data?.opportunities ?? []).filter((o) => o.open && !o.application).slice(0, 3);
  const pages: Array<HomeLinkItem & { module: string | null; audience?: Audience }> = [
    { title: "CV Builder", description: "Make and download your CV", icon: BookOpen, path: "/cv-maker", module: "members" },
    { title: "Opportunities", description: "Positions, electives and scholarships", icon: Briefcase, path: "/opportunities", module: "recruitment" },
    { title: "Activities", description: "See and join activities", icon: FolderOpen, path: "/activities", module: "activities" },
    { title: "Events", description: "What is coming up", icon: Calendar, path: "/events", module: "events" },
    { title: "Training", description: "Courses you can take", icon: GraduationCap, path: "/training", module: "training" },
    { title: "NGA / SGA Elections", description: "Apply, vote and see results", icon: Vote, path: "/nga/elections", module: "elections" },
    { title: "Plenary", description: "Sessions and resolutions", icon: Scale, path: "/plenary", module: "governance", audience: "delegate" },
    { title: "NEF", description: "Propose an activity", icon: FileText, path: "/nef", module: "nef", audience: "role" },
    { title: "NRF", description: "Report an activity", icon: FileText, path: "/nrf", module: "nrf", audience: "role" },
    { title: "Expense claims", description: "For activity coordinators", icon: Wallet, path: "/finance", module: "finance", audience: "role" },
    { title: "Updates", description: "Announcements and publications", icon: Megaphone, path: "/communications", module: "communications" },
    { title: "Directory", description: "Find other members", icon: Users, path: "/directory", module: "members" },
    { title: "About MSA-Pakistan", description: "Committees, councils and the NGA", icon: Info, path: "/guide", module: null },
    { title: "Get help", description: "Ask the National Office", icon: LifeBuoy, path: "/help", module: null },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <HomeBanner
        picture={<ProfilePhoto photoUrl={photoUrl} initials={initialsOf(memberName)} />}
        over={isActive ? "Active member" : `Membership: ${status}`}
        title={memberName}
        facts={[membershipId || "Your membership ID comes after approval", data?.localCouncil || data?.institution]}
        actions={isActive && (
          <>
            <Link href="/membership-card" className="rounded-lg bg-white px-4 py-2 text-center text-sm font-bold text-[#1B355E] hover:bg-emerald-50">My card</Link>
            <Link href="/membership-letter" className="rounded-lg border border-white/50 px-4 py-2 text-center text-sm font-bold text-white hover:bg-white/10">My letter</Link>
          </>
        )}
      />

      <AssemblySeat />
      {unreadNotices.length > 0 && (
        <Link href="/notices" className="flex items-center justify-between gap-3 rounded-xl border border-[#BFE3D7] bg-[#F1FAF7] px-4 py-3 text-sm text-[#1B355E] hover:bg-[#E7F4F0]">
          <span className="min-w-0 break-words">
            <strong>{unreadNotices.length === 1 ? "New notice from the National Office:" : `${unreadNotices.length} new notices from the National Office.`}</strong>{" "}
            {unreadNotices.length === 1 && unreadNotices[0].title}
          </span>
          <span className="shrink-0 font-semibold">Read →</span>
        </Link>
      )}
      {openNotice && (
        <Link href="/notices" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
          <span>
            <strong>You have a formal notice from the President.</strong> Please read it and send your explanation by{" "}
            {new Date(openNotice.respondBy).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}.
          </span>
          <span className="shrink-0 font-semibold">Read notice →</span>
        </Link>
      )}


      {r && <HomeNumbers items={[
        { label: "Certificates", value: r.certificates.length, path: "/my-record" }, { label: "Positions held", value: r.positions.length, path: "/my-record" },
        { label: "Activities", value: r.activities.length, path: "/my-record" }, { label: "Achievements", value: r.achievements.length, path: "/my-record" },
      ]} />}

      {toDo.length > 0 && (
        <section>
          <HomeTitle>Finish your profile</HomeTitle>
          <ul className="divide-y divide-[#E7EFEC] overflow-hidden rounded-xl border border-[#D9E4E1] bg-white">
            {toDo.map((s) => (
              <li key={s.label}><Link href={s.to} className="flex items-center gap-3 p-4 hover:bg-[#F3FAF7]"><Circle className="h-5 w-5 shrink-0 text-[#138A73]" aria-hidden /><span className="min-w-0 flex-1 text-sm"><span className="block font-bold text-[#1B355E]">{s.label}</span><span className="block text-[#5D7086]">{s.hint}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-[#8A9BAE]" aria-hidden /></Link></li>
            ))}
          </ul>
        </section>
      )}

      {open.length > 0 && (
        <section>
          <HomeTitle>Open for applications</HomeTitle>
          <ul className="divide-y divide-[#E7EFEC] overflow-hidden rounded-xl border border-[#D9E4E1] bg-white">
            {open.map((o) => <li key={o.id}><Link href="/opportunities" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-[#F3FAF7]"><span className="min-w-0 flex-1 basis-56 text-sm"><span className="block break-words font-bold text-[#1B355E]">{o.title}</span><span className="text-[#5D7086]">{OPPORTUNITY_TYPES[o.type]}</span></span><span className="text-sm text-[#5D7086]">{o.deadline ? `Apply by ${showPartialDate(o.deadline)}` : "No last day"}</span></Link></li>)}
          </ul>
        </section>
      )}

      <section>
        <HomeTitle>Go to</HomeTitle>
        <HomeLinks items={pages.filter((p) => canSeeMemberPage({ module: p.module, audience: p.audience ?? "everyone" }, moduleAccess))} />
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold text-[#1B355E]">Your details</h2><Link href="/settings" className="text-sm font-semibold text-[#106E5B] underline">Change</Link></div>
        <dl className="grid gap-x-8 gap-y-4 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {details.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[#5D7086]">{label}</dt><dd className="break-words font-semibold text-[#1B355E]">{value || "Not added"}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
