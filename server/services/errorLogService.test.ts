import { beforeEach, describe, expect, it } from "vitest";
import { childLogger } from "../_core/logger";
import type { TrpcContext } from "../_core/context";
import { appRouter } from "../routers";
import { listErrors, recordError, resetErrorLogForTests, scrub } from "./errorLogService";

const as = (role: string | null) =>
  appRouter.createCaller({
    user: role ? { id: 1, role, email: "x@example.com" } : null,
    req: { headers: {}, socket: { remoteAddress: "127.0.0.1" } },
    res: {},
  } as unknown as TrpcContext);

beforeEach(resetErrorLogForTests);

describe("error log", () => {
  it("collects log.error calls with module, cause and stack", () => {
    childLogger("Email").error({ err: new Error("send failed", { cause: new Error("ECONNREFUSED") }) }, "Email error");
    const [e] = listErrors();
    expect(e).toMatchObject({ source: "server", where: "Email", count: 1 });
    expect(e.message).toBe("Email error: send failed (cause: ECONNREFUSED)");
    expect(e.detail).toContain("Caused by:");
  });

  it("ignores warnings and lower", () => {
    childLogger("Email").warn("slow");
    expect(listErrors()).toHaveLength(0);
  });

  it("groups repeats that differ only in numbers", () => {
    recordError({ source: "server", where: "DB", message: "timeout after 12 ms" });
    recordError({ source: "server", where: "DB", message: "timeout after 99 ms" });
    expect(listErrors()).toHaveLength(1);
    expect(listErrors()[0].count).toBe(2);
  });

  it("does not let browser reports push out server errors", () => {
    recordError({ source: "server", where: "DB", message: "real fault" });
    for (let i = 0; i < 400; i++) recordError({ source: "browser", where: "/", message: "x".repeat(i + 1) });
    expect(listErrors().filter(e => e.source === "browser")).toHaveLength(150);
    expect(listErrors().some(e => e.message === "real fault")).toBe(true);
  });

  it("removes personal data and secrets", () => {
    const out = scrub(
      [
        "Failed query: insert into users values (?, ?)",
        "params: Ayesha Khan,ayesha@example.com",
        "second line of a param",
        "    at run (db.ts:1:1)",
        "Duplicate entry 'Ayesha' for key 'users_email'",
        "CNIC 42101-1234567-1 phone +92 300 1234567",
        "mysql://user:secret@host/db /vote/abc123 /set-password?token=abc eyJabc.def.ghi",
      ].join("\n"),
      5000
    );
    for (const leak of ["Ayesha", "example.com", "second line", "42101", "1234567", "secret", "abc", "eyJ"]) {
      expect(out).not.toContain(leak);
    }
    expect(out).toContain("insert into users");
    expect(out).toContain("at run (db.ts:1:1)");
  });

  it("is readable and clearable by the super admin only", async () => {
    recordError({ source: "server", where: "DB", message: "fault" });
    for (const role of [null, "user", "official", "admin"]) {
      await expect(as(role).admin.errorLog.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(as(role).admin.errorLog.clear()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    const seen = await as("superadmin").admin.errorLog.list();
    expect(seen.entries).toHaveLength(1);
    expect(await as("superadmin").admin.errorLog.clear()).toEqual({ removed: 1 });
    expect(listErrors()).toHaveLength(0);
  });
});
