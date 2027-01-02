import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { lazy, Suspense } from "react";
import { PageLoading } from "./components/PageLoading";
import ErrorBoundary from "./components/ErrorBoundary";
import MemberLayout from "./components/MemberLayout";
import OfficialLayout from "./components/OfficialLayout";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Login from "./pages/Login";
import OfficialLogin from "./pages/OfficialLogin";
// PublicLanding moved to WordPress public website (msapakistan.org)

// Each page is its own file, so opening the portal only downloads what it shows.
const MemberDashboard = lazy(() => import("./pages/MemberDashboard"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AdminCardQueue = lazy(() => import("./pages/AdminCardQueue"));
const MyAchievements = lazy(() => import("./pages/MyAchievements"));
const AdminActivityReport = lazy(() => import("./pages/AdminActivityReport"));
const DeparturesPage = lazy(() => import("./pages/DeparturesPage"));
const AdminLetter = lazy(() => import("./pages/AdminLetter"));
const MembershipLetter = lazy(() => import("./pages/MembershipLetter"));
const AdminConfig = lazy(() => import("./pages/AdminConfig"));
const AdminFeatureFlags = lazy(() => import("./pages/AdminFeatureFlags"));
const AdminAudit = lazy(() => import("./pages/AdminAudit"));
const AdminLifecycle = lazy(() => import("./pages/AdminLifecycle"));
const MembershipForm = lazy(() => import("./pages/MembershipForm"));
const Opportunities = lazy(() => import("./pages/Opportunities"));
const Voting = lazy(() => import("./pages/Voting"));
const CVMaker = lazy(() => import("./pages/CVMaker"));
const MemberDirectory = lazy(() => import("./pages/MemberDirectory"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const MembershipCardGenerator = lazy(() => import("./pages/MembershipCardGenerator"));
const MembershipSubmitted = lazy(() => import("./pages/MembershipSubmitted"));
const AdminMembershipApplications = lazy(() => import("./pages/AdminMembershipApplications"));
const CouncilVote = lazy(() => import("./pages/CouncilVote"));
const AdminCcc = lazy(() => import("./pages/AdminCcc"));
const OfficialHome = lazy(() => import("./pages/OfficialHome"));
const OfficialsManagement = lazy(() => import("./pages/OfficialsManagement"));
const AdminGovernanceConfig = lazy(() => import("./pages/AdminGovernanceConfig"));
const AdminModulePermissions = lazy(() => import("./pages/AdminModulePermissions"));
const AdminGovernanceDashboard = lazy(() => import("./pages/AdminGovernanceDashboard"));
const Bylaws = lazy(() => import("./pages/Bylaws"));
const Assembly = lazy(() => import("./pages/Assembly"));
const MemberAssembly = lazy(() => import("./pages/Assembly").then((m) => ({ default: m.MemberAssembly })));
const Publications = lazy(() => import("./pages/Publications"));
const ObserverForm = lazy(() => import("./pages/ObserverForm"));
const PublicBylaws = lazy(() => import("./pages/Bylaws").then((m) => ({ default: m.PublicBylaws })));
const FundingPage = lazy(() => import("./pages/FundingPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const CouncilWork = lazy(() => import("./pages/CouncilWork"));
const AdminModules = lazy(() => import("./pages/AdminModules"));
const AdminCertificateDesign = lazy(() => import("./pages/AdminCertificateDesign"));
const AdminCertificates = lazy(() => import("./pages/AdminCertificates"));
const MyInterviews = lazy(() => import("./pages/MyInterviews"));
const AdminOpportunities = lazy(() => import("./pages/AdminOpportunities"));
const AdminActivities = lazy(() => import("./pages/AdminActivities"));
const AdminEvents = lazy(() => import("./pages/AdminEvents"));
const Election = lazy(() => import("./pages/Election"));
const AdminFinance = lazy(() => import("./pages/AdminFinance"));
const AdminDocuments = lazy(() => import("./pages/AdminDocuments"));
const AdminCommunications = lazy(() => import("./pages/AdminCommunications"));
const MemberActivities = lazy(() => import("./pages/MemberActivities"));
const MemberEvents = lazy(() => import("./pages/MemberEvents"));
const Elections = lazy(() => import("./pages/Elections"));
const PlenaryPresentation = lazy(() => import("./pages/PlenaryPresentation"));
const MemberFinance = lazy(() => import("./pages/MemberFinance"));
const MemberCommunications = lazy(() => import("./pages/MemberCommunications"));
const AdminPlenary = lazy(() => import("./pages/AdminPlenary"));
const Nef = lazy(() => import("./pages/Nef"));
const Nrf = lazy(() => import("./pages/Nrf"));
const AdminCertificatesHome = lazy(() => import("./pages/AdminCertificatesHome"));
const AdminPartnerships = lazy(() => import("./pages/AdminPartnerships"));
const AdminProjects = lazy(() => import("./pages/AdminProjects"));
const AdminTraining = lazy(() => import("./pages/AdminTraining"));
const AdminCourse = lazy(() => import("./pages/AdminCourse"));
const AdminWorkflows = lazy(() => import("./pages/AdminWorkflows"));
const AdminForms = lazy(() => import("./pages/AdminForms"));
const AdminNotifications = lazy(() => import("./pages/AdminNotifications"));
const AdminDisciplinary = lazy(() => import("./pages/AdminDisciplinary"));
const AdminSafeguarding = lazy(() => import("./pages/AdminSafeguarding"));
const AdminFeedback = lazy(() => import("./pages/AdminFeedback"));
const AdminHelpdesk = lazy(() => import("./pages/AdminHelpdesk"));
const MemberGuide = lazy(() => import("./pages/MemberGuide"));
const AdminRegistry = lazy(() => import("./pages/AdminRegistry"));
const MemberHelp = lazy(() => import("./pages/MemberHelp"));
const MemberReportConcern = lazy(() => import("./pages/MemberReportConcern"));
const MemberFeedback = lazy(() => import("./pages/MemberFeedback"));
const MemberNotices = lazy(() => import("./pages/MemberNotices"));
const AdminMembers = lazy(() => import("./pages/AdminMembers"));
const AdminInventory = lazy(() => import("./pages/AdminInventory"));
const AdminTravel = lazy(() => import("./pages/AdminTravel"));
const AdminBulkImport = lazy(() => import("./pages/AdminBulkImport"));
const AdminCouncilMembers = lazy(() => import("./pages/AdminCouncilMembers"));
const AdminCouncilProfile = lazy(() => import("./pages/AdminCouncilProfile"));
const AdminNationalOfficials = lazy(() => import("./pages/AdminNationalOfficials"));
const AdminCouncils = lazy(() => import("./pages/AdminCouncils"));
const AdminAnalytics = lazy(() => import("./pages/AdminAnalytics"));
const AdminDelegation = lazy(() => import("./pages/AdminDelegation"));
const AdminNga = lazy(() => import("./pages/AdminNga"));
const AdminInstitutions = lazy(() => import("./pages/AdminInstitutions"));
const AdminPrivacy = lazy(() => import("./pages/AdminPrivacy"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const AdminConsent = lazy(() => import("./pages/AdminConsent"));
const AdminMfa = lazy(() => import("./pages/AdminMfa"));
const AdminImpersonation = lazy(() => import("./pages/AdminImpersonation"));
const AdminI18n = lazy(() => import("./pages/AdminI18n"));
const AdminErrorLog = lazy(() => import("./pages/AdminErrorLog"));
const AdminOps = lazy(() => import("./pages/AdminOps"));
const AdminAccessibility = lazy(() => import("./pages/AdminAccessibility"));
const AdminSaaS = lazy(() => import("./pages/AdminSaaS"));
const AdminPageBuilder = lazy(() => import("./pages/AdminPageBuilder"));
const AdminGoogleDrive = lazy(() => import("./pages/AdminGoogleDrive"));
const AdminBulkData = lazy(() => import("./pages/AdminBulkData"));
const AdminMemberInvites = lazy(() => import("./pages/AdminMemberInvites"));
const NgaPortal = lazy(() => import("./pages/NgaPortal"));
const MemberPlenary = lazy(() => import("./pages/MemberPlenary"));
const MemberProjects = lazy(() => import("./pages/MemberProjects"));
const MemberTraining = lazy(() => import("./pages/MemberTraining"));
const CoursePage = lazy(() => import("./pages/CoursePage"));
const MemberMeetings = lazy(() => import("./pages/MemberMeetings"));
const SetPassword = lazy(() => import("./pages/SetPassword"));
const VerifyCard = lazy(() => import("./pages/VerifyCard"));
const SSOCallback = lazy(() => import("./pages/SSOCallback"));

function Router() {
  return (
    <Switch>
      {/* Member Portal Routes */}
      <Route path="/" component={Home} />
      <Route path={"/login"} component={Login} />
      {/* Official Portal has its OWN sign-in pathway — members and officials
          never share a login form. Officials are provisioned by the Super
          Admin only; there is no sign-up anywhere. */}
      <Route path={"/official/login"} component={OfficialLogin} />
      <Route path={"/set-password"} component={SetPassword} />
      <Route path={"/verify"} component={VerifyCard} />
      <Route path="/privacy-policy" component={PrivacyPolicy} />
      <Route path="/privacy"><Redirect to="/privacy-policy" /></Route>
      {/* MSA-Pakistan has councils, not chapters; old links still lead somewhere. */}
      <Route path="/admin/chapters"><Redirect to="/admin/councils" replace /></Route>
      <Route path="/vote/:token" component={CouncilVote} />
      {/* SSO Callback from WordPress */}
      <Route path={"/sso/callback"} component={SSOCallback} />

      {/* NGA Portal — public landing when inactive, dashboard when active */}
      <Route path="/nga" component={NgaPortal} />
      <Route path="/nga/delegations">
        <MemberLayout><NgaPortal /></MemberLayout>
      </Route>
      <Route path="/nga/agenda">
        <MemberLayout><NgaPortal /></MemberLayout>
      </Route>
      <Route path="/nga/roll-call">
        <MemberLayout><NgaPortal /></MemberLayout>
      </Route>
      <Route path="/nga/plenary">
        <MemberLayout><MemberPlenary /></MemberLayout>
      </Route>
      <Route path="/nga/decisions">
        <MemberLayout><NgaPortal /></MemberLayout>
      </Route>

      {/* Member Routes (shared sidebar shell) — public visitors only get the
          landing page, sign in, set-password and the membership form */}
      <Route path={"/join"} component={MembershipForm} />
      <Route path={"/membership"} component={MembershipForm} />
      <Route path={"/recruitment/apply"} component={MembershipForm} />
      <Route path={"/membership/submitted"} component={MembershipSubmitted} />

      <Route path={"/dashboard"}>
        <MemberLayout>
          <MemberDashboard />
        </MemberLayout>
      </Route>
      <Route path={"/my-position"}>
        <MemberLayout>
          <DeparturesPage />
        </MemberLayout>
      </Route>
      <Route path={"/opportunities"}>
        <MemberLayout>
          <Opportunities />
        </MemberLayout>
      </Route>
      <Route path={"/voting"}>
        <MemberLayout>
          <Voting />
        </MemberLayout>
      </Route>
      <Route path={"/cv-maker"}>
        <MemberLayout>
          <CVMaker />
        </MemberLayout>
      </Route>
      <Route path={"/directory"}>
        <MemberLayout>
          <MemberDirectory />
        </MemberLayout>
      </Route>
      {["/documents", "/my-record", "/official-letters"].map((p) => <Route key={p} path={p}><Redirect to="/my-achievements" replace /></Route>)}
      <Route path={"/my-achievements"}>
        <MemberLayout>
          <MyAchievements />
        </MemberLayout>
      </Route>
      <Route path={"/activities"}>
        <MemberLayout>
          <MemberActivities />
        </MemberLayout>
      </Route>
      <Route path={"/events"}>
        <MemberLayout>
          <MemberEvents />
        </MemberLayout>
      </Route>
      <Route path={"/plenary-slides"}>
        <MemberLayout>
          <div className="px-4 py-6 sm:px-6"><PlenaryPresentation /></div>
        </MemberLayout>
      </Route>
      <Route path={"/elections"}><Redirect to="/nga/elections" replace /></Route>
      <Route path={"/elections/:id"}>{(p) => <Redirect to={`/nga/elections/${p.id}`} replace />}</Route>
      <Route path={"/nga/elections"}>
        <MemberLayout>
          <Elections />
        </MemberLayout>
      </Route>
      <Route path={"/nga/elections/:id"}>
        <MemberLayout>
          <Election />
        </MemberLayout>
      </Route>
      <Route path={"/projects"}>
        <MemberLayout>
          <MemberProjects />
        </MemberLayout>
      </Route>
      <Route path={"/training"}>
        <MemberLayout>
          <MemberTraining />
        </MemberLayout>
      </Route>
      <Route path={"/training/:id/:lesson?"}>
        <MemberLayout>
          <CoursePage />
        </MemberLayout>
      </Route>
      <Route path={"/meetings"}>
        <MemberLayout>
          <MemberMeetings />
        </MemberLayout>
      </Route>
      <Route path={"/plenary"}>
        <MemberLayout>
          <MemberPlenary />
        </MemberLayout>
      </Route>
      <Route path={"/nef-nrf"}><Redirect to="/nef" replace /></Route>
      <Route path={"/nef"}>
        <MemberLayout>
          <Nef />
        </MemberLayout>
      </Route>
      <Route path={"/nrf"}>
        <MemberLayout>
          <Nrf />
        </MemberLayout>
      </Route>
      <Route path={"/finance"}>
        <MemberLayout>
          <MemberFinance />
        </MemberLayout>
      </Route>
      <Route path={"/communications"}>
        <MemberLayout>
          <MemberCommunications />
        </MemberLayout>
      </Route>
      <Route path={"/notices"}>
        <MemberLayout>
          <MemberNotices />
        </MemberLayout>
      </Route>
      <Route path={"/feedback"}>
        <MemberLayout>
          <MemberFeedback />
        </MemberLayout>
      </Route>
      <Route path={"/guide"}>
        <MemberLayout>
          <MemberGuide />
        </MemberLayout>
      </Route>
      <Route path={"/help"}>
        <MemberLayout>
          <MemberHelp />
        </MemberLayout>
      </Route>
      <Route path={"/report-concern"}>
        <MemberLayout>
          <MemberReportConcern />
        </MemberLayout>
      </Route>
      <Route path={"/settings"}>
        <MemberLayout>
          <SettingsPage />
        </MemberLayout>
      </Route>
      <Route path={"/membership-letter"}>
        <MemberLayout>
          <MembershipLetter />
        </MemberLayout>
      </Route>
      <Route path={"/membership-card"}>
        <MemberLayout>
          <MembershipCardGenerator />
        </MemberLayout>
      </Route>

      {/* Official Portal Routes — a distinct shell from the member portal.
          The layout guards access: members are pushed to /dashboard and
          unauthenticated visitors to /official/login. */}
      <Route path={"/official"}>
        <OfficialLayout>
          <OfficialHome />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/dashboard"}>
        <OfficialLayout>
          <AdminDashboard />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/cards"}>
        <OfficialLayout>
          <AdminCardQueue />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/letter"}>
        <OfficialLayout>
          <AdminLetter />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/members"}>
        <OfficialLayout>
          <AdminMembers />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/membership-applications"}>
        <OfficialLayout>
          <AdminMembershipApplications />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/config"}>
        <OfficialLayout>
          <AdminConfig />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/module-permissions"}>
        <OfficialLayout>
          <AdminModulePermissions />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/feature-flags"}>
        <OfficialLayout>
          <AdminFeatureFlags />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/audit"}>
        <OfficialLayout>
          <AdminAudit />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/lifecycle"}>
        <OfficialLayout>
          <AdminLifecycle />
        </OfficialLayout>
      </Route>
      {/* Super Admin only (server-enforced too). */}
      <Route path={"/admin/officials"}>
        <OfficialLayout>
          <OfficialsManagement />
        </OfficialLayout>
      </Route>
      <Route path={"/governance"} component={PublicBylaws} />
      <Route path={"/nga/observer"} component={ObserverForm} />
      <Route path={"/nga/register"}>
        <MemberLayout>
          <MemberAssembly />
        </MemberLayout>
      </Route>
      <Route path={"/admin/publications"}>
        <OfficialLayout>
          <Publications />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/assembly"}>
        <OfficialLayout>
          <Assembly />
        </OfficialLayout>
      </Route>
      <Route path={"/bylaws"}>
        <MemberLayout>
          <Bylaws />
        </MemberLayout>
      </Route>
      <Route path={"/admin/funding"}>
        <OfficialLayout>
          <FundingPage />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/council-work"}>
        <OfficialLayout>
          <CouncilWork />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/reports"}>
        <OfficialLayout>
          <ReportsPage />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/bylaws"}>
        <OfficialLayout>
          <Bylaws />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/modules"}>
        <OfficialLayout>
          <AdminModules />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/governance"}>
        <OfficialLayout>
          <AdminGovernanceDashboard />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/governance-config"}>
        <OfficialLayout>
          <AdminGovernanceConfig />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/activities/:id/certificates"}>
        <OfficialLayout>
          <AdminCertificates />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/certificate-design"}>
        <OfficialLayout>
          <AdminCertificateDesign />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/departures"}>
        <OfficialLayout>
          <DeparturesPage />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/registry"}>
        <OfficialLayout>
          <AdminRegistry />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/interviews"}>
        <OfficialLayout>
          <MyInterviews />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/opportunities"}>
        <OfficialLayout>
          <AdminOpportunities />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/activities/report"}>
        <OfficialLayout>
          <AdminActivityReport />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/activities"}>
        <OfficialLayout>
          <AdminActivities />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/events"}>
        <OfficialLayout>
          <AdminEvents />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/plenary-slides"}>
        <OfficialLayout>
          <PlenaryPresentation />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/elections"}><Redirect to="/admin/nga/elections" replace /></Route>
      <Route path={"/admin/elections/:id"}>{(p) => <Redirect to={`/admin/nga/elections/${p.id}`} replace />}</Route>
      <Route path={"/admin/nga/elections"}>
        <OfficialLayout>
          <AdminNga />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/nga/elections/:id"}>
        <OfficialLayout>
          <Election />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/finance"}>
        <OfficialLayout>
          <AdminFinance />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/documents"}>
        <OfficialLayout>
          <AdminDocuments />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/communications"}>
        <OfficialLayout>
          <AdminCommunications />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/plenary"}>
        <OfficialLayout>
          <AdminPlenary />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/nef-nrf"}><Redirect to="/admin/nef" replace /></Route>
      <Route path={"/admin/nef"}>
        <OfficialLayout>
          <Nef />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/nrf"}>
        <OfficialLayout>
          <Nrf />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/certificates"}>
        <OfficialLayout>
          <AdminCertificatesHome />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/partnerships"}>
        <OfficialLayout>
          <AdminPartnerships />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/projects"}>
        <OfficialLayout>
          <AdminProjects />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/training"}>
        <OfficialLayout>
          <AdminTraining />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/training/:id"}>
        <OfficialLayout>
          <AdminCourse />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/workflows"}>
        <OfficialLayout>
          <AdminWorkflows />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/forms"}>
        <OfficialLayout>
          <AdminForms />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/notifications"}>
        <OfficialLayout>
          <AdminNotifications />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/disciplinary"}>
        <OfficialLayout>
          <AdminDisciplinary />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/safeguarding"}>
        <OfficialLayout>
          <AdminSafeguarding />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/feedback"}>
        <OfficialLayout>
          <AdminFeedback />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/helpdesk"}>
        <OfficialLayout>
          <AdminHelpdesk />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/inventory"}>
        <OfficialLayout>
          <AdminInventory />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/travel"}>
        <OfficialLayout>
          <AdminTravel />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/council-members"}>
        <OfficialLayout>
          <AdminCouncilMembers />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/delegation"}>
        <OfficialLayout>
          <AdminDelegation />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/national-officials"}>
        <OfficialLayout>
          <AdminNationalOfficials />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/councils/:name"}>
        <OfficialLayout>
          <AdminCouncilProfile />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/councils"}>
        <OfficialLayout>
          <AdminCouncils />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/bulk-import"}>
        <OfficialLayout>
          <AdminBulkImport />
        </OfficialLayout>
      </Route>
      <Route path={"/admin/analytics"}>
        <OfficialLayout>
          <AdminAnalytics />
        </OfficialLayout>
      </Route>

      {/* Administration - New Pages */}
      <Route path="/admin/institutions">
        <OfficialLayout>
          <AdminInstitutions />
        </OfficialLayout>
      </Route>
      <Route path="/admin/privacy">
        <OfficialLayout>
          <AdminPrivacy />
        </OfficialLayout>
      </Route>
      <Route path="/admin/consent">
        <OfficialLayout>
          <AdminConsent />
        </OfficialLayout>
      </Route>
      <Route path="/admin/mfa">
        <OfficialLayout>
          <AdminMfa />
        </OfficialLayout>
      </Route>
      <Route path="/admin/impersonation">
        <OfficialLayout>
          <AdminImpersonation />
        </OfficialLayout>
      </Route>
      <Route path="/admin/i18n">
        <OfficialLayout>
          <AdminI18n />
        </OfficialLayout>
      </Route>
      <Route path="/admin/errors">
        <OfficialLayout>
          <AdminErrorLog />
        </OfficialLayout>
      </Route>
      <Route path="/admin/ops">
        <OfficialLayout>
          <AdminOps />
        </OfficialLayout>
      </Route>
      <Route path="/admin/accessibility">
        <OfficialLayout>
          <AdminAccessibility />
        </OfficialLayout>
      </Route>
      <Route path="/admin/saas">
        <OfficialLayout>
          <AdminSaaS />
        </OfficialLayout>
      </Route>

      {/* Page Builder, Drive, Bulk Data */}
      <Route path="/admin/page-builder">
        <OfficialLayout>
          <AdminPageBuilder />
        </OfficialLayout>
      </Route>
      <Route path="/admin/google-drive">
        <OfficialLayout>
          <AdminGoogleDrive />
        </OfficialLayout>
      </Route>
      <Route path="/admin/member-invites">
        <OfficialLayout>
          <AdminMemberInvites />
        </OfficialLayout>
      </Route>
      <Route path="/admin/bulk-data">
        <OfficialLayout>
          <AdminBulkData />
        </OfficialLayout>
      </Route>

      {/* NGA Admin Routes */}
      <Route path="/admin/nga">
        <OfficialLayout><AdminNga /></OfficialLayout>
      </Route>
      <Route path="/admin/nga/delegations">
        <OfficialLayout><AdminNga /></OfficialLayout>
      </Route>
      <Route path="/admin/nga/agenda">
        <OfficialLayout><AdminNga /></OfficialLayout>
      </Route>
      <Route path="/admin/nga/roll-call">
        <OfficialLayout><AdminNga /></OfficialLayout>
      </Route>
      <Route path="/admin/nga/ccc">
        <OfficialLayout><AdminCcc /></OfficialLayout>
      </Route>
      <Route path="/admin/nga/decisions">
        <OfficialLayout><AdminNga /></OfficialLayout>
      </Route>
      <Route path="/admin/nga/minutes">
        <OfficialLayout><AdminNga /></OfficialLayout>
      </Route>

      {/* 404 */}
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

/** A crash on one page clears when the user goes to another page. */
function RoutesWithRecovery() {
  const [location] = useLocation();
  return (
    <ErrorBoundary key={location}>
      <Suspense fallback={<PageLoading />}>
        <Router />
      </Suspense>
    </ErrorBoundary>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <RoutesWithRecovery />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
