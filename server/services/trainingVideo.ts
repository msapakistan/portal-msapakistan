/**
 * Course videos kept by the portal itself, so they play without YouTube.
 *
 * The files sit outside the app's folder, because every deployment gets a new
 * one. They arrive in parts: a proxy in front of the portal limits how much
 * one request may carry.
 */
import { createWriteStream, promises as fs } from "node:fs";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { Express, Request, Response } from "express";
import { MAX_VIDEO_BYTES, VIDEO_ID, VIDEO_PART_BYTES } from "@shared/training";
import { childLogger } from "../_core/logger";
import { sdk } from "../_core/sdk";
import { userCanUseModule } from "../_core/trpc";

const log = childLogger("TrainingVideo");
export class VideoError extends Error {}

export const videoFolder = (): string => process.env.TRAINING_VIDEO_DIR || path.join(os.homedir(), "msap-portal-videos");
const TYPES = { mp4: "video/mp4", webm: "video/webm" } as const;
type Ending = keyof typeof TYPES;
/** Room to leave on the disk for everything else the portal does. */
const SPARE_BYTES = 1024 ** 3;

const fileOf = (id: string, ending: Ending | "part") => {
  if (!VIDEO_ID.test(id)) throw new VideoError("This video was not found.");
  return path.join(videoFolder(), `${id}.${ending}`);
};
const sizeOf = (file: string) => fs.stat(file).then((s) => s.size, () => null);

export async function findVideo(id: string): Promise<{ file: string; type: string; size: number } | null> {
  if (!VIDEO_ID.test(id)) return null;
  for (const ending of Object.keys(TYPES) as Ending[]) {
    const file = fileOf(id, ending), size = await sizeOf(file);
    if (size !== null) return { file, type: TYPES[ending], size };
  }
  return null;
}

/** Makes an empty file to fill, after checking that the whole video fits. */
export async function startVideo(size: number): Promise<string> {
  if (size > MAX_VIDEO_BYTES) throw new VideoError("This video is larger than 2 GB. Export it at 720p and try again.");
  const folder = videoFolder(), id = randomUUID();
  let free: number;
  try {
    await fs.mkdir(folder, { recursive: true });
    const disk = await fs.statfs(folder);
    free = disk.bavail * disk.bsize;
  } catch (err) {
    log.error({ err, folder }, "The video folder can't be used");
    throw new VideoError("The portal can't save videos on this server. Ask the super admin to check TRAINING_VIDEO_DIR.");
  }
  if (free < size + SPARE_BYTES) throw new VideoError("There is not enough space left on the server for this video.");
  await fs.writeFile(fileOf(id, "part"), "");
  return id;
}

export async function finishVideo(id: string, size: number): Promise<void> {
  if (await findVideo(id)) return;
  const part = fileOf(id, "part");
  if ((await sizeOf(part)) !== size) throw new VideoError("The upload is not complete. Please try again.");
  const head = Buffer.alloc(12), handle = await fs.open(part, "r");
  try { await handle.read(head, 0, 12, 0); } finally { await handle.close(); }
  const ending: Ending | null = head.toString("latin1", 4, 8) === "ftyp" ? "mp4" : head.readUInt32BE(0) === 0x1a45dfa3 ? "webm" : null;
  if (!ending) {
    await fs.rm(part, { force: true });
    throw new VideoError("This file is not an MP4 or WebM video.");
  }
  await fs.rename(part, fileOf(id, ending));
}

/** Removes what no course uses. Recent files stay: someone may still be working on the course. */
export async function sweepVideos(used: Set<string>, olderThanMs = 7 * 86_400_000): Promise<number> {
  let removed = 0;
  for (const name of await fs.readdir(videoFolder()).catch(() => [] as string[])) {
    const [id, ending] = name.split(".");
    if (!VIDEO_ID.test(id) || !["mp4", "webm", "part"].includes(ending) || used.has(id)) continue;
    const file = path.join(videoFolder(), name), at = await fs.stat(file).catch(() => null);
    if (!at || Date.now() - at.mtimeMs < olderThanMs) continue;
    await fs.rm(file, { force: true });
    removed++;
  }
  return removed;
}

/** Parts being written now; a second request for the same video waits its turn by failing. */
const writing = new Set<string>();

async function receivePart(req: Request, res: Response): Promise<void> {
  const { id } = req.params, from = Number(req.query.from), length = Number(req.headers["content-length"]);
  if (!VIDEO_ID.test(id) || !Number.isInteger(from) || from < 0 || !(length > 0) || length > VIDEO_PART_BYTES || from + length > MAX_VIDEO_BYTES) return void res.status(400).send("This part of the video can't be used.");
  if (writing.has(id)) return void res.status(409).json({ size: null });
  writing.add(id);
  try {
    const part = fileOf(id, "part"), size = await sizeOf(part);
    if (size === null) return void res.status(404).send("This upload no longer exists. Choose the file again.");
    // Tells the page where to go on after a part was lost on the way.
    if (size !== from) return void res.status(409).json({ size });
    try {
      await pipeline(req, createWriteStream(part, { flags: "a" }));
    } catch (err) {
      await fs.truncate(part, from).catch(() => undefined);
      throw err;
    }
    res.json({ size: await sizeOf(part) });
  } finally {
    writing.delete(id);
  }
}

/** `mayWatch` says whether this person may see the video in the course they name. */
export function registerTrainingVideo(app: Express, mayWatch: (user: NonNullable<Awaited<ReturnType<typeof sdk.authenticateRequest>>>, courseId: number, videoId: string) => Promise<boolean>): void {
  app.put("/api/training-video/:id", async (req, res) => {
    try {
      const user = await sdk.authenticateRequest(req).catch(() => null);
      if (!user || !userCanUseModule(user, "training")) return void res.status(403).send("You need Edit access to Training to add videos.");
      await receivePart(req, res);
    } catch (err) {
      log.error({ err }, "A part of a video could not be saved");
      if (!res.headersSent) res.status(500).send("This part could not be saved.");
    }
  });

  app.get("/api/training-video/:id", async (req, res) => {
    try {
      const user = await sdk.authenticateRequest(req).catch(() => null);
      if (!user) return void res.status(401).send("Sign in to watch this video.");
      if (!(await mayWatch(user, Number(req.query.course), req.params.id))) return void res.status(403).send("This video is not open to your account.");
      const video = await findVideo(req.params.id);
      if (!video) return void res.status(404).send("This video was not found.");
      // sendFile answers the browser's range requests, which is what makes jumping around possible.
      res.sendFile(path.basename(video.file), { root: path.dirname(video.file), dotfiles: "allow", cacheControl: false, headers: { "Content-Type": video.type, "Cache-Control": "private, max-age=3600", "Content-Disposition": "inline" } }, (err) => {
        if (err && !res.headersSent) res.status(500).send("This video could not be opened.");
      });
    } catch (err) {
      log.error({ err }, "A video could not be opened");
      if (!res.headersSent) res.status(500).send("This video could not be opened.");
    }
  });
}
