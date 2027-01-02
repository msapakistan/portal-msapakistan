import "./dotenv";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import {
  registerErrorHandler,
  registerSecurityMiddleware,
} from "./securityMiddleware";
import { serveStatic, setupVite } from "./vite";
import { ENV } from "./env";
import { TRPCError } from "@trpc/server";
import { sdk } from "./sdk";
import { checkRateLimit, rateLimitKey } from "./rateLimit";
import { childLogger } from "./logger";
import { seedMockData, getMockDataStats } from "../config/mockDataSeeder";
import { googleDriveEngine } from "../config/googleDriveEngine";
import { documentUploadEngine } from "../config/documentUploadEngine";
import { registerHealthRoutes, markReady } from "./health";
import { registerClientErrorRoute } from "../errorLogRouter";
import { recordError } from "../services/errorLogService";
import { loadPersistedState, saveOnShutdown } from "./persistence";

const log = childLogger("Server");
import { buildMemberCard } from "../services/memberAccountService";
import {
  generatePremiumMembershipCardPdf,
  LetterUnavailableError,
} from "../services/documentService";
import { memberOfBoard } from "../councilMembersRouter";
import { drawCertificate, findCertificate } from "../services/certificateService";
import { checkCertificate } from "../activityCertificatesRouter";
import { drawCourseCertificate, findCourseCertificate } from "../services/trainingService";
import { certificateDay } from "@shared/training";
import { registerTrainingVideo } from "../services/trainingVideo";
import { mayWatch } from "../trainingRouter";
import { registerCertificateExport } from "../certificateExport";
import { logAuditForUser } from "../config/auditService";
import { generateMembershipLetterPdf } from "../services/letterPdf";
import {
  initEmailBranding,
  isSmtpConfigured,
  processPendingEmails,
} from "../services/emailService";
import { sendNextInvitations } from "../services/memberInvitationService";
import { settle } from "../departureRouter";
import { sendRecruitmentMessages } from "../services/recruitmentMessages";
import { sendNextNoticeEmails } from "../services/memberNoticeService";

/**
 * Drains the email queue every minute (first pass shortly after boot).
 * The in-flight guard prevents overlapping runs when a delivery is slow.
 */
function startEmailQueueProcessor() {
  const INTERVAL_MS = 60_000;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      settle();
      // A problem here must not hold back the other emails.
      try { sendRecruitmentMessages(); } catch (error) { log.error({ err: error }, "Recruitment messages error"); }
      await sendNextInvitations();
      await sendNextNoticeEmails();
      await processPendingEmails();
    } catch (error) {
      log.error({ err: error }, "Email queue processor error");
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 5_000);
  setInterval(tick, INTERVAL_MS);
  log.info("Email queue processor started (every 60s)");
}

