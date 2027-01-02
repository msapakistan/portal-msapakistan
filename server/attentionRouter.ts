/**
 * "Needs your attention" for the Official Portal home: counts of work that is
 * waiting on officials, limited to what the signed-in official can act on.
 * Counts only, never names, so nothing confidential leaks to the home page.
 */
import { officialProcedure, router, userCanUseModule } from "./_core/trpc";
import * as memberAccounts from "./services/memberAccountService";
import * as helpdesk from "./services/helpdeskService";
import * as feedback from "./services/feedbackService";
import * as disciplinary from "./services/disciplinaryService";
import * as assets from "./services/assetsService";
import * as safeguarding from "./services/safeguardingService";
import { departuresWaiting } from "./departureRouter";
import { registrationsWaiting } from "./assemblyRouter";
import { proposalsWaiting } from "./bylawsRouter";
import { reportsWaiting } from "./reportRouter";
import { workWaiting } from "./councilWorkRouter";
import { fundingWaiting } from "./fundingRouter";
import { waitingFor } from "./services/registryService";
import { councilRecruitment, interviewsToScore } from "./opportunityRouter";
import { listOpportunities, waitingApplications } from "./services/opportunityService";
import { isModuleEnabled } from "./config/modulePermissionService";
import { canStartEdit, isCouncilBoard } from "@shared/councilAccess";
import { isNationalOfficial } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { acceptsApplications } from "@shared/opportunities";
import { letterTermFor } from "./services/letterDesignService";
import { councilFor, councilTest, listCouncils } from "./services/localCouncilService";
import { requestsWhere } from "./services/memberEditRequestService";
import { listNationalOfficials } from "./services/nationalOfficialService";
import { delegationOf, openAssembly } from "./services/ngaDelegationService";
import { officialAccess } from "./config/modulePermissionService";
import { electionsWaiting } from "./electionRouter";
import { formsWaiting } from "./activityFormsRouter";
import * as db from "./db";

export type AttentionItem = {
  key: string;
  label: string;
  count: number;
  detail: string;
  path: string;
  urgent?: boolean;
};

export type HomeNumber = { label: string; value: number; path: string };

