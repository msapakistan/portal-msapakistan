/** Official letters, MOUs and partners: preparing, signing by the right people, and the register of all of them. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { councilPostOf, termKey } from "@shared/councilPosts";
import { personKey } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { accountTypeOf, hasFullAccess, isLocalPosition, OFFICIAL_POSITION_LABELS, type OfficialPosition } from "@shared/officialPositions";
import { behalfLine, completionProblem, DOCUMENT_TYPES, documentInput, documentType, fillText, inOffice, isService, ISSUER_POSITIONS, PARTNER_KINDS, partnerInput, pdfFile, seesAll, signedInput, term, termBefore, typesFor, type DocumentType, type OfficialDocument, type ServiceGroup, type Signer, signerContact, type SignerContact } from "@shared/registry";
import { websiteCsv, type WebsiteType } from "@shared/websiteImport";
import { protectedProcedure, rateLimitedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { letterTermFor } from "./services/letterDesignService";
import { currentTerm } from "./services/councilVacancyService";
import { councilFor, councilName, councilProfile, councilTest, listCouncils, membersByName } from "./services/localCouncilService";
import { parseDate, parseTable } from "./services/memberImport";
import * as accounts from "./services/memberAccountService";
import { deleteEvidence, evidenceFile, saveEvidence } from "./services/memberEditRequestService";
import { sendNotice } from "./services/memberNoticeService";
import { offices, type Office } from "./services/departureService";
import { sendOfficialMail } from "./services/emailService";
import { listNationalOfficials } from "./services/nationalOfficialService";
import * as store from "./services/registryService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
export const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) => new TRPCError({ code, message });
const id = z.number().int().positive();
const ids = z.array(id).min(1).max(50);
export const today = () => pakistanDay(new Date());

/** The account as it is now, not as it was when the person signed in. */
const signedIn = protectedProcedure.use(({ ctx, next }) => {
  const me = accounts.findUserById(ctx.user!.id);
  if (!me) throw fail("NOT_FOUND", "We could not find your account.");
  return next({ ctx: { ...ctx, me } });
});
export const mine = (u: User) => typesFor(u, store.issuerTable());
export const official = signedIn.use(({ ctx, next }) => {
  if (!inOffice(ctx.me) && !hasFullAccess(ctx.me)) throw fail("FORBIDDEN", "Only officials can open the register.");
  return next({ ctx });
});
const president = official.use(({ ctx, next }) => {
  if (!hasFullAccess(ctx.me)) throw fail("FORBIDDEN", "Only the National President and the super admin can do this.");
  return next({ ctx });
});
export const partnerships = official.use(({ ctx, next }) => {
  if (!mine(ctx.me).includes("mou")) throw fail("FORBIDDEN", "Your position can't change partners and MOUs.");
  return next({ ctx });
});
const termOn = (on: string) => termKey(letterTermFor(new Date(`${on}T12:00:00Z`)).name);
const needType = (u: User, type: DocumentType) => {
  if (!mine(u).includes(type)) throw fail("FORBIDDEN", `Your position can't issue this kind of document: ${DOCUMENT_TYPES[type].label}.`);
};

const needTerm = (d: { type: DocumentType; term: string }) => { const p = d.type === "completion" && completionProblem(termKey(d.term), currentTerm()); if (p) throw fail("BAD_REQUEST", p); };
export const nameOf = (u: User) => u.name?.trim() || "Official";
const councilOf = (u: User) => { const c = councilFor(u.localCouncil ?? u.institution); return c ? councilName(c) : ""; };
/** With an account of their own, or by the lists of officials when they only have a member account. */
export function positionOf(u: User, held?: Map<number, Office>): string {
  if (u.officialPosition && u.role !== "user") {
    const label = OFFICIAL_POSITION_LABELS[u.officialPosition as OfficialPosition] ?? "Official";
    return `${label}, ${isLocalPosition(u.officialPosition) ? councilOf(u) || "MSA-Pakistan" : "MSA-Pakistan"}`;
  }
  return u.role === "superadmin" || u.role === "admin" ? "National Office, MSA-Pakistan" : (held ?? offices()).get(u.id)?.label ?? ["Member", councilOf(u) || "MSA-Pakistan"].join(", ");
}
/** Active members and officials in office may sign and be appointed. */
const eligible = (u: User | undefined): u is User => Boolean(u && u.active !== false && ((u.role ?? "user") === "user" ? u.membershipStatus === "Active" : inOffice(u)));
function sitting(position: OfficialPosition): User | undefined {
  const own = accounts.listOfficials().map((o) => accounts.findUserById(o.id)).find((u) => u && inOffice(u) && u.officialPosition === position);
  const listed = own ? undefined : Array.from(offices()).find(([, o]) => o.position === position)?.[0];
  return own ?? (listed ? accounts.findUserById(listed) : undefined);
}
/** What a person may sign: someone on the lists signs from their member account too. */
function signsTypes(u: User): DocumentType[] {
  if ((u.role ?? "user") !== "user") return mine(u);
  const position = offices().get(u.id)?.position;
  return position ? typesFor({ role: "official", officialPosition: position }, store.issuerTable()) : [];
}

