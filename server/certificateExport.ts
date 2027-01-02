/** Every issued certificate as a list for the website, and as a ZIP with the PDFs. */
import type { Express, Response } from "express";
import { asc, inArray } from "drizzle-orm";
import { once } from "events";
import { deflateRawSync } from "zlib";
import { CERTIFICATE_ROLES, certificateRole, type IssuedCertificate } from "@shared/certificates";
import { activityDetails } from "@shared/activities";
import { csv, websiteCsv } from "@shared/websiteImport";
import { activities, activityParticipants } from "../drizzle/schema.modules";
import { childLogger } from "./_core/logger";
import { checkRateLimit } from "./_core/rateLimit";
import { sdk } from "./_core/sdk";
import { logAuditForUser } from "./config/auditService";
import { isModuleEnabled, officialAccess } from "./config/modulePermissionService";
import { getDb } from "./db";
import { detailsOf, drawCertificate, hasSigners, termOfActivity, type ActivityRecord, type ParticipantRow } from "./services/certificateService";

const log = childLogger("CertificateExport");
/** PDFs in one ZIP. Drawing is heavy, and a longer download may be cut off. */
export const EXPORT_PART = 200;

export type ExportEntry = { activity: ActivityRecord; row: ParticipantRow; certificate: IssuedCertificate };
export type ExportFilter = { activityId?: number; termId?: number };

/** Cancelled ones too: the website has to call them revoked. */
export async function issuedCertificates({ activityId, termId }: ExportFilter = {}): Promise<ExportEntry[]> {
  const db = getDb();
  if (!db) return [];
  const rows = (await db.select().from(activityParticipants).orderBy(asc(activityParticipants.id))).filter((r) => detailsOf(r).certificate && (!activityId || r.activityId === activityId));
  const ids = Array.from(new Set(rows.map((r) => r.activityId)));
  const held = new Map(ids.length ? (await db.select().from(activities).where(inArray(activities.id, ids))).map((a) => [a.id, a]) : []);
  return rows.flatMap((row) => {
    const activity = held.get(row.activityId);
    return activity && (!termId || termOfActivity(activity).id === termId) ? [{ activity, row, certificate: detailsOf(row).certificate! }] : [];
  });
}
export const withPdf = (list: ExportEntry[]) => list.filter((e) => !e.certificate.cancelledAt && hasSigners(e.activity));

const date = (d: string | Date) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
/** Ready for the website's bulk import. Cancelled ones are left out, because the import marks every row as valid. */
export const certificateList = (list: ExportEntry[]): string => websiteCsv(list.filter((e) => !e.certificate.cancelledAt).map((e) => ({
  ref_no: e.certificate.number, doc_type: "Activity Certificate", holder_name: e.certificate.name, title: `${CERTIFICATE_ROLES[certificateRole(e.row.role)]}, ${e.activity.title}`,
  local_council: activityDetails(e.activity.metadata).localCouncils.map((c) => c.replace(/^MSA-Pakistan (.+) LC$/, "$1")).join(", "), issue_date: date(e.certificate.issuedAt), expiry_date: "", issuing_officer: e.certificate.issuedBy,
})));
/** To mark as revoked on the website by hand; the import can't do that. */
export const cancelledList = (list: ExportEntry[]): string => csv([["ref_no", "holder_name", "cancelled_on"], ...list.filter((e) => e.certificate.cancelledAt).map((e) => [e.certificate.number, e.certificate.name, date(e.certificate.cancelledAt!)])]);

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** A plain ZIP written file by file, so nothing big stays in memory. PDFs are already compressed. */
export async function* zip(files: AsyncIterable<{ name: string; data: Buffer; /** Made smaller with deflate. */ small?: boolean }>): AsyncGenerator<Buffer> {
  const index: Buffer[] = [];
  const now = new Date();
  const time = (now.getUTCHours() << 11) | (now.getUTCMinutes() << 5), day = ((now.getUTCFullYear() - 1980) << 9) | ((now.getUTCMonth() + 1) << 5) | now.getUTCDate();
  let at = 0;
  for await (const { name, data: full, small } of files) {
    const data = small ? deflateRawSync(full) : full;
    const title = Buffer.from(name, "utf8");
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x800, 2); // names are UTF-8
    common.writeUInt16LE(time, 6);
    common.writeUInt16LE(day, 8);
    if (small) common.writeUInt16LE(8, 4);
    common.writeUInt32LE(crc32(full), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(full.length, 18);
    common.writeUInt16LE(title.length, 22);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(at, 10);
    index.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, rest, title);
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, title]);
    at += local.length + data.length;
    yield local;
    yield data;
  }
  const directory = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(index.length / 4, 8);
  end.writeUInt16LE(index.length / 4, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  yield directory;
  yield end;
}

const whole = (v: unknown) => (typeof v === "string" && /^\d{1,9}$/.test(v) ? Number(v) : undefined);

export function registerCertificateExport(app: Express): void {
  app.get("/api/certificates-export", async (req, res: Response) => {
    const user = await sdk.authenticateRequest(req).catch(() => null);
    if (!user) return void res.status(401).send("Please sign in again.");
    if (!isModuleEnabled("activities") || officialAccess(user, "activities").level !== "edit") return void res.status(403).send("Only officials who can edit activities can export certificates.");
    const limit = checkRateLimit(`certificate-export|${user.id}`, 40, 15 * 60 * 1000);
    if (!limit.allowed) return void res.status(429).send("Too many exports. Try again in a few minutes.");
    try {
      const filter = { activityId: whole(req.query.activity), termId: whole(req.query.term) };
      const list = await issuedCertificates(filter);
      const pdfs = req.query.list !== undefined ? [] : withPdf(list);
      const part = Math.max(1, whole(req.query.part) ?? 1), chosen = pdfs.slice((part - 1) * EXPORT_PART, part * EXPORT_PART);
      if (!list.length || (req.query.list === undefined && !chosen.length)) return void res.status(404).send("There are no issued certificates to export.");
      void logAuditForUser(user, "certificate.exported", { category: "admin", entityType: "activity", entityId: filter.activityId, after: { term: filter.termId ?? null, listed: list.length, files: chosen.length } });
      const name = `msap-certificates${filter.activityId ? `-activity-${filter.activityId}` : ""}${pdfs.length > EXPORT_PART ? `-part-${part}` : ""}`;
      res.setHeader("Cache-Control", "no-store");
      if (req.query.list !== undefined) {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${name}.csv"`);
        return void res.send(certificateList(list));
      }
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${name}.zip"`);
      const files = async function* () {
        yield { name: "website-import.csv", data: Buffer.from(certificateList(list), "utf8") };
        if (list.some((e) => e.certificate.cancelledAt)) yield { name: "revoke-on-website.csv", data: Buffer.from(cancelledList(list), "utf8") };
        for (const e of chosen) yield { name: `pdf/${e.certificate.number}.pdf`, data: await drawCertificate(e.activity, e.row) };
      };
      for await (const chunk of zip(files())) {
        if (res.destroyed) return;
        if (!res.write(chunk)) await Promise.race([once(res, "drain"), once(res, "close")]);
      }
      res.end();
    } catch (error) {
      log.error({ err: error }, "Certificate export failed");
      // A ZIP that breaks off must not look complete.
      if (res.headersSent) res.destroy();
      else res.status(500).send("Could not export the certificates.");
    }
  });
}
