import { beforeAll, describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import { setModuleEnabled } from "./config/modulePermissionService";
import type { TrpcContext } from "./_core/context";

// Modules start closed; these tests are about who may call a route once it is open.
beforeAll(() => setModuleEnabled("settings", true));

type Role = "user" | "admin" | "superadmin" | "official" | null;

function ctxFor(role: Role): TrpcContext {
  const user =
    role === null
      ? null
      : ({
          id: 999,
          openId: `test-${role}`,
          email: `${role}@example.com`,
          name: `Test ${role}`,
          loginMethod: "test",
          role,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        } as NonNullable<TrpcContext["user"]>);
  return {
    user,
    req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as unknown as TrpcContext["req"],
    res: { clearCookie: () => {}, cookie: () => {} } as unknown as TrpcContext["res"],
  };
}

async function denied(p: Promise<unknown>) {
  await expect(p).rejects.toMatchObject({ code: expect.stringMatching(/UNAUTHORIZED|FORBIDDEN/) });
}

describe("CMS write routes are not public", () => {
  it("rejects anonymous page creation", async () => {
    const caller = appRouter.createCaller(ctxFor(null));
    await denied(caller.cms.pages.create({ slug: "x", title: "x" }));
  });

  it("rejects ordinary members from deleting pages, menus and redirects", async () => {
    const caller = appRouter.createCaller(ctxFor("user"));
    await denied(caller.cms.pages.delete({ id: "x" }));
    await denied(caller.cms.menus.delete({ id: "x" }));
    await denied(caller.cms.redirects.add({ from: "/a", to: "https://evil.example" }));
    await denied(caller.cms.themes.activate({ id: "x" }));
  });

  it("rejects anonymous listing of CMS users", async () => {
    const caller = appRouter.createCaller(ctxFor(null));
    await denied(caller.cmsAdmin.users.list());
  });

  it("only serves published pages by slug to the public", async () => {
    const caller = appRouter.createCaller(ctxFor(null));
    await expect(caller.cms.pages.getBySlug({ slug: "does-not-exist" })).resolves.toBeNull();
  });
});

describe("member data routes", () => {
  it("does not let members run the global search index", async () => {
    await denied(appRouter.createCaller(ctxFor(null)).enterprise.search.global({ query: "a" }));
    await denied(appRouter.createCaller(ctxFor("user")).enterprise.search.global({ query: "a" }));
  });

  it("does not let members search all documents", async () => {
    await denied(appRouter.createCaller(ctxFor("user")).enterprise.documents.search({ query: "a" }));
  });

  it("does not let signed-out visitors list NEF and NRF forms", async () => {
    await denied(appRouter.createCaller(ctxFor(null)).nef.list());
    await denied(appRouter.createCaller(ctxFor(null)).nrf.list());
  });
});

describe("adminProcedure", () => {
  it("rejects members", async () => {
    await denied(appRouter.createCaller(ctxFor("user")).cmsAdmin.securityStats());
  });

  it("lets the super admin through", async () => {
    await expect(appRouter.createCaller(ctxFor("superadmin")).cmsAdmin.securityStats()).resolves.toBeDefined();
  });
});