/** The person's own document, or a member's when they sit on that member's council board. Null when not allowed. */
function whoseDocument(user: NonNullable<Awaited<ReturnType<typeof sdk.authenticateRequest>>>, member: unknown, what: string): number | null {
  if (member === undefined) return user.id;
  const found = memberOfBoard(user, Number(member));
  if (!found) return null;
  void logAuditForUser(user, `member.${what}_opened_by_council`, { category: "member", entityType: "member", entityId: found.id });
  return found.id;
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Security headers, CORS guard and body-size cap. 30mb is the parsed-JSON
  // ceiling for a membership submission (photo 4mb + receipt 8mb + CNIC 8mb
  // base64 + form fields) and bounds memory use on every other endpoint.
  registerSecurityMiddleware(app);
  registerClientErrorRoute(app);
  app.use(express.json({ limit: "30mb" }));
  app.use(express.urlencoded({ limit: "30mb", extended: true }));
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  registerHealthRoutes(app);

  // Print-ready premium membership card PDF. Streamed straight from the
  // server (no object-storage dependency) so it works even before storage is
  // provisioned. Session-authenticated via the same httpOnly cookie as tRPC.
  app.get("/api/card-pdf", async (req, res) => {
    // PDF generation is CPU/memory heavy; cap per-IP regeneration. The
    // limiter keys on the socket address only (same as every tRPC procedure).
    const limit = checkRateLimit(rateLimitKey(req), 30, 15 * 60 * 1000);
    if (!limit.allowed) {
      res
        .status(429)
        .setHeader("Retry-After", String(Math.ceil((limit.retryAfterMs ?? 0) / 1000)))
        .send("Too many card downloads. Try again shortly.");
      return;
    }
    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      res.redirect(302, "/login");
      return;
    }
    try {
      const memberId = whoseDocument(user, req.query.member, "card");
      const card = memberId === null ? null : await buildMemberCard(memberId);
      if (!card) {
        res.status(404).send("Membership card not found.");
        return;
      }
      const pdf = await generatePremiumMembershipCardPdf(card);
      const safeId = (card.membershipId || "member").replace(
        /[^A-Za-z0-9_-]/g,
        "-"
      );
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="MSAP-Membership-Card-${safeId}.pdf"`
      );
      res.setHeader("Content-Length", String(pdf.length));
      res.setHeader("Cache-Control", "no-store");
      res.send(pdf);
    } catch (error) {
      log.error({ err: error }, "Card PDF generation failed");
      res.status(500).send("Could not generate the membership card PDF.");
    }
  });

  // The member's own membership letter, on the official template.
  // ?inline=1 opens it in the browser instead of downloading.
  app.get("/api/letter-pdf", async (req, res) => {
    const limit = checkRateLimit(`letter:${rateLimitKey(req)}`, 30, 15 * 60 * 1000);
    if (!limit.allowed) {
      res
        .status(429)
        .setHeader("Retry-After", String(Math.ceil((limit.retryAfterMs ?? 0) / 1000)))
        .send("Too many letter downloads. Try again shortly.");
      return;
    }
    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      res.redirect(302, "/login");
      return;
    }
    try {
      const memberId = whoseDocument(user, req.query.member, "letter");
      const card = memberId === null ? null : await buildMemberCard(memberId);
      if (!card) {
        res.status(404).send("Membership record not found.");
        return;
      }
      const pdf = await generateMembershipLetterPdf(card);
      const safeId = (card.membershipId || "member").replace(/[^A-Za-z0-9_-]/g, "-");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `${req.query.inline ? "inline" : "attachment"}; filename="MSAP-Membership-Letter-${safeId}.pdf"`
      );
      res.setHeader("Content-Length", String(pdf.length));
      res.setHeader("Cache-Control", "no-store");
      res.send(pdf);
    } catch (error) {
      if (error instanceof LetterUnavailableError) {
        res.status(409).send(error.message);
        return;
      }
      log.error({ err: error }, "Letter PDF generation failed");
      res.status(500).send("Could not generate the membership letter.");
    }
  });

  // The website's verify page asks here. All its visitors share the website's address, so the limit is wide.
  app.get("/api/verify-certificate", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const limit = checkRateLimit(`verify-certificate:${rateLimitKey(req)}`, 600, 15 * 60 * 1000);
    const number = req.query.number;
    if (!limit.allowed) return void res.status(429).json({ error: "Too many checks. Try again shortly." });
    if (typeof number !== "string" || !number || number.length > 60) return void res.status(400).json({ error: "Give the number of a certificate." });
    try {
      const c = await checkCertificate(number);
      res.json(c.valid ? { valid: true, cancelled: c.cancelled, number: c.number, name: c.name, type: c.role, title: c.activity, when: c.when, issuedAt: c.issuedAt } : { valid: false });
    } catch (error) {
      log.error({ err: error }, "A certificate could not be checked for the website");
      res.status(503).json({ error: "This could not be checked right now." });
    }
  });
  // An activity certificate, for anyone holding its number and code: many of
  // the people who receive one have no account.
  app.get("/api/certificate-pdf", async (req, res) => {
    const limit = checkRateLimit(`certificate:${rateLimitKey(req)}`, 60, 15 * 60 * 1000);
    if (!limit.allowed) {
      res.status(429).setHeader("Retry-After", String(Math.ceil((limit.retryAfterMs ?? 0) / 1000))).send("Too many downloads. Try again shortly.");
      return;
    }
    try {
      const { c, t } = req.query;
      const given = typeof c === "string" && typeof t === "string" ? { c, t } : null;
      const course = given && (await findCourseCertificate(given.c, given.t));
      const found = course ?? (given && (await findCertificate(given.c, given.t)));
      if (!found) {
        res.status(404).send("This certificate was not found. Check that the link is complete.");
        return;
      }
      if (found.certificate.cancelledAt) {
        res.status(410).send("This certificate has been cancelled.");
        return;
      }
      const pdf = "activity" in found ? await drawCertificate(found.activity, found.row) : await drawCourseCertificate(found.course, certificateDay(found.certificate, found.record.completedAt), found.certificate);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `${req.query.inline ? "inline" : "attachment"}; filename="${found.certificate.number}.pdf"`);
      res.setHeader("Content-Length", String(pdf.length));
      res.setHeader("Cache-Control", "no-store");
      res.send(pdf);
    } catch (error) {
      log.error({ err: error }, "Certificate PDF generation failed");
      res.status(500).send("Could not generate the certificate.");
    }
  });

  registerCertificateExport(app);
  registerTrainingVideo(app, mayWatch);

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
      onError({ error, path, type }) {
        // Log everything server-side; never leak internals to the client.
        if (error instanceof TRPCError) {
          // Expected application errors (auth, validation, rate limit) are
          // already user-safe; log at debug level.
          if (error.code === "INTERNAL_SERVER_ERROR") {
            log.error({ err: error, path: path ?? "", type }, "tRPC internal error");
          } else {
            log.debug({ err: error, path: path ?? "", type }, "tRPC application error");
            // Name and code only: validation messages can quote what was typed.
            // Unknown paths are left out, since anyone can invent them.
            if (path && error.code !== "UNAUTHORIZED" && error.code !== "NOT_FOUND") {
              recordError({ source: "request", where: path, message: error.code });
            }
          }
        } else {
          log.error({ err: error, path: path ?? "", type }, "tRPC unexpected error");
        }
      },
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }
  // Global catch-all AFTER every route: generic 500, full details server-side.
  registerErrorHandler(app);

  const port = (parseInt(process.env.PORT as string) || 3000) as number;

  // Saved records must be in place before the first request.
  await loadPersistedState();
  saveOnShutdown();

  // Pre-load branding defaults so sync getSmtpConfig() uses real values.
  await initEmailBranding();

  server.listen(port, () => {
    log.info({ port }, "Server listening");

    // Mark server ready for traffic (enables /health/ready and /health).
    markReady();

    // Seed mock data and initialize engines (dev only, requires MSAP_SEED_MOCK_DATA=true)
    seedMockData().then((seededNow) => {
      // Only report counts when sample data was actually loaded.
      if (seededNow) log.info({ mockData: getMockDataStats() }, "Mock data seeded");
    }).catch(err => log.warn({ err }, "Mock data seeding failed"));

    // Document upload engine — always safe to initialize (in-memory only)
    if (!ENV.isProduction) {
      documentUploadEngine.seedSampleDocuments();
    }
    log.info({ driveStats: googleDriveEngine.getStats() }, "Google Drive engine initialized");
    log.info({ docStats: documentUploadEngine.getStats() }, "Document Upload engine initialized");

    // Real SMTP delivery, or the dev memory-outbox flush when SMTP is absent.
    if (isSmtpConfigured() || !ENV.isProduction) {
      startEmailQueueProcessor();
    } else {
      // Production without a relay: never fail silently - the queue would
      // never drain and members would never receive their setup emails.
      log.error("SMTP not configured — member emails will NOT be delivered");
    }
  });
}

startServer().catch(err => {
  log.fatal({ err }, "Server failed to start");
  process.exit(1);
});