/** Until an official chooses, the email of their account is printed. A phone number only ever comes from them. */
const contactOf = (u: User | undefined): SignerContact => (u && (store.savedContact(u.id) ?? (inOffice(u) ? { email: u.email ?? "", phone: "" } : null))) || { email: "", phone: "" };
const entry = (u: User, as: Signer["as"], position = positionOf(u)): Signer => ({ userId: u.id, name: nameOf(u), position, as, signature: null, stamp: null, at: null, contact: contactOf(u) });
const must = (u: User | undefined, message: string): User => { if (!eligible(u)) throw fail("BAD_REQUEST", message); return u; };
/** Who has to sign, by the rule of the document's type. */
function signatories(d: OfficialDocument): Signer[] {
  if (d.signerIds?.length && store.testPeriod()) return Array.from(new Set(d.signerIds)).map((i) => entry(must(accounts.findUserById(i), "One of the people chosen to sign is no longer active or in office. Choose again."), "signer"));
  const picked = d.signerId ? accounts.findUserById(d.signerId) : undefined;
  switch (DOCUMENT_TYPES[d.type].signs) {
    case "chair": return [entry(must(picked, "Choose the Chairperson of the Plenary, who signs this letter."), "signer", "Chairperson of the Plenary, MSA-Pakistan")];
    case "vpm": return [entry(must(sitting("vpm"), "No Vice President for Members is in office in the portal, so nobody can sign this letter."), "signer")];
    case "mou": return [
      entry(must(sitting("president"), "No National President is in office in the portal. An MOU needs the President's signature."), "signer"),
      entry(must(sitting("vpe"), "No Vice President for External Affairs is in office in the portal. An MOU needs their signature."), "signer"),
    ];
    default: {
      const who = must(picked ?? accounts.findUserById(d.createdBy.id), "Choose an official in office to sign this.");
      if (!signsTypes(who).includes(d.type)) throw fail("BAD_REQUEST", `${nameOf(who)}'s position can't issue this kind of document.`);
      return [entry(who, "signer")];
    }
  }
}

/** Position of the person whose office a draft will come from, or null while that is open. */
const signingAs = (d: Pick<OfficialDocument, "type" | "signerId" | "signerIds">, by: number): string | null => {
  try { return signatories({ type: d.type, signerId: d.signerId, signerIds: d.signerIds, createdBy: { id: by } } as OfficialDocument)[0].position; } catch { return null; }
};
const signs = (d: OfficialDocument, u: User) => d.signers.some((s) => s.userId === u.id);
const waits = (d: OfficialDocument, u: User) => d.status === "signing" && d.signers.some((s) => s.userId === u.id && !s.at);
const owns = (d: OfficialDocument, u: User) => hasFullAccess(u) || (d.createdBy.id === u.id && inOffice(u));
const deletes = (d: OfficialDocument, u: User) => hasFullAccess(u) || (owns(d, u) && !d.finalAt);
const received = (d: OfficialDocument, u: User) => d.recipient.userId === u.id && d.status === "final";
/** A national office keeps its letters when a new person takes the post. */
export const sees = (d: OfficialDocument, u: User) =>
  owns(d, u) || (d.partnerId !== null && d.status !== "draft" && inOffice(u) && mine(u).includes("mou")) || (d.status !== "draft" && (seesAll(u) || signs(d, u))) || received(d, u) ||
  (inOffice(u) && Boolean(u.officialPosition) && !isLocalPosition(u.officialPosition) && accountTypeOf(u.officialPosition)?.id !== "national-team" && d.createdBy.position === u.officialPosition);
function open(docId: number, u: User): OfficialDocument {
  const d = store.findDocument(docId);
  if (!d || !sees(d, u)) throw fail("NOT_FOUND", "This document isn't in the register, or you can't open it.");
  return d;
}
export const row = (d: OfficialDocument, u: User) => ({
  id: d.id, type: d.type, number: d.number, title: d.title, on: d.on, status: d.status, recipient: d.recipient.name, position: d.position, council: d.council, term: d.term, partnerId: d.partnerId, from: d.from, until: d.until, renews: d.renews ?? null, uploaded: d.uploaded, by: d.createdBy.name,
  signed: d.signers.filter((s) => s.at).length, signers: d.signers.length, toSign: waits(d, u), mayDelete: deletes(d, u), forMe: received(d, u),
});
const log = (u: User, action: string, d: OfficialDocument, more: object = {}) =>
  void logAuditForUser(u, `document.${action}`, { category: "admin", entityType: "official_document", entityId: d.id, after: { type: d.type, number: d.number, ...more } });
const tell = (u: User, to: Array<number | null>, title: string, body: string) => {
  const userIds = to.filter((x): x is number => x !== null);
  if (userIds.length) sendNotice({ name: nameOf(u) }, { title, body, userIds, email: false });
};
const checkPeople = (d: { recipient: { userId: number | null }; partnerId: number | null; type: DocumentType; renews?: number | null }) => {
  if (d.recipient.userId && !accounts.findUserById(d.recipient.userId)) throw fail("BAD_REQUEST", "The person this is for no longer has an account.");
  if (d.type === "mou" && !store.findPartner(d.partnerId)) throw fail("BAD_REQUEST", "This partner was removed. Choose the partner again.");
  const old = d.renews ? store.findDocument(d.renews) : null;
  if (d.renews && (d.type !== "mou" || old?.type !== "mou" || old.status !== "final" || old.partnerId !== d.partnerId)) throw fail("BAD_REQUEST", "Only a signed MOU of the same partner can be renewed.");
};

const maySignFor = (u: User) => u.role === "superadmin" && store.testPeriod();
/** Members without a position always sign for themselves, also when the super admin chose them. */
const forOfficial = (s: Signer) => Boolean(s.userId && (["official", "admin"].includes(accounts.findUserById(s.userId)?.role ?? "") || (s.as === "signer" && offices().has(s.userId))));
/** Who signs is the super admin's choice in the test period; other people keep the choice that was made. */
function chosenBy(me: User, ids: number[] | undefined, before?: number[]): number[] | undefined {
  if (!maySignFor(me)) return before;
  ids?.forEach((i) => must(accounts.findUserById(i), "Only active members and officials in office can sign."));
  return ids?.length ? Array.from(new Set(ids)) : undefined;
}
const choice = (ids: number[] | undefined) => (ids ? `The Super Admin chose who signs: ${ids.map((i) => nameOf(accounts.findUserById(i)!)).join(", ")}` : "Signed by the usual signatories again");
const mayMail = (d: OfficialDocument, u: User) => d.status === "final" && Boolean(d.file) && (owns(d, u) || d.signers.some((s) => s.as === "signer" && s.userId === u.id && inOffice(u)));
const mailTo = (d: OfficialDocument): string => d.recipient.email?.trim() || (d.recipient.userId && accounts.findUserById(d.recipient.userId)?.email) || "";

