import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { AssemblySeat } from "@/components/AssemblySeat";
import { PageHeader } from "@/components/PageHeader";
import ProfilePhoto from "@/components/ProfilePhoto";
import { StatCard } from "@/components/StatCard";
import {
  Award,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle,
  Circle,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  IdCard,
  ListChecks,
  Loader2,
  Mail,
  Phone,
  Users,
  Wallet,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { canSeeMemberPage, type Audience } from "@/lib/memberNav";
import { useScrollReveal } from "@/hooks/useScrollReveal";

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
  const [, navigate] = useLocation();
  const bannerRef = useScrollReveal<HTMLElement>();
  const membershipRef = useScrollReveal<HTMLElement>();
  const profile = trpc.member.portalProfile.useQuery(undefined, {
    enabled: isAuthenticated,
    retry: false,
  });
  const moduleAccess = useModuleAccess();
  const notices = trpc.member.notices.mine.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const officeNotices = trpc.member.officeNotices.mine.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const unreadNotices = (officeNotices.data ?? []).filter((n) => !n.read);
  const openNotice = (notices.data ?? []).find((n) => n.canRespond);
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

  const letter = data?.documents.find((d) => d.type === "Membership Letter");
  const card = data?.documents.find((d) => d.type === "Membership Card");
  const documentCount = data?.documents.length ?? 0;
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

  const details: { label: string; value: string; icon: React.ReactNode }[] = [
    { label: "Phone", value: data?.phone || "—", icon: <Phone className="h-4 w-4" /> },
    { label: "Institute", value: data?.institution || "—", icon: <Building2 className="h-4 w-4" /> },
    { label: "Local Council", value: data?.localCouncil || "—", icon: <Users className="h-4 w-4" /> },
    { label: "Discipline", value: data?.discipline || "—", icon: <BookOpen className="h-4 w-4" /> },
    { label: "Year of Study", value: data?.yearOfStudy || "—", icon: <GraduationCap className="h-4 w-4" /> },
    { label: "Graduation Year", value: data?.graduationYear ? String(data.graduationYear) : "—", icon: <Award className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen">
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <PageHeader
          label="Member dashboard"
          title={`Welcome back, ${memberName}`}
          description="Your membership and documents, all in one place."
          className="mb-8"
        />

        <AssemblySeat className="mb-6" />
        {unreadNotices.length > 0 && (
          <Link href="/notices" className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-[#BFE3D7] bg-[#F1FAF7] px-4 py-3 text-sm text-[#1B355E] hover:bg-[#E7F4F0]">
            <span className="min-w-0 break-words">
              <strong>{unreadNotices.length === 1 ? "New notice from the National Office:" : `${unreadNotices.length} new notices from the National Office.`}</strong>{" "}
              {unreadNotices.length === 1 && unreadNotices[0].title}
            </span>
            <span className="shrink-0 font-semibold">Read →</span>
          </Link>
        )}
        {openNotice && (
          <Link href="/notices" className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
            <span>
              <strong>You have a formal notice from the President.</strong> Please read it and send your explanation by{" "}
              {new Date(openNotice.respondBy).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}.
            </span>
            <span className="shrink-0 font-semibold">Read notice →</span>
          </Link>
        )}

        <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard
            icon={<Award className="h-4 w-4" />}
            label="Membership status"
            value={status}
            detail={data?.membership.validity || "Current standing"}
            iconColor="border border-emerald-100 bg-emerald-50 text-emerald-600"
            className="msap-stat-card"
          />
          <StatCard
            icon={<IdCard className="h-4 w-4" />}
            label="Member ID"
            value={membershipId || "Pending"}
            detail={membershipId ? "Your assigned membership number" : "Issued after approval"}
            iconColor="border border-blue-100 bg-blue-50 text-blue-600"
            className="msap-stat-card"
          />
          <StatCard
            icon={<FileText className="h-4 w-4" />}
            label="Documents"
            value={documentCount}
            detail="Available in your portal"
            iconColor="border border-amber-100 bg-amber-50 text-amber-600"
            className="msap-stat-card"
          />
          <StatCard
            icon={<CheckCircle className="h-4 w-4" />}
            label="Account setup"
            value={accountSetup == null ? "—" : accountSetup ? "Ready" : "Setup"}
            detail={
              accountSetup == null
                ? "Account status unavailable"
                : accountSetup
                  ? "Your account is ready"
                  : "Complete your password setup"
            }
            iconColor="border border-indigo-100 bg-indigo-50 text-indigo-600"
            className="msap-stat-card"
          />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          {/* ===== Profile ===== */}
          <section ref={bannerRef} className="msap-reveal msap-dashboard-panel rounded-xl border bg-white p-6 xl:col-span-2">
            <div className="flex items-center gap-5 border-b border-[#E7EFEC] pb-6">
              <ProfilePhoto photoUrl={photoUrl} initials={initialsOf(memberName)} />
              <div className="min-w-0">
                <h2 className="truncate text-xl font-bold text-[#1B355E]">{memberName}</h2>
                <p className="mt-0.5 truncate text-sm text-[#66788D]">
                  {data?.email || user?.email}
                </p>
                {!photoUrl && (
                  <p className="mt-1 text-xs text-[#66788D]">Add your photo. It also goes on your membership card.</p>
                )}
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {details.map((row) => (
                <div key={row.label} className="flex items-start gap-3">
                  <span className="mt-0.5 text-[#138A73]">{row.icon}</span>
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-[#8A9BAE]">{row.label}</p>
                    <p className="truncate text-sm font-medium text-[#344A61]">{row.value}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ===== Next steps ===== */}
          <section ref={membershipRef} className="msap-reveal msap-dashboard-panel rounded-xl border bg-white p-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#5D7086]">
              <ListChecks className="h-4 w-4 text-[#106E5B]" /> Next steps
            </h3>
            {nextSteps.every((st) => st.done) ? (
              <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                You're all set. Your account, profile and card are complete.
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {nextSteps.map((st) => (
                  <li key={st.label}>
                    <Link
                      href={st.to}
                      className={`flex items-start gap-3 rounded-lg border p-3 text-sm transition-colors ${
                        st.done
                          ? "border-[#E7EFEC] bg-[#F7FAF9] text-[#8A9BAE]"
                          : "border-[#D9E4E1] bg-white text-[#1B355E] hover:border-[#A8D8CD] hover:bg-[#F0F7F4]"
                      }`}
                    >
                      {st.done ? (
                        <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#B5C3CF]" />
                      )}
                      <span>
                        <span className={`block font-medium ${st.done ? "line-through" : ""}`}>{st.label}</span>
                        {!st.done && <span className="block text-xs text-[#66788D]">{st.hint}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* ===== Documents ===== */}
        <section className="mt-8">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-[#1B355E]">
            <FileText className="h-5 w-5 text-[#138A73]" /> Your Documents
          </h3>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Membership Letter */}
            <Card className="msap-dashboard-panel transition-all hover:-translate-y-0.5 hover:shadow-md hover:border-[#A8D8CD]">
              <CardContent className="p-6">
                <div className="flex items-start justify-between">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E7F4F0]">
                    <FileText className="h-6 w-6 text-[#106E5B]" />
                  </div>
                  <Badge variant="outline" className="border-[#D9E4E1] text-[#66788D]">
                    PDF
                  </Badge>
                </div>
                <h4 className="mt-4 font-semibold text-[#1B355E]">Membership Letter</h4>
                <p className="mt-1 text-sm text-[#5D7086]">
                  Official letter confirming your MSAP membership.
                </p>
                {isActive ? (
                  <div className="mt-4 flex gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-[#BFD4CD] text-[#106E5B] hover:bg-[#E7F4F0]"
                      onClick={() => navigate("/membership-letter")}
                    >
                      <ExternalLink className="mr-2 h-3.5 w-3.5" /> View
                    </Button>
                    <Button
                      size="sm"
                      className="bg-[#138A73] text-white hover:bg-[#106E5B]"
                      onClick={() => { window.location.href = "/api/letter-pdf"; }}
                    >
                      <Download className="mr-2 h-3.5 w-3.5" /> Download
                    </Button>
                  </div>
                ) : letter ? (
                  <div className="mt-4 flex gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-[#BFD4CD] text-[#106E5B] hover:bg-[#E7F4F0]"
                      onClick={() => window.open(letter.viewUrl, "_blank")}
                    >
                      <ExternalLink className="mr-2 h-3.5 w-3.5" /> View
                    </Button>
                    <Button
                      size="sm"
                      className="bg-[#138A73] text-white hover:bg-[#106E5B]"
                      onClick={() => window.open(letter.downloadUrl, "_blank")}
                    >
                      <Download className="mr-2 h-3.5 w-3.5" /> Download
                    </Button>
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-[#8A9BAE]">
                    Available once your membership is active.
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Membership Card */}
            <Card className="msap-dashboard-panel transition-all hover:-translate-y-0.5 hover:shadow-md hover:border-[#A8D8CD]">
              <CardContent className="p-6">
                <div className="flex items-start justify-between">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E7F4F0]">
                    <Wallet className="h-6 w-6 text-[#106E5B]" />
                  </div>
                  <Badge variant="outline" className="border-[#D9E4E1] text-[#66788D]">
                    PDF
                  </Badge>
                </div>
                <h4 className="mt-4 font-semibold text-[#1B355E]">Membership Card</h4>
                <p className="mt-1 text-sm text-[#5D7086]">
                  Your official digital membership card.
                </p>
                {card ? (
                  <div className="mt-4 flex gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-[#BFD4CD] text-[#106E5B] hover:bg-[#E7F4F0]"
                      onClick={() => window.open(card.viewUrl, "_blank")}
                    >
                      <ExternalLink className="mr-2 h-3.5 w-3.5" /> View
                    </Button>
                    <Button
                      size="sm"
                      className="bg-[#138A73] text-white hover:bg-[#106E5B]"
                      onClick={() => window.open(card.downloadUrl, "_blank")}
                    >
                      <Download className="mr-2 h-3.5 w-3.5" /> Download
                    </Button>
                  </div>
                ) : isActive ? (
                  <div className="mt-4">
                    <Button
                      size="sm"
                      className="bg-[#138A73] text-white hover:bg-[#106E5B]"
                      onClick={() => navigate("/membership-card")}
                    >
                      <ExternalLink className="mr-2 h-3.5 w-3.5" /> Open my card
                    </Button>
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-[#8A9BAE]">
                    Available once your membership is active.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </section>

        {/* ===== Quick links ===== */}
        <section className="mt-10">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-[#1B355E]">
            <Award className="h-5 w-5 text-[#138A73]" /> Quick Access
          </h3>
          <div className="msap-reveal-stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: "Opportunities", desc: "Explore & apply", icon: <Briefcase className="h-5 w-5" />, to: "/opportunities", module: "recruitment" },
              { label: "Activities", desc: "View & join activities", icon: <Calendar className="h-5 w-5" />, to: "/activities", module: "activities" },
              { label: "Events", desc: "Browse upcoming events", icon: <Calendar className="h-5 w-5" />, to: "/events", module: "events" },
              { label: "Elections", desc: "Vote in elections", icon: <Users className="h-5 w-5" />, to: "/elections", module: "elections" },
              { label: "Expense claims", desc: "For coordinators", icon: <Wallet className="h-5 w-5" />, to: "/finance", module: "finance", audience: "role" as Audience },
              { label: "NEF/NRF", desc: "Activity forms", icon: <FileText className="h-5 w-5" />, to: "/nef-nrf", module: "nef", audience: "role" as Audience },
              { label: "Plenary", desc: "Sessions & resolutions", icon: <BookOpen className="h-5 w-5" />, to: "/plenary", module: "governance", audience: "delegate" as Audience },
              { label: "Updates", desc: "Announcements", icon: <Mail className="h-5 w-5" />, to: "/communications", module: "communications" },
              { label: "My documents", desc: "Letters and files", icon: <FileText className="h-5 w-5" />, to: "/documents", module: "documents" },
              { label: "Directory", desc: "Find members", icon: <Users className="h-5 w-5" />, to: "/directory", module: "members" },
              { label: "Settings", desc: "Account preferences", icon: <GraduationCap className="h-5 w-5" />, to: "/settings", module: null as string | null },
            ]
              .filter((item) => canSeeMemberPage({ module: item.module, audience: ("audience" in item ? item.audience : "everyone") as Audience }, moduleAccess))
              .map((item) => (
              <button
                key={item.label}
                onClick={() => navigate(item.to)}
                className="msap-reveal rounded-xl border border-[#E7F4F0] bg-white p-4 text-left transition-all hover:-translate-y-0.5 hover:border-[#A8D8CD] hover:shadow-md group"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E7F4F0] text-[#106E5B] transition-colors group-hover:bg-[#138A73] group-hover:text-white">
                  {item.icon}
                </div>
                <h5 className="mt-3 text-sm font-semibold text-[#1B355E]">{item.label}</h5>
                <p className="mt-0.5 text-xs text-[#66788D]">{item.desc}</p>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
