/**
 * tRPC routes for the CCC module (Constitution Credential Committee, NGA
 * sessions, plenary voting). Official routes need the "nga" module; the two
 * ballot routes are public and use the council's link token as the credential.
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { officialModuleProcedure, rateLimitedProcedure, router } from "./_core/trpc";
import { ENV } from "./_core/env";
import * as ccc from "./config/cccEngine";
import * as ai from "./config/cccAi";
import { logAuditEvent, generateCorrelationId } from "./config/auditService";
import { archiveCommittee } from "./services/assemblyCallService";
import * as delegations from "./services/ngaDelegationService";
import { electionsOf, openRound } from "./services/electionService";
import { councilName, listCouncils } from "./services/localCouncilService";
import { findUserById } from "./services/memberAccountService";
import { withStandardAgenda } from "./plenarySlidesRouter";
import { queueEmail } from "./services/emailService";
import { delegationRulesSchema } from "@shared/ngaDelegation";
import { MAJORITIES, electionCheck, groupRoster, type MajorityType } from "@shared/ccc/voteRules";

const nga = officialModuleProcedure("nga");
const majority = z.enum(MAJORITIES.map((m) => m.value) as [MajorityType, ...MajorityType[]]);

/** Run an engine call and turn its errors into tRPC errors. */
async function call<T>(fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ccc.CccError) {
      throw new TRPCError({ code: err.code, message: err.message });
    }
    if (err instanceof ai.CccAiError) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: err.message });
    }
    throw err;
  }
}

type Ctx = { user?: { id: number; email?: string | null } | null; req: { socket?: { remoteAddress?: string } } };
function audit(ctx: Ctx, action: string, entityType: string, entityId?: number, metadata?: unknown) {
  void logAuditEvent({
    userId: ctx.user?.id,
    actorEmail: ctx.user?.email ?? undefined,
    action,
    category: "governance",
    entityType,
    entityId,
    ipAddress: ctx.req.socket?.remoteAddress,
    correlationId: generateCorrelationId(),
    ...(metadata ? { metadata } : {}),
  } as Parameters<typeof logAuditEvent>[0]);
}

