/** The register of official letters and MOUs, each official's own signature, and the partners. */
import { randomBytes, timingSafeEqual } from "crypto";
import { DOCUMENT_TYPES, type DocumentInput, type DocumentType, type IssuerTable, type OfficialDocument, type Partner, type PartnerInput, type ServiceGroup, type Signer, type SignerContact } from "@shared/registry";
import { portalBaseUrl } from "./documentService";
import { readEvidence, saveEvidence } from "./memberEditRequestService";
import { letterTermFor } from "./letterDesignService";
import { renderRegistryPdf } from "./registryPdf";
import { registerSnapshotStore } from "./snapshotStore";
import { readTestPhaseFrom } from "./testPhase";

type Own = { signature: string; stamp: string | null; /** The person lets the super admin print them during the test period. */ lend?: boolean };
type State = { nextId: number; documents: OfficialDocument[]; partners: Partner[]; table: IssuerTable; signatures: Record<number, Own>; /** What each official prints under their signature. */ contacts: Record<number, SignerContact>; counters: Record<string, number>; /** While it runs, the super admin may sign on behalf of officials. */ testPeriod: boolean; /** Letters written while "email it" was ticked by default were untied from it once. */ mailIsAsked?: boolean };
const initial = (): State => ({ nextId: 1, documents: [], partners: [], table: {}, signatures: {}, contacts: {}, counters: {}, testPeriod: true, mailIsAsked: true });
let state = initial();
const save = registerSnapshotStore("official-documents", () => state, (saved: Partial<State>) => {
  state = { ...initial(), ...saved };
  if (saved.documents && !saved.mailIsAsked) state.documents = state.documents.map((d) => (d.mail && (d.status === "draft" || d.status === "signing") ? { ...d, mail: false } : d));
});
readTestPhaseFrom(() => state.testPeriod);
export function resetRegistryForTests(): void {
  state = initial();
}

export const issuerTable = (): IssuerTable => state.table;
export function setIssuerTypes(position: string, types: DocumentType[]): void {
  state = { ...state, table: { ...state.table, [position]: types } };
  save();
}

export const testPeriod = (): boolean => state.testPeriod;
export function setTestPeriod(on: boolean): void {
  state = { ...state, testPeriod: on };
  save();
}

/** Newest first. */
export const listDocuments = (): OfficialDocument[] => [...state.documents].sort((a, b) => b.id - a.id);
export const findDocument = (id: number) => state.documents.find((d) => d.id === id);
export const waitingFor = (userId: number): OfficialDocument[] => state.documents.filter((d) => d.status === "signing" && d.signers.some((s) => s.userId === userId && !s.at));

const now = () => new Date().toISOString();
export const line = (by: string, what: string) => ({ at: now(), by, what });
export type NewDocument = Omit<DocumentInput, "signerId"> & { signerId: number | null; createdBy: OfficialDocument["createdBy"] };
export function addDocuments(list: NewDocument[]): OfficialDocument[] {
  const made = list.map((d, i): OfficialDocument => ({
    ...d, id: state.nextId + i, number: null, token: randomBytes(18).toString("base64url"), status: "draft", signers: [], file: null, copy: null, uploaded: false, createdAt: now(), finalAt: null, log: [line(d.createdBy.name, "Prepared")],
  }));
  state = { ...state, nextId: state.nextId + made.length, documents: [...state.documents, ...made] };
  save();
  return made;
}
export function updateDocuments(changes: Map<number, Partial<OfficialDocument>>): void {
  state = { ...state, documents: state.documents.map((d) => (changes.has(d.id) ? { ...d, ...changes.get(d.id) } : d)) };
  save();
}
export const updateDocument = (id: number, change: Partial<OfficialDocument>): void => updateDocuments(new Map([[id, change]]));
export function removeDocument(id: number): void {
  state = { ...state, documents: state.documents.filter((d) => d.id !== id) };
  save();
}

const CODE: Record<ServiceGroup, string> = { eb: "TCE", team: "TCN", council: "TCL" };
/** MSAP/2026/APPT/0001. Four digits, so it never meets a number the website made itself (three digits). */
export function nextNumber(d: Pick<OfficialDocument, "type" | "on" | "group">): string {
  const prefix = `MSAP/${d.on.slice(0, 4)}/${d.type === "completion" && d.group ? CODE[d.group] : DOCUMENT_TYPES[d.type].code}`;
  let n = state.counters[prefix] ?? 0, number: string;
  do number = `${prefix}/${String(++n).padStart(4, "0")}`; while (hasNumber(number));
  state = { ...state, counters: { ...state.counters, [prefix]: n } };
  return number;
}
export const hasNumber = (number: string): boolean => state.documents.some((d) => d.number?.toUpperCase() === number.toUpperCase());