/** From the mail of the official who signed it. Returns why it did not go out. */
async function mailDocument(d: OfficialDocument, me: User, to: string): Promise<string | null> {
  const first = d.signers.find((s) => s.as === "signer") ?? d.signers[0], account = first?.userId ? accounts.findUserById(first.userId) : d.uploaded ? accounts.findUserById(d.createdBy.id) : undefined;
  const data = await store.picture(d.copy?.key ?? d.file?.key ?? null), from = { name: account ? nameOf(account) : first?.name ?? "MSA-Pakistan", email: account?.email ?? null };
  const r = !data ? { sent: false as const, why: "The signed PDF could not be found" } : await sendOfficialMail({
    from, to, subject: `${d.title} (${d.number})`.slice(0, 250), link: d.uploaded ? null : store.verifyLink(d), file: { name: `${(d.number ?? "document").replace(/\//g, "-")}.pdf`, data },
    text: [`Dear ${d.type === "mou" ? "partner" : d.recipient.name},`, `Please find attached "${d.title}", number ${d.number}.`, "Kind regards,", from.name, account ? positionOf(account) : first?.position ?? ""].filter(Boolean).join("\n"),
  });
  const now = store.findDocument(d.id);
  if (now) store.updateDocument(d.id, {
    mails: [...(now.mails ?? []), { at: new Date().toISOString(), to, from: r.sent ? r.from : null, by: nameOf(me), why: r.sent ? null : r.why }].slice(-50),
    log: [...now.log, store.line(nameOf(me), r.sent ? `Emailed to ${to} from ${r.from}` : `Not emailed to ${to}: ${r.why}`)],
  });
  log(me, r.sent ? "emailed" : "email_failed", d, { to });
  return r.sent ? null : r.why;
}

/** Saves new signatures; with the last one the signed PDF is made, and emailed if that was asked for. */
async function putSignatures(me: User, d: OfficialDocument, signers: Signer[], what: string, cache?: Map<string, Buffer | null>): Promise<boolean> {
  const steps = [...d.log, store.line(nameOf(me), what)];
  if (signers.some((s) => !s.at)) { store.updateDocument(d.id, { signers, log: steps }); return false; }
  const pdf = await store.drawDocument({ ...d, signers }, true, cache);
  const [file] = await saveEvidence([{ name: `${d.number!.replace(/\//g, "-")}.pdf`, data: store.pdfUrl(pdf) }]);
  if (store.findDocument(d.id) !== d) throw fail("CONFLICT", `"${d.title}" was changed while you were signing. Reload the page and sign it again.`);
  store.updateDocument(d.id, { signers, status: "final", file, finalAt: new Date().toISOString(), log: [...steps, store.line("Portal", "All signatures in. The signed PDF was saved.")] });
  tell(me, [d.recipient.userId], DOCUMENT_TYPES[d.type].label, `${d.title}. Open My achievements in the portal to read and download it.`);
  const to = d.mail ? mailTo(d) : "";
  if (to) void mailDocument(store.findDocument(d.id)!, me, to).catch(() => undefined);
  return true;
}

/** Officials of a term, from the lists, with their account when the name leads to one. */
function candidates(type: DocumentType, wanted: string) {
  const people = [...accounts.membersWithCouncil(), ...accounts.listOfficials().map((o) => ({ id: o.id, name: o.name ?? "", localCouncil: o.localCouncil ?? null }))];
  const everyone = membersByName(people);
  const has = new Set(store.listDocuments().filter((d) => d.type === type && termKey(d.term) === wanted && d.status !== "cancelled").map((d) => `${personKey(d.recipient.name)}|${d.position.toLowerCase()}`));
  const found: Array<{ name: string; position: string; council: string; group: ServiceGroup; userId: number | null }> = [];
  for (const o of listNationalOfficials()) if (termKey(o.term) === wanted && !o.until) {
    const council = councilFor(o.council);
    found.push({ name: o.name, position: o.position, council: "", group: o.group === "Other" ? "team" : "eb", userId: (council ? membersByName(people.filter((m) => councilTest(council.institute)(m.localCouncil))) : everyone)[personKey(o.name)] ?? null });
  }
  if (type !== "elected") for (const c of listCouncils()) {
    const officials = councilProfile(c.institute).officials.filter((o) => termKey(o.term) === wanted && !o.until);
    if (!officials.length) continue;
    const ours = councilTest(c.institute), here = membersByName(people.filter((m) => ours(m.localCouncil)));
    for (const o of officials) found.push({ name: o.name, position: o.position, council: councilName(c), group: "council", userId: here[personKey(o.name)] ?? null });
  }
  const seen = new Set<string>();
  return found.filter((p) => (type === "elected" ? p.group === "eb" : type === "appointment" ? p.group !== "eb" : true)).flatMap((p) => {
    const key = `${personKey(p.name)}|${p.position.toLowerCase()}`, twice = seen.has(`${key}|${p.council}`);
    seen.add(`${key}|${p.council}`);
    return twice ? [] : [{ ...p, key: `${key}|${p.council}`, done: has.has(key) }];
  });
}

