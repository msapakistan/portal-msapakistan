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
import { waitingApplications } from "./services/opportunityService";
import { isModuleEnabled } from "./config/modulePermissionService";
import * as db from "./db";

export type AttentionItem = {
  key: string;
  label: string;
  count: number;
  detail: string;
  path: string;
  urgent?: boolean;
};

export const attentionRouter = router({
  list: officialProcedure.query(async ({ ctx }) => {
    const user = ctx.user;
    const items: AttentionItem[] = [];
    const add = (item: AttentionItem) => {
      if (item.count > 0) items.push(item);
    };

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
    if (isModuleEnabled("recruitment") && userCanUseModule(user, "recruitment")) {
      add({ key: "opportunities", label: "Applications for opportunities", count: waitingApplications(), detail: "New applications to read", path: "/admin/opportunities" });
    }
    if (userCanUseModule(user, "finance")) {
      const t = assets.travelStats();
      add({ key: "travel", label: "Travel requests", count: t.submitted, detail: "Waiting for a decision", path: "/admin/travel" });
    }
    return items;
  }),
});
