/** Error log for the super admin, plus the public endpoint browsers report to. */
import express, { type Express } from "express";
import { z } from "zod";
import { checkRateLimit, rateLimitKey } from "./_core/rateLimit";
import { router, superAdminProcedure } from "./_core/trpc";
import { generateCorrelationId, logAuditEvent } from "./config/auditService";
import * as errorLog from "./services/errorLogService";

export const adminErrorLogRouter = router({
  list: superAdminProcedure.query(() => ({
    entries: errorLog.listErrors(),
    settings: errorLog.settingsCheck(),
    node: process.version,
    uptimeSeconds: Math.floor(process.uptime()),
  })),
  clear: superAdminProcedure.mutation(({ ctx }) => {
    const removed = errorLog.listErrors().length;
    errorLog.clearErrors();
    void logAuditEvent({
      userId: ctx.user?.id,
      actorEmail: ctx.user?.email ?? undefined,
      action: "errorlog.cleared",
      category: "system",
      entityType: "error_log",
      ipAddress: ctx.req.socket?.remoteAddress,
      correlationId: generateCorrelationId(),
      metadata: { removed } as never,
    });
    return { removed };
  }),
});

const report = z.object({
  page: z.string().max(300),
  message: z.string().min(1).max(1000),
  detail: z.string().max(6000).optional(),
});

/** Must be registered before the app-wide 30mb body parser. */
export function registerClientErrorRoute(app: Express): void {
  app.post("/api/client-errors", express.json({ limit: "16kb" }), (req, res) => {
    // Behind a proxy all visitors share one key, so this is a site-wide cap.
    const limit = checkRateLimit(`client-errors:${rateLimitKey(req)}`, 120, 15 * 60 * 1000);
    const parsed = limit.allowed ? report.safeParse(req.body) : null;
    if (parsed?.success) {
      const { page, message, detail } = parsed.data;
      errorLog.recordError({ source: "browser", where: page, message, detail });
    }
    res.status(204).end();
  });
}
