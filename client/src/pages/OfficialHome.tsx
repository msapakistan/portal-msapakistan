import { hasFullAccess } from "@shared/officialPositions";
import { AssemblyCallBanner } from "@/components/AssemblyRegister";
import { AssemblySeat } from "@/components/AssemblySeat";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule, isOfficialRole, positionLabelOf } from "@/_core/access";
import { isCouncilBoard } from "@shared/councilAccess";
import { OFFICIAL_MENU, outOfReach, PLENARY_SLIDES_PAGE, type MenuItem } from "@/lib/officialMenu";
import { trpc } from "@/lib/trpc";
import { useEffect } from "react";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { HomeBanner, HomeLinks, HomeNumbers, HomeTitle } from "@/components/HomeParts";

/** Official Portal home. The module grid shows ONLY what this account can open. */
export default function OfficialHome() {
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();
  // Hooks run before any early return (React needs the same order every render).
  const modules = useModuleAccess();
  const isOfficial = Boolean(user && isOfficialRole(user.role));
  const attention = trpc.admin.attention.list.useQuery(undefined, { enabled: isOfficial, retry: false });
  const numbers = trpc.admin.attention.numbers.useQuery(undefined, { enabled: isOfficial, retry: false });
  const onPlenaryTeam = trpc.plenarySlides.mine.useQuery(undefined, { enabled: isOfficial, retry: false });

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
  const canSee = (card: MenuItem) => Boolean(card.description) && !outOfReach(user, card) &&
    (card.module === null || (modules.isModuleEnabled(card.module) && canAccessModule(user, card.module))) && (!card.available || modules.isModuleEnabled(card.available)) && (!card.show || card.show(user)) && (card.path !== PLENARY_SLIDES_PAGE || Boolean(onPlenaryTeam.data));
  const board = isCouncilBoard(user);
  const groups = OFFICIAL_MENU.map((g) => ({ label: g.label, cards: g.items.filter(canSee).map((i) => ({ title: i.label, description: i.description!, path: i.path, icon: i.icon })) })).filter((g) => g.cards.length > 0);
  // Two or fewer cards don't need a heading of their own.
  const small = groups.filter((g) => g.cards.length < 3), large = groups.filter((g) => g.cards.length >= 3);
  const visibleGroups = [...large, ...(small.length ? [{ label: large.length ? "More" : board ? "Your council" : "Your pages", cards: small.flatMap((g) => g.cards) }] : [])];
  const full = hasFullAccess(user);
  const off = full && !modules.loading ? Array.from(new Set(OFFICIAL_MENU.flatMap((g) => g.items).filter((i) => i.module && i.description && !modules.isModuleEnabled(i.module)).map((i) => i.label))) : [];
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
      <AssemblyCallBanner path="/admin/assembly" />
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
      {off.length > 0 && <p className="text-sm text-[#5D7086]">Switched off, so not in the menu: {off.join(", ")}. <Link href="/admin/module-permissions" className="font-semibold text-[#106E5B] underline">Switch modules on</Link></p>}
      {!modules.loading && !full && <p className="text-sm text-[#5D7086]">Something missing? The super admin or the National President opens pages for each position.</p>}
    </div>
  );
}
