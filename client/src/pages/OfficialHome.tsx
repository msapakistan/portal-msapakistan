import { hasFullAccess } from "@shared/officialPositions";
import { AssemblySeat } from "@/components/AssemblySeat";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule, isOfficialRole, positionLabelOf, type OfficialModule } from "@/_core/access";
import { isCouncilBoard } from "@shared/councilAccess";
import { canEditLetter } from "@shared/letterAccess";
import { trpc } from "@/lib/trpc";
import { useEffect } from "react";
import {
  Contact,
  AlertTriangle,
  BarChart3,
  Building,
  Briefcase,
  Calendar,
  ChevronRight,
  ClipboardList,
  Coins,
  DollarSign,
  FileText,
  Flag,
  Gavel,
  GraduationCap,
  IdCard,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  MessageSquare,
  Package,
  Plane,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  Vote,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { HomeBanner, HomeLinks, HomeNumbers, HomeTitle } from "@/components/HomeParts";

type ModuleCard = {
  /** Module that gates the card; null = shown to every official. */
  module: OfficialModule | string | null;
  title: string;
  description: string;
  path: string;
  icon: typeof LayoutDashboard;
  /** Extra rule on top of the module check (e.g. President-only pages). */
  show?: (user: { role?: string | null; officialPosition?: string | null }) => boolean;
};

type CardGroup = { label: string; cards: ModuleCard[] };

const CAN_MANAGE_CASES = (u: { role?: string | null; officialPosition?: string | null }) =>
  u.role === "superadmin" || u.officialPosition === "president" || u.officialPosition === "supco";

/** Grouped the way officials think about their work, everyday tasks first. */
const CARD_GROUPS: CardGroup[] = [
  {
    label: "Members",
    cards: [
      { module: "members", title: "Members Directory", description: "Find, open and edit members, and send them notices", path: "/admin/members", icon: Contact },
      { module: null, title: "Our Members", description: "Your council's members, their records, cards, letters and certificates", path: "/admin/council-members", icon: Contact, show: isCouncilBoard },
      { module: null, title: "Assembly Delegation", description: "Your council's voting delegates and its plenary vote at the NGA", path: "/admin/delegation", icon: Vote, show: isCouncilBoard },
      { module: "members", title: "Membership Applications", description: "Review and approve people applying to join", path: "/admin/membership-applications", icon: Users },
      { module: "cards", title: "Card Queue", description: "Approve member signatures and card re-issues", path: "/admin/cards", icon: IdCard },
      { module: null, title: "Membership Letter", description: "Change the officials, signatures, text and design each term", path: "/admin/letter", icon: FileText, show: canEditLetter },
      { module: "members", title: "Helpdesk", description: "Answer members' help requests", path: "/admin/helpdesk", icon: LifeBuoy },
      { module: "members", title: "Feedback", description: "Read and respond to member feedback", path: "/admin/feedback", icon: MessageSquare },
      { module: "lifecycle", title: "Membership Lifecycle", description: "Suspend, terminate or reinstate memberships", path: "/admin/lifecycle", icon: Scale },
      { module: null, title: "Safeguarding", description: "Report a concern, or handle reports if you're the VPI, SupCo or on the COCC", path: "/admin/safeguarding", icon: ShieldCheck },
      { module: null, title: "Disciplinary", description: "Confidential cases under bylaw 6.23", path: "/admin/disciplinary", icon: Gavel, show: CAN_MANAGE_CASES },
    ],
  },
  {
    label: "Programmes",
    cards: [
      { module: "activities", title: "Activities", description: "Plan, approve and report activities", path: "/admin/activities", icon: Calendar },
      { module: "recruitment", title: "Opportunities", description: "Post positions and opportunities, and answer applications", path: "/admin/opportunities", icon: Briefcase },
      { module: "nef-nrf", title: "NEF/NRF", description: "Enrollment and report forms for activities", path: "/admin/nef-nrf", icon: Coins },
      { module: "events", title: "Events", description: "NGA, SGA, OGA and other events", path: "/admin/events", icon: Calendar },
      { module: "projects", title: "Projects", description: "Projects, milestones and tasks", path: "/admin/projects", icon: ClipboardList },
      { module: "training", title: "Training", description: "Courses and learning resources", path: "/admin/training", icon: GraduationCap },
      { module: "chapters", title: "Chapters", description: "Local councils and their leadership", path: "/admin/chapters", icon: Building },
    ],
  },
  {
    label: "Governance",
    cards: [
      { module: "elections", title: "Elections", description: "Nominations, voting, results and disputes", path: "/admin/elections", icon: Vote },
      { module: "plenary", title: "Plenary", description: "Plenary sessions, quorum and resolutions", path: "/admin/plenary", icon: Gavel },
      { module: "nga", title: "NGA", description: "Delegations, agenda, roll call and minutes", path: "/admin/nga", icon: Flag },
      { module: "governance", title: "Governance", description: "Positions, terms and the governance overview", path: "/admin/governance", icon: Scale },
    ],
  },
  {
    label: "Money and resources",
    cards: [
      { module: "finance", title: "Finance", description: "Budgets, expenses and financial reports", path: "/admin/finance", icon: DollarSign },
      { module: null, title: "Travel", description: "Request travel funding, or decide requests", path: "/admin/travel", icon: Plane },
      { module: "finance", title: "Inventory", description: "Equipment, loans and returns", path: "/admin/inventory", icon: Package },
    ],
  },
  {
    label: "Communication",
    cards: [
      { module: "communications", title: "Communications", description: "Announcements and publications", path: "/admin/communications", icon: Megaphone },
      { module: "documents", title: "Documents", description: "Official documents and bylaw change proposals", path: "/admin/documents", icon: FileText },
    ],
  },
  {
    label: "Portal settings",
    cards: [
      { module: "dashboard", title: "Statistics", description: "Membership and activity numbers", path: "/admin/dashboard", icon: BarChart3 },
      { module: "officials", title: "Officials", description: "Add officials and give them access", path: "/admin/officials", icon: UserCog },
      { module: "config", title: "Module Permissions", description: "Who can view or edit each module", path: "/admin/module-permissions", icon: ShieldCheck, show: hasFullAccess },
      { module: "config", title: "System Configuration", description: "Portal-wide settings", path: "/admin/config", icon: Settings, show: hasFullAccess },
      { module: "audit", title: "Audit Log", description: "Every change officials have made", path: "/admin/audit", icon: ScrollText },
    ],
  },
];

/** Official Portal home. The module grid shows ONLY what this account can open. */
export default function OfficialHome() {
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();
  // Hooks run before any early return (React needs the same order every render).
  const modules = useModuleAccess();
  const isOfficial = Boolean(user && isOfficialRole(user.role));
  const attention = trpc.admin.attention.list.useQuery(undefined, { enabled: isOfficial, retry: false });
  const numbers = trpc.admin.attention.numbers.useQuery(undefined, { enabled: isOfficial, retry: false });

  useEffect(() => {
    if (!loading && !isOfficial) navigate("/official/login");
  }, [loading, isOfficial, navigate]);

  if (loading || !user || !isOfficial) {
    return (
      <div className="msap-page min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#138A73]" />
      </div>
    );
  }

  // A module that is still closed leads nowhere, so it has no card.
  const canSee = (card: ModuleCard) =>
    (card.module === null || (modules.isModuleEnabled(card.module) && canAccessModule(user, card.module))) && (!card.show || card.show(user));
  const board = isCouncilBoard(user);
  const groups = CARD_GROUPS.map((g) => ({ ...g, cards: g.cards.filter(canSee) })).filter((g) => g.cards.length > 0);
  // Two or fewer cards don't need a heading of their own.
  const small = groups.filter((g) => g.cards.length < 3), large = groups.filter((g) => g.cards.length >= 3);
  const visibleGroups = [...large, ...(small.length ? [{ label: large.length ? "More" : board ? "Your council" : "Your pages", cards: small.flatMap((g) => g.cards) }] : [])];
  const full = hasFullAccess(user);
  const waiting = attention.data ?? [];
  const firstName = (user.name ?? "").replace(/^(dr|prof|mr|ms|mrs|miss)\.?\s+/i, "").split(" ")[0] || "Official";

  return (
    <div className="space-y-8 py-2">
      <HomeBanner
        over={user.role === "superadmin" ? "Super Admin" : positionLabelOf(user.officialPosition)}
        title={`Assalam-o-Alaikum, ${firstName}`}
        facts={[user.localCouncil, user.domain, full && "You can open and change everything in the portal"]}
        actions={full && (
          <>
            <Link href="/admin/officials" className="rounded-lg bg-white px-4 py-2 text-center text-sm font-bold text-[#1B355E] hover:bg-emerald-50">Manage officials</Link>
            <Link href="/admin/module-permissions" className="rounded-lg border border-white/50 px-4 py-2 text-center text-sm font-bold text-white hover:bg-white/10">Module permissions</Link>
          </>
        )}
      />

      <AssemblySeat />
      {numbers.data && <HomeNumbers items={numbers.data} />}

      <section aria-labelledby="attention-heading">
        <HomeTitle id="attention-heading">Needs your attention</HomeTitle>
        {attention.isLoading ? (
          <div className="h-16 animate-pulse rounded-xl border border-[#D9E4E1] bg-white" />
        ) : waiting.length === 0 ? (
          <p className="rounded-xl border border-[#D9E4E1] bg-white p-4 text-sm text-[#5D7086]">Nothing is waiting for you right now.</p>
        ) : (
          <ul className="divide-y divide-[#E7EFEC] overflow-hidden rounded-xl border border-[#D9E4E1] bg-white">
            {waiting.map((item) => (
              <li key={item.key}>
                <Link href={item.path} className="flex items-center gap-4 p-4 hover:bg-[#F3FAF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#138A73]">
                  <span className={`flex h-10 min-w-10 items-center justify-center rounded-lg px-2 font-bold tabular-nums ${item.urgent ? "bg-amber-100 text-amber-900" : "bg-[#E7F4F0] text-[#106E5B]"}`}>{item.count}</span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[#1B355E]">{item.label}</span><span className={`flex items-center gap-1 text-sm ${item.urgent ? "text-amber-800" : "text-[#5D7086]"}`}>{item.urgent && <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />}{item.detail}</span></span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#8A9BAE]" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!modules.loading && visibleGroups.map((group) => (
        <section key={group.label}>
          <HomeTitle>{group.label}</HomeTitle>
          <HomeLinks items={group.cards} />
        </section>
      ))}
      {!modules.loading && !full && <p className="text-sm text-[#5D7086]">Something missing? The super admin or the National President opens pages for each position.</p>}
    </div>
  );
}
