import { beforeEach, describe, expect, it, vi } from "vitest";

const { queueInvitation } = vi.hoisted(() => ({ queueInvitation: vi.fn(async () => 1) }));
vi.mock("./services/emailService", async original => ({
  ...(await original<typeof import("./services/emailService")>()),
  queueMemberInvitationEmail: queueInvitation,
}));

import { appRouter } from "./routers";
import { resetRateLimit } from "./_core/rateLimit";
import type { TrpcContext } from "./_core/context";
import { createImportedMembers, findUserById, issueSetupToken, resetMemberStoreForTests } from "./services/memberAccountService";

const caller = appRouter.createCaller({
  user: null,
  req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
  res: {} as TrpcContext["res"],
});
const member = {
  membershipId: "MSAP-1", name: "A Member", email: "a@example.com", phone: null, institution: null,
  localCouncil: null, discipline: null, yearOfStudy: null, graduationYear: null, joinDate: null,
};
const ask = async (identifier: string) => {
  const { message } = await caller.auth.requestPasswordSetup({ identifier });
  await new Promise(r => setTimeout(r, 5));
  return message;
};

describe("auth.requestPasswordSetup", () => {
  let id: number;
  beforeEach(() => {
    resetMemberStoreForTests();
    resetRateLimit("127.0.0.1");
    queueInvitation.mockClear();
    [id] = createImportedMembers([member]);
    resetRateLimit(`resend-link:${id}`);
  });

  it("answers the same for unknown, uninvited and invited people, and emails only the invited", async () => {
    const unknown = await ask("nobody@example.com");
    const uninvited = await ask("a@example.com");
    expect(queueInvitation).not.toHaveBeenCalled();
    expect(findUserById(id)?.setupTokenHash).toBeNull();

    issueSetupToken(id);
    const invited = await ask("MSAP-1");
    expect(queueInvitation).toHaveBeenCalledTimes(1);
    expect(new Set([unknown, uninvited, invited]).size).toBe(1);
  });

  it("sends one person at most 3 links an hour", async () => {
    issueSetupToken(id);
    for (let i = 0; i < 6; i++) await ask("a@example.com");
    expect(queueInvitation).toHaveBeenCalledTimes(3);
  });

  it("rejects an empty identifier", async () => {
    await expect(caller.auth.requestPasswordSetup({ identifier: "  " })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
