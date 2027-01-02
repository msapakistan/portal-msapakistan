/**
 * Loads saved records before the server accepts requests, and saves pending
 * changes when the host stops the process.
 */
import { flushMemberStore, loadMemberStore, ensureBootstrapSuperAdmin } from "../services/memberAccountService";
import { flushSnapshotStores, loadSnapshotStores } from "../services/snapshotStore";
import { childLogger } from "./logger";

// Every module that keeps its records through snapshotStore must be registered
// before loadSnapshotStores() runs.
import "../services/errorLogService";
import "../services/consentService";
import "../services/helpdeskService";
import "../services/feedbackService";
import "../services/assetsService";
import "../services/disciplinaryService";
import "../services/safeguardingService";
import "../services/memberInvitationService";
import "../services/memberNoticeService";
import "../services/memberEditRequestService";
import "../services/memberRecordService";
import "../services/certificateService";
import "../services/cvService";
import "../services/opportunityService";
import "../services/electionService";
import "../services/registryService";
import "../services/departureService";
import "../services/bylawsService";
import "../services/reportService";
import "../services/councilWorkService";
import "../services/toolkitUploadService";
import "../services/slidePictureService";
import "../services/plenarySlidesService";
import "../services/fundingService";
import "../services/activityReportService";
import "../services/termStoryService";
import "../services/publicationService";
import "../services/letterDesignService";
import "../services/localCouncilService";
import "../services/nationalOfficialService";
import "../services/ngaDelegationService";
import "../services/assemblyCallService";
import "../config/cccEngine";
import "../config/cmsEngine";
import "../config/modulePermissionService";

const log = childLogger("Persistence");
const ATTEMPTS = 5;

/**
 * In production a database that can't be read stops the start: running on an
 * empty store would show members no records and save that state.
 */
export async function loadPersistedState(): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await loadMemberStore();
      await loadSnapshotStores();
      break;
    } catch (error) {
      if (process.env.NODE_ENV !== "production") {
        log.warn({ err: error }, "Database could not be read; using local files only");
        break;
      }
      if (attempt >= ATTEMPTS) {
        log.fatal({ err: error }, "Database could not be read. Check DATABASE_URL and run `pnpm db:migrate`.");
        throw error;
      }
      log.warn({ attempt }, "Database could not be read; trying again");
      await new Promise(resolve => setTimeout(resolve, attempt * 1000));
    }
  }
  ensureBootstrapSuperAdmin();
}

/** Save pending changes when the host restarts or redeploys the portal. */
export function saveOnShutdown(): void {
  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ signal }, "Saving pending changes before stopping");
    const timeout = new Promise(resolve => setTimeout(resolve, 8000));
    await Promise.race([Promise.all([flushMemberStore(), flushSnapshotStores()]), timeout]).catch(() => {});
    process.exit(0);
  };
  const crash = async (err: unknown, kind: string) => {
    log.fatal({ err }, kind);
    if (stopping) return;
    stopping = true;
    // Node would stop here anyway; save first so the cause can be read later.
    const timeout = new Promise(resolve => setTimeout(resolve, 5000));
    await Promise.race([Promise.all([flushMemberStore(), flushSnapshotStores()]), timeout]).catch(() => {});
    process.exit(1);
  };
  process.on("uncaughtException", err => void crash(err, "Portal crashed"));
  process.on("unhandledRejection", err => void crash(err, "Portal crashed (unhandled promise)"));
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}
