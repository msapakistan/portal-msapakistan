import { describe, expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import { rateLimitedProcedure, router } from "./trpc";
import { buildCsp } from "./securityMiddleware";

describe("content security policy", () => {
  it("lets the browser show a picture the person just chose", () => {
    const img = buildCsp().split("; ").find(d => d.startsWith("img-src"))!;
    expect(img.split(" ")).toContain("blob:");
  });

  it("does not allow blob: or inline scripts", () => {
    const script = buildCsp().split("; ").find(d => d.startsWith("script-src"))!;
    expect(script).toBe("script-src 'self' https://www.youtube.com/iframe_api https://www.youtube.com/s/player/");
  });

  it("only frames the portal and YouTube's player without cookies", () => {
    expect(buildCsp()).toContain("frame-src 'self' https://www.youtube-nocookie.com;");
  });
});

describe("rateLimitedProcedure", () => {
  const app = router({ upload: rateLimitedProcedure(2, 60_000).mutation(() => "ok") });
  const as = (id: number | null) =>
    app.createCaller({ user: id ? { id } : null, req: { socket: { remoteAddress: "10.9.8.7" } }, res: {} } as never);

  it("gives each signed-in person their own count behind one address", async () => {
    await as(1).upload();
    await as(1).upload();
    await expect(as(1).upload()).rejects.toBeInstanceOf(TRPCError);
    await expect(as(2).upload()).resolves.toBe("ok");
  });

  it("counts people who are not signed in by address", async () => {
    await as(null).upload();
    await as(null).upload();
    await expect(as(null).upload()).rejects.toBeInstanceOf(TRPCError);
  });
});