export const ownSignature = (userId: number): Own | null => state.signatures[userId] ?? null;
/** Older pictures stay, because signed letters use them. */
export async function saveOwnSignature(userId: number, signature: string, stamp: string | null | undefined): Promise<void> {
  const store = async (data: string) => (await saveEvidence([{ name: "signature", data }]))[0].key;
  const own = { signature: await store(signature), stamp: stamp === undefined ? ownSignature(userId)?.stamp ?? null : stamp && (await store(stamp)), lend: ownSignature(userId)?.lend ?? false };
  state = { ...state, signatures: { ...state.signatures, [userId]: own } };
  save();
}
/** Only ever called for the person's own account. */
export function lendSignature(userId: number, lend: boolean): void {
  const own = ownSignature(userId);
  if (!own) return;
  state = { ...state, signatures: { ...state.signatures, [userId]: { ...own, lend } } };
  save();
}
export const savedContact = (userId: number): SignerContact | null => state.contacts[userId] ?? null;
export function saveContact(userId: number, contact: SignerContact): void {
  state = { ...state, contacts: { ...state.contacts, [userId]: contact } };
  save();
}
export async function picture(key: string | null, cache?: Map<string, Buffer | null>): Promise<Buffer | null> {
  if (!key) return null;
  if (cache?.has(key)) return cache.get(key)!;
  const data = await readEvidence(key), made = data ? Buffer.from(data.slice(data.indexOf(",") + 1), "base64") : null;
  cache?.set(key, made);
  return made;
}

export const verifyLink = (d: Pick<OfficialDocument, "number" | "token">): string => `${portalBaseUrl()}/verify?d=${encodeURIComponent(d.number ?? "")}&t=${d.token}`;
/** The page as it is now; "not signed" is printed across it until everyone has. */
export async function drawDocument(d: Omit<OfficialDocument, "id" | "createdBy">, signed: boolean, cache = new Map<string, Buffer | null>(), signing: string | null = null): Promise<Buffer> {
  const pictures = new Map<Signer, { signature: Buffer | null; stamp: Buffer | null }>();
  for (const s of d.signers) if (s.at) pictures.set(s, { signature: await picture(s.signature, cache), stamp: d.noStamp ? null : await picture(s.stamp, cache) });
  return renderRegistryPdf({
    doc: d, ...(d.type === "completion" && { termNow: letterTermFor(new Date(`${d.on}T12:00:00Z`)).name.replace("/", "-") }), partner: state.partners.find((p) => p.id === d.partnerId)?.name ?? null, pictures, draft: !signed, signing,
    verifyUrl: signed && d.number ? verifyLink(d) : null,
  });
}
export const pdfUrl = (pdf: Buffer): string => `data:application/pdf;base64,${pdf.toString("base64")}`;

export function verifyDocument(number: string, token: string): OfficialDocument | null {
  const d = state.documents.find((x) => x.number === number && (x.status === "final" || x.status === "cancelled"));
  const a = Buffer.from(d?.token ?? "", "utf8"), b = Buffer.from(token, "utf8");
  return d && a.length === b.length && timingSafeEqual(a, b) ? d : null;
}

export const listPartners = (): Partner[] => [...state.partners].sort((a, b) => a.name.localeCompare(b.name));
export const findPartner = (id: number | null) => state.partners.find((p) => p.id === id);
export function savePartner(id: number | null, input: PartnerInput): number {
  const row = { ...input, history: [...input.history].sort((a, b) => b.on.localeCompare(a.on)) };
  if (id) state = { ...state, partners: state.partners.map((p) => (p.id === id ? { ...p, ...row, id } : p)) };
  else {
    id = state.nextId;
    state = { ...state, nextId: id + 1, partners: [...state.partners, { ...row, id }] };
  }
  save();
  return id;
}
export const updatePartner = (id: number, change: Partial<Partner>): void => {
  state = { ...state, partners: state.partners.map((p) => (p.id === id ? { ...p, ...change } : p)) };
  save();
};
export function newId(): number {
  state = { ...state, nextId: state.nextId + 1 };
  return state.nextId - 1;
}
export function removePartner(id: number): void {
  state = { ...state, partners: state.partners.filter((p) => p.id !== id) };
  save();
}