const WEBSITE: Partial<Record<DocumentType, (d: OfficialDocument) => WebsiteType>> = {
  elected: () => "Appointment Letter", appointment: () => "Appointment Letter", circular: () => "Notification",
  completion: (d) => (d.group === "eb" ? "Term Completion — National EBTO" : d.group === "team" ? "Term Completion — National Team" : "Term Completion — Local EBTO"),
};
const pictureFile = (name: string, data: string) => {
  const checked = evidenceFile.safeParse({ name, data });
  if (!checked.success || !/^data:image\//.test(data)) throw fail("BAD_REQUEST", "The signature must be a PNG or JPEG picture under 1.5 MB.");
};

export const registryRouter = router({
  home: official.query(({ ctx: { me } }) => ({
    types: mine(me), full: hasFullAccess(me), all: seesAll(me), term: currentTerm(), pastTerm: termBefore(currentTerm()), me: { id: me.id, name: nameOf(me), position: positionOf(me), vpm: me.officialPosition === "vpm", contact: contactOf(me) }, signature: Boolean(store.ownSignature(me.id)), superAdmin: me.role === "superadmin", testPeriod: store.testPeriod(),
    documents: store.listDocuments().filter((d) => sees(d, me)).map((d) => row(d, me)),
    partners: seesAll(me) || mine(me).includes("mou") ? store.listPartners().map((p) => ({ id: p.id, name: p.name, email: p.email ?? "" })) : [],
  })),
  /** What a member has to sign or has been sent. */
  forMe: signedIn.query(({ ctx: { me } }) => ({
    signature: Boolean(store.ownSignature(me.id)),
    documents: store.listDocuments().filter((d) => received(d, me) || (signs(d, me) && d.status !== "draft")).map((d) => row(d, me)),
  })),
  open: signedIn.input(z.object({ id })).query(({ ctx: { me }, input }) => {
    const d = open(input.id, me), own = owns(d, me), full = hasFullAccess(me), inside = own || seesAll(me) || signs(d, me);
    const { token: _token, file, copy, signers, log: steps, createdBy, ...rest } = d;
    return {
      ...rest, by: createdBy.name, chosen: (d.signerIds ?? []).flatMap((i) => { const u = accounts.findUserById(i); return u ? [{ id: i, name: nameOf(u), position: positionOf(u), ...(maySignFor(me) && { lends: Boolean(store.ownSignature(i)?.lend) }) }] : []; }), partner: store.findPartner(d.partnerId)?.name ?? null, hasFile: Boolean(file), hasCopy: Boolean(copy),
      signers: signers.map(({ signature: _s, stamp: _t, behalf, ...s }) => ({ ...s, behalf: behalf?.name ?? null, signFor: d.status === "signing" && !s.at && maySignFor(me) && s.userId !== me.id && forOfficial({ ...s, signature: null, stamp: null }) })), mailTo: mayMail(d, me) ? mailTo(d) : "", mails: inside ? rest.mails ?? [] : [], log: inside ? steps : [],
      may: {
        edit: own && d.status === "draft" && mine(me).includes(d.type), remove: deletes(d, me), recall: own && d.status === "signing",
        cancel: d.status === "signing" || d.status === "final" ? own || d.signers.some((s) => s.as === "signer" && s.userId === me.id && inOffice(me)) : d.status === "draft" && own && Boolean(d.number),
        sign: waits(d, me), email: mayMail(d, me), invite: full && (d.status === "draft" || d.status === "signing"), copy: d.type === "mou" && d.status === "final" && mine(me).includes("mou"),
      },
    };
  }),
  /** Names only: for choosing the recipient, a signatory or the contact person. */
  people: official.input(z.object({ text: z.string().trim().min(2).max(100) })).query(({ ctx: { me }, input }) => {
    if (!mine(me).length) throw fail("FORBIDDEN", "Your position can't issue documents.");
    const held = offices(), found = accounts.searchAccounts(input.text, 40).filter(eligible), here = new Set(found.map((u) => u.id));
    // Someone with an official account too is listed once, with that one.
    const twice = (u: User) => (u.role ?? "user") === "user" && held.get(u.id)?.userIds.some((i) => i !== u.id && here.has(i) && accounts.findUserById(i)?.role !== "user");
    return found.filter((u) => !twice(u)).sort((a, b) => Number(held.has(b.id)) - Number(held.has(a.id))).slice(0, 10).map((u) => ({ id: u.id, name: nameOf(u), position: positionOf(u, held), ...(maySignFor(me) && { lends: Boolean(store.ownSignature(u.id)?.lend) }) }));
  }),

  save: official.input(z.object({ id: id.nullable(), document: documentInput })).mutation(({ ctx: { me }, input }) => {
    needType(me, input.document.type);
    needTerm(input.document);
    checkPeople(input.document);
    if (!input.id) {
      const signerIds = chosenBy(me, input.document.signerIds);
      const [d] = store.addDocuments([{ ...input.document, signerIds, createdBy: { id: me.id, name: nameOf(me), position: me.officialPosition ?? "" } }]);
      if (signerIds) store.updateDocument(d.id, { log: [...d.log, store.line(nameOf(me), choice(signerIds))] });
      log(me, "prepared", d, signerIds && { signersChosen: signerIds });
      return { id: d.id };
    }
    const d = open(input.id, me);
    if (!owns(d, me) || d.status !== "draft") throw fail("BAD_REQUEST", "Only a draft can be changed, by the person who prepared it. Take it back to draft first.");
    if (d.number && d.type !== input.document.type) throw fail("BAD_REQUEST", "This document already has a number, so its kind can't change. Cancel it and make a new one.");
    const signerIds = chosenBy(me, input.document.signerIds, d.signerIds), changed = String(signerIds ?? "") !== String(d.signerIds ?? "");
    store.updateDocument(d.id, { ...input.document, signerIds, log: [...d.log, store.line(nameOf(me), "Changed"), ...(changed ? [store.line(nameOf(me), choice(signerIds))] : [])] });
    if (changed) log(me, "signers_chosen", d, { signersChosen: signerIds ?? [] });
    return { id: d.id };
  }),
  /** One draft for each person, from the lists of officials. */
  candidates: official.input(z.object({ type: documentType, term })).query(({ ctx: { me }, input }) => {
    needType(me, input.type);
    return isService(input.type) ? candidates(input.type, termKey(input.term)) : [];
  }),
  prepareMany: official.input(z.object({ type: documentType, term, on: z.string(), title: z.string(), body: z.string(), signerId: id.nullable(), signerIds: documentInput.shape.signerIds, mail: z.boolean().optional(), keys: z.array(z.string().max(700)).min(1).max(500) })).mutation(({ ctx: { me }, input }) => {
    needType(me, input.type);
    if (!isService(input.type)) throw fail("BAD_REQUEST", "Only appointment and term completion letters can be made from the lists.");
    needTerm(input);
    const wanted = new Set(input.keys), people = candidates(input.type, termKey(input.term)).filter((p) => wanted.has(p.key) && !p.done);
    if (!people.length) throw fail("BAD_REQUEST", "These people already have this letter, or are no longer on the list.");
    const signerIds = chosenBy(me, input.signerIds);
    const made = store.addDocuments(people.map((p) => {
      const fill = { ...p, council: p.council || "MSA-Pakistan", term: input.term };
      const checked = documentInput.safeParse({ type: input.type, on: input.on, term: input.term, title: fillText(input.title, fill), body: fillText(input.body, fill), recipient: { name: p.name, detail: [p.position, p.council].filter(Boolean).join(", "), userId: p.userId }, position: p.position, council: p.council, group: p.group, partnerId: null, from: null, until: null, signerId: input.signerId, mail: input.mail });
      if (!checked.success) throw fail("BAD_REQUEST", checked.error.issues[0].message);
      return { ...checked.data, signerIds, createdBy: { id: me.id, name: nameOf(me), position: me.officialPosition ?? "" } };
    }));
    if (signerIds) store.updateDocuments(new Map(made.map((d) => [d.id, { log: [...d.log, store.line(nameOf(me), choice(signerIds))] }])));
    void logAuditForUser(me, "document.prepared_many", { category: "admin", entityType: "official_document", after: { type: input.type, term: input.term, count: made.length, ...(signerIds && { signersChosen: signerIds }) } });
    return { made: made.length };
  }),
  preview: official.input(documentInput).mutation(async ({ ctx: { me }, input }) => {
    needType(me, input.type);
    return (await store.drawDocument({ ...input, number: null, token: "", status: "draft", signers: [], file: null, copy: null, uploaded: false, createdAt: "", finalAt: null, log: [] }, false, undefined, signingAs(input, me.id))).toString("base64");
  }),

  /** Gives each draft its number and asks the right people to sign. */
  send: official.input(z.object({ ids })).mutation(({ ctx: { me }, input }) => {
    const list = Array.from(new Set(input.ids)).map((i) => open(i, me));
    const ready = list.map((d) => {
      if (d.status !== "draft" || !owns(d, me)) throw fail("BAD_REQUEST", `"${d.title}" is not a draft of yours.`);
      needType(me, d.type);
      needTerm(d);
      checkPeople(d);
      const first = signatories(d), taken = new Set(first.map((s) => s.userId));
      return { d, signers: [...first, ...d.signers.filter((s) => s.as !== "signer" && (s.as === "contact" || !taken.has(s.userId)))] };
    });
    const changes = new Map<number, Partial<OfficialDocument>>();
    for (const { d, signers } of ready) changes.set(d.id, { status: "signing", number: d.number ?? store.nextNumber(d), signers, log: [...d.log, store.line(nameOf(me), "Sent for signing")] });
    store.updateDocuments(changes);
    for (const { d, signers } of ready) log(me, "sent", { ...d, number: changes.get(d.id)!.number! }, { signers: signers.map((s) => s.name) });
    tell(me, Array.from(new Set(ready.flatMap((r) => r.signers.map((s) => s.userId)))), "A document is waiting for your signature", "Open My achievements in the portal to read and sign it.");
    return { sent: ready.length };
  }),
  /** Each person signs for themselves, with the signature they saved. */
  sign: signedIn.input(z.object({ ids })).mutation(async ({ ctx: { me }, input }) => {
    const own = store.ownSignature(me.id);
    if (!own) throw fail("BAD_REQUEST", "Save your signature first.");
    if (!eligible(me) && !hasFullAccess(me)) throw fail("FORBIDDEN", "Only active members and officials in office can sign.");
    const cache = new Map<string, Buffer | null>(), docs = Array.from(new Set(input.ids)).map((i) => open(i, me));
    const late = docs.find((d) => !waits(d, me));
    if (late) throw fail("CONFLICT", `"${late.title}" is not waiting for your signature. Reload the page.`);
    let finished = 0;
    for (const { id: docId } of docs) {
      const d = store.findDocument(docId);
      if (!d || !waits(d, me)) continue;
      const at = new Date().toISOString(), signers = d.signers.map((s) => (s.userId === me.id && !s.at ? { ...s, signature: own.signature, stamp: own.stamp, at, contact: contactOf(me) } : s));
      if (await putSignatures(me, d, signers, "Signed", cache)) finished += 1;
      log(me, "signed", d);
    }
    return { finished };
  }),
  /** Only in the test period, one document at a time, and always marked: on the page, on its check page, in its history and in the audit log. */
  signFor: signedIn.input(z.object({ id, userId: id })).mutation(async ({ ctx: { me }, input }) => {
    if (!maySignFor(me)) throw fail("FORBIDDEN", "Only the super admin can sign on behalf of an official, and only during the test period.");
    const d = open(input.id, me), who = d.signers.find((s) => s.userId === input.userId && !s.at);
    if (d.status !== "signing" || !who || !forOfficial(who)) throw fail("BAD_REQUEST", "This official is not waiting to sign this document. Reload the page.");
    const at = new Date().toISOString(), theirs = store.ownSignature(input.userId), lent = Boolean(theirs?.lend);
    // Their own signature and stamp are printed only if they allowed it themselves.
    const own = lent ? theirs : store.ownSignature(me.id);
    const signers = d.signers.map((s) => (s === who ? { ...s, signature: own?.signature ?? null, stamp: lent ? own?.stamp ?? null : null, at, contact: contactOf(accounts.findUserById(input.userId)), behalf: { id: me.id, name: nameOf(me) } } : s));
    const finished = await putSignatures(me, d, signers, behalfLine(who));
    log(me, "signed_on_behalf", d, { onBehalfOf: who.name, position: who.position, officialId: who.userId, withTheirSignature: lent });
    tell(me, [who.userId], "A document was signed on your behalf", `${d.title}. ${behalfLine(who)}.${lent ? " Your saved signature was printed on it, as you allowed. You can stop this where you save your signature." : ""}`);
    return { finished };
  }),
  setTestPeriod: signedIn.input(z.object({ on: z.boolean() })).mutation(({ ctx: { me }, input }) => {
    if (me.role !== "superadmin") throw fail("FORBIDDEN", "Only the super admin can change this.");
    store.setTestPeriod(input.on);
    void logAuditForUser(me, "document.test_period", { category: "admin", entityType: "setting", after: { on: input.on } });
  }),
  /** Sends the signed PDF, or sends it again. */
  email: official.input(z.object({ id, to: z.email("The email address is not complete").max(320) })).mutation(async ({ ctx: { me }, input }) => {
    const d = open(input.id, me);
    if (!mayMail(d, me)) throw fail("BAD_REQUEST", "Only a signed document can be emailed, by the person who prepared it or signed it.");
    const why = await mailDocument(d, me, input.to);
    if (why) throw fail("BAD_REQUEST", `${why}.`);
  }),
  /** A signatory who won't sign as it is says why; every signature on it is cleared. */
  sendBack: signedIn.input(z.object({ id, note: z.string().trim().min(3, "Say what should change").max(1000) })).mutation(({ ctx: { me }, input }) => {
    const d = open(input.id, me);
    if (!waits(d, me)) throw fail("BAD_REQUEST", "This document isn't waiting for your signature.");
    store.updateDocument(d.id, { ...cleared(d), log: [...d.log, store.line(nameOf(me), `Sent back: ${input.note}`)] });
    log(me, "sent_back", d, { note: input.note });
  }),
  recall: official.input(z.object({ id })).mutation(({ ctx: { me }, input }) => {
    const d = open(input.id, me);
    if (!owns(d, me) || d.status !== "signing") throw fail("BAD_REQUEST", "Only a document that is waiting for signatures can be taken back.");
    store.updateDocument(d.id, { ...cleared(d), log: [...d.log, store.line(nameOf(me), "Taken back to draft. Signatures were cleared.")] });
    log(me, "recalled", d);
  }),
  cancel: official.input(z.object({ id, reason: z.string().trim().min(3, "Enter the reason").max(500) })).mutation(({ ctx: { me }, input }) => {
    const d = open(input.id, me);
    if (d.status === "cancelled" || !(d.number || d.status === "final")) throw fail("BAD_REQUEST", "This document can't be cancelled.");
    if (!owns(d, me) && !d.signers.some((s) => s.as === "signer" && s.userId === me.id)) throw fail("FORBIDDEN", "Only the person who prepared it, a signatory or the President can cancel it.");
    store.updateDocument(d.id, { status: "cancelled", log: [...d.log, store.line(nameOf(me), `Cancelled: ${input.reason}`)] });
    log(me, "cancelled", d, { reason: input.reason });
  }),
  /** The person who prepared it deletes what was never signed by everyone; the President and the super admin delete anything. The audit log keeps what it was. */
  remove: official.input(z.object({ ids })).mutation(async ({ ctx: { me }, input }) => {
    const list = Array.from(new Set(input.ids)).map((i) => open(i, me)), kept = list.find((d) => !deletes(d, me));
    if (kept) throw fail("FORBIDDEN", `"${kept.title}" is signed. Only the National President and the super admin can delete it. You can cancel it instead.`);
    for (const d of list) {
      store.removeDocument(d.id);
      log(me, "removed", d, { title: d.title, status: d.status, for: d.recipient.name, on: d.on });
    }
    await deleteEvidence(list.flatMap((d) => [d.file, d.copy]).filter((f): f is NonNullable<typeof f> => Boolean(f)));
    return { removed: list.length };
  }),
  /** The President adds other signatories and appoints the contact person. */
  invite: president.input(z.object({ id, invited: z.array(id).max(8), contactId: id.nullable() })).mutation(({ ctx: { me }, input }) => {
    const d = open(input.id, me);
    if (d.status !== "draft" && d.status !== "signing") throw fail("BAD_REQUEST", "This document is finished, so signatories can't change.");
    const fixed = d.signers.filter((s) => s.as === "signer");
    const keep = (userId: number, as: "invited" | "contact") => d.signers.find((s) => s.userId === userId && s.as === as) ?? entry(must(accounts.findUserById(userId), "Only active members and officials in office can sign."), as);
    const invited = Array.from(new Set(input.invited)).filter((u) => u !== input.contactId && !fixed.some((s) => s.userId === u)).map((u) => keep(u, "invited"));
    const contact = input.contactId ? [keep(input.contactId, "contact")] : [];
    const gone = d.signers.find((s) => s.as !== "signer" && s.at && ![...invited, ...contact].includes(s));
    if (gone) throw fail("BAD_REQUEST", `${gone.name} has already signed. Take the document back to draft first.`);
    const signers = [...fixed, ...invited, ...contact];
    if (d.status === "signing" && signers.every((s) => s.at)) throw fail("BAD_REQUEST", "Everyone left has signed already. Take the document back to draft, then send it again.");
    store.updateDocument(d.id, { signers, log: [...d.log, store.line(nameOf(me), `Signatories: ${[...invited, ...contact].map((s) => `${s.name}${s.as === "contact" ? " (contact person)" : ""}`).join(", ") || "only those required"}`)] });
    log(me, "invited", d, { signers: signers.map((s) => s.name) });
    if (d.status === "signing") tell(me, signers.filter((s) => !d.signers.includes(s)).map((s) => s.userId), "A document is waiting for your signature", "Open My achievements in the portal to read and sign it.");
  }),

  pdf: signedIn.input(z.object({ id, copy: z.boolean().default(false) })).mutation(async ({ ctx: { me }, input }) => {
    const d = open(input.id, me), file = input.copy ? d.copy : d.file;
    if (!file) return { name: "preview.pdf", data: (await store.drawDocument(d, false, undefined, signingAs(d, d.createdBy.id))).toString("base64") };
    const data = await store.picture(file.key);
    if (!data) throw fail("NOT_FOUND", "The saved PDF could not be found.");
    return { name: file.name, data: data.toString("base64") };
  }),
  /** A document that was signed on paper or before the portal. */
  register: official.input(z.object({ document: signedInput, file: pdfFile })).mutation(async ({ ctx: { me }, input }) => {
    const { number, signers, ...rest } = input.document;
    needType(me, rest.type);
    checkPeople(rest);
    if (number && store.hasNumber(number)) throw fail("CONFLICT", `${number} is already in the register.`);
    const [file] = await saveEvidence([input.file]);
    const [d] = store.addDocuments([{ ...rest, body: "", signerId: null, createdBy: { id: me.id, name: nameOf(me), position: me.officialPosition ?? "" } }]);
    store.updateDocument(d.id, { number: number || store.nextNumber(d), status: "final", uploaded: true, file, finalAt: new Date().toISOString(), signers: signers.map((s) => ({ ...s, userId: null, as: "signer", signature: null, stamp: null, at: null })), log: [store.line(nameOf(me), "Added to the register with its signed PDF")] });
    log(me, "registered", store.findDocument(d.id)!);
    return { id: d.id };
  }),
  attachCopy: partnerships.input(z.object({ id, file: pdfFile })).mutation(async ({ ctx: { me }, input }) => {
    const d = open(input.id, me);
    if (d.type !== "mou" || d.status !== "final") throw fail("BAD_REQUEST", "Only a signed MOU takes the copy with the partner's signature.");
    const [copy] = await saveEvidence([input.file]);
    store.updateDocument(d.id, { copy, log: [...store.findDocument(d.id)!.log, store.line(nameOf(me), "Added the copy signed by the partner")] });
    log(me, "copy_added", d);
  }),

  signature: signedIn.query(async ({ ctx: { me } }) => {
    const own = store.ownSignature(me.id), show = async (key: string | null) => { const b = await store.picture(key); return b && `data:image/${b[0] === 0xff ? "jpeg" : "png"};base64,${b.toString("base64")}`; };
    return own && { signature: await show(own.signature), stamp: await show(own.stamp), lend: Boolean(own.lend), testPeriod: store.testPeriod() };
  }),
  /** What is printed under my signature. */
  contact: signedIn.query(({ ctx: { me } }) => contactOf(me)),
  saveContact: signedIn.input(signerContact).mutation(({ ctx: { me }, input }) => {
    store.saveContact(me.id, input);
    void logAuditForUser(me, "document.contact_saved", { category: "admin", entityType: "user", entityId: me.id });
  }),
  /** A person decides this for their own signature only. */
  lendSignature: signedIn.input(z.object({ on: z.boolean() })).mutation(({ ctx: { me }, input }) => {
    if (!store.ownSignature(me.id)) throw fail("BAD_REQUEST", "Save your signature first.");
    store.lendSignature(me.id, input.on);
    void logAuditForUser(me, input.on ? "document.signature_lent" : "document.signature_lending_stopped", { category: "admin", entityType: "user", entityId: me.id });
    return { on: input.on };
  }),
  saveSignature: signedIn.input(z.object({ signature: z.string().max(2_100_000), stamp: z.string().max(2_100_000).nullable().optional() })).mutation(async ({ ctx: { me }, input }) => {
    if (!inOffice(me) && !hasFullAccess(me) && !offices().has(me.id) && !store.waitingFor(me.id).length) throw fail("FORBIDDEN", "You can save a signature when a document is waiting for you to sign.");
    pictureFile("signature", input.signature);
    if (input.stamp) pictureFile("stamp", input.stamp);
    await store.saveOwnSignature(me.id, input.signature, input.stamp);
    void logAuditForUser(me, "document.signature_saved", { category: "admin", entityType: "user", entityId: me.id });
  }),

  /** Which position may issue which kind of document. */
  table: official.query(() => ISSUER_POSITIONS.map((p) => ({ position: p, label: OFFICIAL_POSITION_LABELS[p], types: typesFor({ role: "official", officialPosition: p }, store.issuerTable()) }))),
  setTable: president.input(z.object({ position: z.enum(ISSUER_POSITIONS as [OfficialPosition, ...OfficialPosition[]]), types: z.array(documentType).max(20) })).mutation(({ ctx: { me }, input }) => {
    if (input.position === "president") throw fail("BAD_REQUEST", "The President can always issue every kind.");
    const before = typesFor({ role: "official", officialPosition: input.position }, store.issuerTable()), types = Array.from(new Set(input.types));
    store.setIssuerTypes(input.position, types);
    void logAuditForUser(me, "document.permissions_changed", { category: "admin", entityType: "position", before: { position: input.position, types: before }, after: { position: input.position, types } });
  }),

  partners: official.query(({ ctx: { me } }) => {
    if (!seesAll(me) && !mine(me).includes("mou")) return null;
    const mous = store.listDocuments().filter((d) => d.type === "mou" && d.status !== "draft");
    return { mayEdit: mine(me).includes("mou"), today: today(), partners: store.listPartners().map((p) => ({ ...p, mous: mous.filter((d) => d.partnerId === p.id).map((d) => ({ ...row(d, me), contact: d.signers.find((s) => s.as === "contact")?.name ?? null, opens: sees(d, me) })) })) };
  }),
  /** Reads a list of past MOUs and says what is missing. Adding them goes through savePartner and register. */
  checkMous: partnerships.input(z.object({ text: z.string().max(500_000) })).mutation(({ input }) => {
    const [heading = [], ...rows] = parseTable(input.text).filter((r) => r.some((c) => c.trim())), heads = heading.map((h) => h.trim().toLowerCase());
    if (!heads.includes("partner") || !heads.includes("file")) throw fail("BAD_REQUEST", "The heading row is missing. Download the sample file to see the columns.");
    if (rows.length > 100) throw fail("BAD_REQUEST", "Import at most 100 MOUs at a time.");
    const people = (t: string) => t.split(";").map((p) => p.trim()).filter(Boolean).map((p) => { const [name, ...position] = p.split(","); return { name: name.trim(), position: position.join(",").trim() }; });
    return rows.map((row, n) => {
      const v = (key: string) => row[heads.indexOf(key)]?.trim() ?? "", day = (key: string) => { const d = parseDate(v(key)); return d ? d.toISOString().slice(0, 10) : null; };
      const name = v("partner"), from = day("starts") ?? day("date"), ours = people(v("signed by msa-pakistan")), theirs = people(v("signed by partner"));
      const kind = Object.entries(PARTNER_KINDS).find(([, l]) => l.toLowerCase() === v("kind").toLowerCase())?.[0] ?? "other";
      const known = store.listPartners().find((p) => p.name.toLowerCase() === name.toLowerCase());
      const partner = partnerInput.safeParse({ name, kind, website: v("website") || null, contact: "", notes: "", history: [] });
      const document = signedInput.safeParse({ type: "mou", on: day("date") ?? from, term: from ? termOn(from) : "", title: v("about"), recipient: { name, detail: "", userId: null }, position: "", council: "", group: null, partnerId: 1, from, until: day("ends"), number: v("number"), signers: [...ours, ...theirs] });
      const problem = !ours.length || !theirs.length ? "Left out: it has to be signed by both parties" : v("ends") && !day("ends") ? "The end date can't be read" : !partner.success ? partner.error.issues[0].message : !document.success ? document.error.issues[0].message
        : v("number") && store.hasNumber(v("number")) ? "Already in the register" : store.listDocuments().some((d) => known && d.type === "mou" && d.partnerId === known.id && d.from === from && d.status === "final") ? "Already in the register" : null;
      return { line: n + 2, name: name || `Row ${n + 2}`, file: v("file"), partnerId: known?.id ?? null, problem, ready: problem || !partner.success || !document.success ? null : { partner: partner.data, document: document.data } };
    });
  }),
  savePartner: partnerships.input(z.object({ id: id.nullable(), partner: partnerInput })).mutation(({ ctx: { me }, input }) => {
    if (input.id && !store.findPartner(input.id)) throw fail("NOT_FOUND", "This partner was removed. Reload the page.");
    if (store.listPartners().some((p) => p.id !== input.id && p.name.toLowerCase() === input.partner.name.toLowerCase())) throw fail("CONFLICT", "This partner is already in the list.");
    const saved = store.savePartner(input.id, input.partner);
    void logAuditForUser(me, input.id ? "partner.updated" : "partner.added", { category: "admin", entityType: "partner", entityId: saved, after: { name: input.partner.name } });
    return { id: saved };
  }),
  removePartner: partnerships.input(z.object({ id })).mutation(({ ctx: { me }, input }) => {
    if (store.listDocuments().some((d) => d.partnerId === input.id)) throw fail("BAD_REQUEST", "This partner has documents in the register, so it stays in the list.");
    const before = store.findPartner(input.id);
    if (before?.papers?.length) throw fail("BAD_REQUEST", "Remove this partner's letters and emails first.");
    store.removePartner(input.id);
    void logAuditForUser(me, "partner.removed", { category: "admin", entityType: "partner", entityId: input.id, before: { name: before?.name } });
  }),

  /** Signed letters the website's verification page knows, in its import format. */
  websiteList: official.query(({ ctx: { me } }) => {
    if (!seesAll(me)) throw fail("FORBIDDEN", "Only the President, the Supervising Council and the VPM can export the register.");
    const docs = store.listDocuments().filter((d) => d.status === "final" && WEBSITE[d.type] && /^[A-Z0-9/_.-]{3,64}$/i.test(d.number ?? ""));
    return { count: docs.length, csv: websiteCsv(docs.map((d) => ({ ref_no: d.number!, doc_type: WEBSITE[d.type]!(d), holder_name: d.recipient.name, title: isService(d.type) ? `${d.position}, ${d.term}` : d.title, local_council: d.council, issue_date: d.on, expiry_date: "", issuing_officer: d.signers[0] ? `${d.signers[0].name}, ${d.signers[0].position}` : "" }))) };
  }),

  /** Anyone with the QR code of a signed document. */
  verify: rateLimitedProcedure(40, 15 * 60 * 1000).input(z.object({ number: z.string().min(1).max(64), token: z.string().min(1).max(64) })).query(({ input }) => {
    const d = store.verifyDocument(input.number, input.token);
    return d ? { valid: true as const, cancelled: d.status === "cancelled", kind: DOCUMENT_TYPES[d.type].label, number: d.number!, title: d.title, name: d.type === "mou" ? store.findPartner(d.partnerId)?.name ?? d.recipient.name : d.recipient.name, on: d.on, until: d.until, signers: d.signers.map((s) => `${s.name}, ${s.position}${s.behalf ? ` (${behalfLine(s)})` : ""}`) } : { valid: false as const };
  }),
});

/** Back to draft: the required signatories are worked out again, the invited ones stay, unsigned. */
function cleared(d: OfficialDocument): Partial<OfficialDocument> {
  return { status: "draft", signers: d.signers.filter((s) => s.as !== "signer").map((s) => ({ ...s, signature: null, stamp: null, at: null, behalf: null })) };
}