export const attentionRouter = router({
  /** A few numbers for the home page: a board's own council, or the whole association for national officials. */
  numbers: officialProcedure.query(({ ctx: { user } }): HomeNumber[] => {
    const council = isCouncilBoard(user) ? councilFor(user.localCouncil) : null;
    if (council) {
      const ours = councilTest(council.institute);
      const members = memberAccounts.membersWithCouncil().filter((m) => ours(m.localCouncil));
      const numbers = [
        { label: "Members in your council", value: members.length, path: "/admin/council-members" },
        { label: "Active members", value: members.filter((m) => m.status === "Active").length, path: "/admin/council-members" },
        { label: "Changes waiting for an answer", value: requestsWhere((r) => r.council === council.institute && (r.state === "member" || r.state === "office")).length, path: "/admin/council-members" },
      ];
      return openAssembly() ? [...numbers, { label: "Voting delegates sent", value: delegationOf(council.institute)?.userIds.length ?? 0, path: "/admin/delegation" }] : numbers;
    }
    if (!isNationalOfficial(user)) return [];
    const term = letterTermFor(new Date()).name.replace("/", "-"), today = pakistanDay(new Date());
    return [
      ...(officialAccess(user, "members").level !== "none" ? [{ label: "Active members", value: memberAccounts.membersWithCouncil().filter((m) => m.status === "Active").length, path: "/admin/members" }] : []),
      { label: "Local councils", value: listCouncils().length, path: "/admin/councils" },
      { label: `National officials, ${term}`, value: listNationalOfficials().filter((o) => o.term === term).length, path: "/admin/national-officials" },
      ...(isModuleEnabled("recruitment") && officialAccess(user, "recruitment").level !== "none" ? [{ label: "Open opportunities", value: listOpportunities().filter((o) => acceptsApplications(o, today)).length, path: "/admin/opportunities" }] : []),
    ];
  }),
  list: officialProcedure.query(async ({ ctx }) => {
    const user = ctx.user;
    const items: AttentionItem[] = [];
    const add = (item: AttentionItem) => {
      if (item.count > 0) items.push(item);
    };
    add({ key: "signatures", label: "Documents to sign", count: waitingFor(user.id).length, detail: "Letters or MOUs waiting for your signature", path: "/admin/registry" });
    const own = memberAccounts.findUserById(user.id);
    if (own) add({ key: "departures", label: "Resignations and removals", count: departuresWaiting(own), detail: "Cases waiting for your answer, decision or vote", path: "/admin/departures", urgent: true });
    add({ key: "assembly", label: "Assembly registrations", count: registrationsWaiting(user.id), detail: "People waiting to be accepted for the NGA or SGA", path: "/admin/assembly" });
    add({ key: "bylaws", label: "Bylaw change proposals", count: proposalsWaiting(user.id), detail: "Another council asks yours to propose a change together", path: "/admin/bylaws?tab=changes" });
    add({ key: "funding", label: "Funding requests", count: fundingWaiting(user.id), detail: "Waiting for your decision, payment or receipts", path: "/admin/funding" });
    const reports = reportsWaiting(user.id);
    add({ key: "reports", label: "Reports to hand in", count: reports.count, detail: reports.late ? `${reports.late} overdue under the bylaws` : "Reports the bylaws ask you for", path: "/admin/reports", urgent: reports.late > 0 });
    const work = workWaiting(user.id);
    add({ key: "council-work", label: "Work to do for your council", count: work.count, detail: work.late ? `${work.late} overdue` : "Due in the next two weeks", path: "/admin/council-work", urgent: work.late > 0 });

    if (userCanUseModule(user, "card-queue") || userCanUseModule(user, "cards")) {
      const pending = memberAccounts.listPendingCardApprovals().length;
      add({ key: "cards", label: "Card approvals", count: pending, detail: "Signatures or re-issues waiting for approval", path: "/admin/cards" });
    }
    if (userCanUseModule(user, "members")) {
      try {
        const apps = await db.listMembershipApplications({ status: "pending", limit: 500 });
        add({ key: "applications", label: "Membership applications", count: apps.length, detail: "New applications to review", path: "/admin/membership-applications" });
      } catch {
        // The applications table needs the database; skip the count without it.
      }
      const h = helpdesk.helpdeskStats();
      add({
        key: "helpdesk",
        label: "Help requests",
        count: h.open + h.in_progress,
        detail: h.overdue > 0 ? `${h.overdue} past the reply deadline` : "Open member requests",
        path: "/admin/helpdesk",
        urgent: h.overdue > 0,
      });
      const f = feedback.feedbackStats();
      add({ key: "feedback", label: "Feedback", count: f.open, detail: "New or acknowledged feedback to act on", path: "/admin/feedback" });
    }
    const actor = user as unknown as disciplinary.Actor;
    if (disciplinary.canManageCases(actor)) {
      const d = disciplinary.caseStats(actor);
      add({ key: "disciplinary", label: "Disciplinary cases", count: d.open, detail: "Open cases (confidential)", path: "/admin/disciplinary" });
    }
    const sgActor = user as unknown as safeguarding.Actor;
    if (safeguarding.isHandler(sgActor)) {
      const s = safeguarding.reportStats(sgActor);
      add({
        key: "safeguarding",
        label: "Safeguarding reports",
        count: s.newReports + s.awaitingDecision,
        detail: s.urgentOpen > 0 ? `${s.urgentOpen} marked urgent` : "New reports, or findings waiting for a decision",
        path: "/admin/safeguarding",
        urgent: s.urgentOpen > 0,
      });
    } else if (safeguarding.isCoccMember(sgActor)) {
      const s = safeguarding.reportStats(sgActor);
      add({ key: "safeguarding", label: "COCC investigations", count: s.withCocc, detail: "Reports transferred to the committee", path: "/admin/safeguarding" });
    }
    if (isModuleEnabled("recruitment")) add({ key: "interviews", label: "Interviews to score", count: interviewsToScore(user.id), detail: "Give your scores so that the decision can be made", path: "/admin/interviews" });
    if (isModuleEnabled("recruitment") && canStartEdit(user)) {
      const own = councilFor(user.localCouncil), r = own ? councilRecruitment(own.institute, user) : { free: 0, endorse: 0 };
      add({ key: "vacancies", label: "Free positions in your council", count: r.free, detail: "Ask members to apply under Opportunities", path: "/admin/council-members?tab=applicants" });
      add({ key: "endorsements", label: "Applicants to endorse", count: r.endorse, detail: "Members of your council who applied for a position", path: "/admin/council-members?tab=applicants" });
    }
    if (isModuleEnabled("recruitment") && userCanUseModule(user, "recruitment")) {
      add({ key: "opportunities", label: "Applications for opportunities", count: waitingApplications(), detail: "New applications and answers to read", path: "/admin/opportunities" });
    }
    if (userCanUseModule(user, "finance")) {
      const t = assets.travelStats();
      add({ key: "travel", label: "Travel requests", count: t.submitted, detail: "Waiting for a decision", path: "/admin/travel" });
    }
    if (isModuleEnabled("elections")) electionsWaiting(user as Parameters<typeof electionsWaiting>[0]).forEach(add);
    (await formsWaiting(user)).forEach(add);
    return items;
  }),
});