function votingUrl(origin: string | undefined, token: string) {
  const base = (ENV.portalBaseUrl || origin || "").replace(/\/$/, "");
  return `${base}/vote/${token}`;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const cccRouter = router({
  overview: nga.query(() => {
    const session = ccc.currentSession();
    return {
      aiEnabled: ai.cccAiEnabled(),
      activeBylaw: ccc.getActiveBylaw(),
      sessions: ccc.listSessions(),
      session,
      roster: session ? ccc.listRoster(session.id) : [],
      access: session ? ccc.listAccess(session.id) : [],
      electionLimits: delegations.electionLimits(),
      votingRights: session ? ccc.votingRights(session.id) : 0,
    };
  }),

  // ── Delegations sent by council Presidents ──
  delegations: router({
    list: nga.query(() => {
      const session = delegations.openAssembly();
      const sent = new Map(delegations.allDelegations().map((d) => [d.council, d]));
      return {
        rules: delegations.delegationRules(),
        councils: listCouncils().flatMap((c) => {
          const type = delegations.councilType(c);
          const d = sent.get(c.institute);
          if (!session || (!type && !d)) return [];
          const counted = d && type ? delegations.countedDelegates(d, type) : null;
          return [{
            name: councilName(c), short: c.short, type, limit: type ? delegations.delegationRules().limits[type] : null,
            hasLink: Boolean(delegations.councilLink(c.institute, session.id)), sentAt: d?.sentAt ?? null, sentBy: d?.sentBy ?? null,
            plenaryEmail: findUserById(d?.plenaryUserId ?? 0)?.email ?? "",
            delegates: (d?.userIds ?? []).map((id) => ({ id, name: findUserById(id)?.name ?? "Removed account", membershipId: findUserById(id)?.membershipId ?? null, plenary: id === counted?.plenary, counts: Boolean(counted?.delegates.includes(id)) })),
          }];
        }),
      };
    }),
    saveRules: nga.input(delegationRulesSchema).mutation(({ ctx, input }) => {
      const before = delegations.delegationRules();
      delegations.saveDelegationRules(input);
      audit(ctx, "ccc.delegation_rules", "nga_delegation_rules", undefined, { before, after: input });
    }),
  }),

  // ── Bylaws library ──
  bylaws: router({
    list: nga.query(() => ccc.listBylaws().map(({ textContent, ...rest }) => ({ ...rest, length: textContent.length }))),
    get: nga.input(z.object({ id: z.number() })).query(({ input }) => call(() => ccc.getBylaw(input.id))),
    create: nga
      .input(
        z.object({
          kind: z.enum(["nga", "sga"]).optional(),
          title: z.string().min(1).max(200),
          edition: z.string().max(100).optional(),
          notes: z.string().max(2000).optional(),
          fileName: z.string().max(200).optional(),
          text: z.string().min(1).max(2_000_000),
        })
      )
      .mutation(({ ctx, input }) =>
        call(() => {
          const doc = ccc.createBylaw(input, ctx.user?.id ?? null);
          audit(ctx, "ccc.bylaw_create", "bylaw", doc.id, { title: doc.title, edition: doc.edition });
          return { id: doc.id };
        })
      ),
    setActive: nga.input(z.object({ id: z.number() })).mutation(({ ctx, input }) =>
      call(() => {
        const doc = ccc.setActiveBylaw(input.id);
        audit(ctx, "ccc.bylaw_activate", "bylaw", doc.id);
        return { id: doc.id };
      })
    ),
    delete: nga.input(z.object({ id: z.number() })).mutation(({ ctx, input }) =>
      call(() => {
        const doc = ccc.deleteBylaw(input.id);
        audit(ctx, "ccc.bylaw_delete", "bylaw", doc.id, { title: doc.title });
        return { success: true };
      })
    ),
    aiIndex: nga.input(z.object({ id: z.number() })).mutation(({ input }) =>
      call(async () => {
        const doc = ccc.getBylaw(input.id);
        const structure = await ai.indexBylaws(doc);
        ccc.setBylawStructure(doc.id, structure);
        return structure;
      })
    ),
    ask: nga.input(z.object({ question: z.string().min(3).max(2000) })).mutation(({ input }) =>
      call(() => {
        const doc = ccc.getActiveBylaw();
        if (!doc) throw new ccc.CccError("Add a bylaws edition first.");
        return ai.askBylaws(doc, input.question);
      })
    ),
  }),

  // ── Validation of submissions ──
  validations: router({
    list: nga.query(() => ccc.listValidations()),
    run: nga
      .input(
        z.object({
          itemType: z.string().min(1).max(60),
          title: z.string().max(200).default(""),
          text: z.string().min(10).max(200_000),
          fileName: z.string().max(200).default(""),
        })
      )
      .mutation(({ ctx, input }) =>
        call(async () => {
          const bylaw = ccc.getActiveBylaw();
          if (!bylaw) throw new ccc.CccError("Add a bylaws edition first.");
          const result = await ai.validateSubmission({ bylaw, ...input });
          const record = ccc.saveValidation({
            itemType: input.itemType,
            title: input.title,
            inputText: input.text,
            inputFileName: input.fileName,
            bylawId: bylaw.id,
            bylawTitle: ccc.bylawLabel(bylaw),
            verdict: result.verdict,
            summary: result.summary,
            checks: result.checks,
            createdBy: ctx.user?.id ?? null,
          });
          audit(ctx, "ccc.validation", "validation", record.id, { verdict: record.verdict });
          return record;
        })
      ),
  }),

  // ── NGA session ──
  session: router({
    schedule: nga
      .input(
        z.object({
          kind: z.enum(["nga", "sga"]).optional(),
          title: z.string().min(1).max(200),
          edition: z.string().max(100).optional(),
          venue: z.string().max(200).optional(),
          scheduledFor: z.string().max(40).optional(),
        })
      )
      .mutation(({ ctx, input }) =>
        call(() => {
          const s = ccc.scheduleSession(input);
          audit(ctx, "ccc.session_schedule", "nga_session", s.id);
          return s;
        })
      ),
    start: nga.input(z.object({ id: z.number() })).mutation(({ ctx, input }) =>
      call(() => {
        const s = ccc.startSession(input.id);
        audit(ctx, "ccc.session_start", "nga_session", s.id);
        return s;
      })
    ),
    conclude: nga.input(z.object({ id: z.number() })).mutation(({ ctx, input }) =>
      call(() => {
        if (electionsOf(input.id).some((e) => e.items.some(openRound))) throw new TRPCError({ code: "CONFLICT", message: "A ballot of this assembly is still open. Close it under Elections first." });
        const s = ccc.concludeSession(input.id, ctx.user?.id ?? null);
        archiveCommittee(s.id);
        audit(ctx, "ccc.session_conclude", "nga_session", s.id);
        return s;
      })
    ),
    saveMinutes: nga.input(z.object({ id: z.number(), minutes: z.string().max(500_000) })).mutation(({ ctx, input }) =>
      call(() => {
        const s = ccc.saveMinutes(input.id, input.minutes);
        audit(ctx, "ccc.minutes_save", "nga_session", s.id);
        return { minutesUpdatedAt: s.minutesUpdatedAt };
      })
    ),
    draftMinutes: nga.input(z.object({ id: z.number(), useAi: z.boolean().default(true) })).mutation(({ input }) =>
      call(async () => {
        if (!input.useAi || !ai.cccAiEnabled()) {
          return { markdown: ccc.templateMinutes(input.id), ai: false };
        }
        const markdown = await ai.draftMinutes(ccc.templateMinutes(input.id), ccc.getActiveBylaw());
        return { markdown, ai: true };
      })
    ),
  }),

  // ── Voter roster ──
  agenda: router({
    list: nga.input(z.object({ sessionId: z.number() })).query(({ input }) => call(() => ccc.listAgenda(input.sessionId))),
    standard: nga.input(z.object({ sessionId: z.number() })).mutation(({ ctx, input }) =>
      call(() => {
        withStandardAgenda(input.sessionId);
        audit(ctx, "ccc.agenda.standard", "nga_session", input.sessionId);
      })
    ),
    add: nga
      .input(z.object({ sessionId: z.number(), title: z.string().min(1).max(300), kind: z.string().max(50).optional(), minutesAllotted: z.number().int().min(0).max(1440).optional() }))
      .mutation(({ ctx, input }) =>
        call(() => {
          const item = ccc.addAgendaItem(input);
          audit(ctx, "ccc.agenda.add", "nga_agenda_item", item.id, { title: item.title });
          return item;
        })
      ),
    setStatus: nga
      .input(z.object({ id: z.number(), status: z.enum(["pending", "current", "done", "deferred"]) }))
      .mutation(({ ctx, input }) =>
        call(() => {
          const item = ccc.setAgendaStatus(input.id, input.status);
          audit(ctx, "ccc.agenda.status", "nga_agenda_item", item.id, { status: item.status });
          return item;
        })
      ),
    move: nga.input(z.object({ id: z.number(), direction: z.enum(["up", "down"]) })).mutation(({ input }) => call(() => ccc.moveAgendaItem(input.id, input.direction))),
    remove: nga.input(z.object({ id: z.number() })).mutation(({ ctx, input }) =>
      call(() => {
        ccc.removeAgendaItem(input.id);
        audit(ctx, "ccc.agenda.remove", "nga_agenda_item", input.id);
      })
    ),
  }),

  rollCall: router({
    get: nga.input(z.object({ sessionId: z.number() })).query(({ input }) => call(() => ccc.rollCall(input.sessionId))),
    mark: nga
      .input(z.object({ sessionId: z.number(), lcName: z.string().min(1).max(200), present: z.boolean() }))
      .mutation(({ ctx, input }) =>
        call(() => {
          ccc.markAttendance(input.sessionId, input.lcName, input.present);
          audit(ctx, "ccc.rollcall.mark", "nga_session", input.sessionId, { lcName: input.lcName, present: input.present });
        })
      ),
  }),

  roster: router({
    file: nga
      .input(
        z.object({
          sessionId: z.number(),
          lcName: z.string().min(1).max(120),
          lcType: z.string().min(1).max(60),
          lines: z.string().min(1).max(10_000),
        })
      )
      .mutation(({ ctx, input }) =>
        call(() => {
          const r = ccc.fileRoster({ ...input, limit: delegations.electionLimits()[input.lcType as never] });
          audit(ctx, "ccc.roster_file", "nga_session", input.sessionId, { lc: input.lcName, ...r });
          return r;
        })
      ),
    remove: nga.input(z.object({ id: z.number() })).mutation(({ input }) =>
      call(() => {
        ccc.removeRosterEntry(input.id);
        return { success: true };
      })
    ),
  }),

  // ── Plenary voting links ──
  access: router({
    add: nga
      .input(z.object({ sessionId: z.number(), lcName: z.string().min(1).max(120), lcEmail: z.string().email().or(z.literal("")) }))
      .mutation(({ ctx, input }) =>
        call(() => {
          const row = ccc.addCouncilAccess(input);
          audit(ctx, "ccc.link_create", "lc_access", row.id, { lc: row.lcName });
          return { ...row, url: votingUrl(ctx.req.headers?.origin as string | undefined, row.token) };
        })
      ),
    revoke: nga.input(z.object({ id: z.number() })).mutation(({ ctx, input }) =>
      call(() => {
        const row = ccc.revokeAccess(input.id);
        audit(ctx, "ccc.link_revoke", "lc_access", row.id, { lc: row.lcName });
        return { success: true };
      })
    ),
    link: nga.input(z.object({ id: z.number() })).query(({ ctx, input }) =>
      call(() => {
        const row = ccc.getAccess(input.id);
        return { url: votingUrl(ctx.req.headers?.origin as string | undefined, row.token) };
      })
    ),
    email: nga.input(z.object({ id: z.number() })).mutation(({ ctx, input }) =>
      call(async () => {
        const row = ccc.getAccess(input.id);
        if (row.status === "revoked") throw new ccc.CccError("This link is revoked.");
        if (!row.lcEmail) throw new ccc.CccError("Add the council's email address first.");
        const session = ccc.getSession(row.sessionId);
        const url = votingUrl(ctx.req.headers?.origin as string | undefined, row.token);
        await queueEmail({
          recipientEmail: row.lcEmail,
          subject: `${session.title}: plenary voting link for ${row.lcName}`,
          emailType: "ccc_voting_link",
          htmlBody: `<p>Dear ${escapeHtml(row.lcName)},</p>
<p>This is your council's voting link for <strong>${escapeHtml(session.title)}</strong>. Your council casts one vote on each plenary motion. Open it when the chair calls a vote:</p>
<p><a href="${url}">${url}</a></p>
<p>Keep this link private: anyone who has it can vote for your council. Ask the CCC for a new link if it is lost.</p>`,
        });
        ccc.markLinkSent(row.id);
        audit(ctx, "ccc.link_email", "lc_access", row.id, { lc: row.lcName });
        return { success: true };
      })
    ),
  }),

  // ── Motions ──
  motions: router({
    list: nga.input(z.object({ sessionId: z.number() })).query(({ input }) =>
      call(() =>
        ccc.listMotions(input.sessionId).map((m) => {
          const t = ccc.tallyMotion(m.id);
          return {
            ...m,
            votesFor: t.votesFor,
            votesAgainst: t.votesAgainst,
            abstentions: t.abstentions,
            totalRights: t.totalRights,
            voted: t.ballots.map((b) => b.lcName),
            outcome: t.check.outcome,
            summary: t.check.summary,
            checks: t.check.checks,
          };
        })
      )
    ),
    open: nga
      .input(z.object({ sessionId: z.number(), title: z.string().min(1).max(300), text: z.string().max(5000).optional(), majorityType: majority }))
      .mutation(({ ctx, input }) =>
        call(() => {
          const m = ccc.openMotion(input);
          audit(ctx, "ccc.motion_open", "motion", m.id, { title: m.title });
          return m;
        })
      ),
    close: nga.input(z.object({ id: z.number() })).mutation(({ ctx, input }) =>
      call(() => {
        const record = ccc.closeMotion(input.id, ctx.user?.id ?? null);
        audit(ctx, "ccc.motion_close", "motion", input.id, { outcome: record.outcome });
        return record;
      })
    ),
  }),

  // ── Saved vote records (elections and offline plenary tallies) ──
  votes: router({
    list: nga.input(z.object({ kind: z.enum(["election", "plenary"]).optional() }).optional()).query(({ input }) =>
      ccc.listVoteRecords(input?.kind)
    ),
    saveElection: nga
      .input(
        z.object({
          sessionId: z.number().nullable(),
          position: z.string().min(1).max(120),
          panel: z.array(z.object({ name: z.string().max(120), type: z.string().max(60), delegates: z.number().min(0).max(100) })).max(500),
          candidates: z.array(z.object({ name: z.string().max(120), votes: z.number().min(0) })).min(1).max(50),
        })
      )
      .mutation(({ ctx, input }) =>
        call(() => {
          const r = electionCheck({ panel: input.panel, candidates: input.candidates, limits: delegations.electionLimits() });
          const bylaw = ccc.getActiveBylaw();
          const record = ccc.saveVoteRecord(
            {
              kind: "election",
              sessionId: input.sessionId,
              title: input.position,
              position: input.position,
              panel: r.rows,
              candidates: input.candidates,
              totalVotingRights: r.total,
              present: 0,
              votesFor: 0,
              votesAgainst: 0,
              abstentions: 0,
              majorityType: "absolute",
              outcome: r.outcome,
              summary: r.summary,
              bylawTitle: bylaw ? ccc.bylawLabel(bylaw) : "",
              checks: r.checks,
            },
            ctx.user?.id ?? null
          );
          audit(ctx, "ccc.election_record", "vote_record", record.id, { position: input.position, outcome: record.outcome });
          return record;
        })
      ),
    panelFromRoster: nga.input(z.object({ sessionId: z.number() })).query(({ input }) =>
      groupRoster(ccc.listRoster(input.sessionId))
    ),
  }),

  // ── Public ballot (link token is the credential) ──
  ballot: router({
    context: rateLimitedProcedure(60, 60_000)
      .input(z.object({ token: z.string().min(20).max(100) }))
      .query(({ input }) => ccc.getBallotContext(input.token)),
    cast: rateLimitedProcedure(20, 60_000)
      .input(z.object({ token: z.string().min(20).max(100), vote: z.enum(["for", "against", "abstain"]) }))
      .mutation(({ input }) => ccc.castBallot(input.token, input.vote)),
  }),
});
