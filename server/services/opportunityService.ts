/** Opportunities and the applications members send for them. */
import type { Application, ApplicationStatus, Endorsement, Opportunity, OpportunityInput } from "@shared/opportunities";
import { registerSnapshotStore } from "./snapshotStore";

type State = { nextId: number; opportunities: Opportunity[]; applications: Application[] };
const initial = (): State => ({ nextId: 1, opportunities: [], applications: [] });
let state = initial();
const save = registerSnapshotStore("opportunities", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });

export function resetOpportunitiesForTests(): void {
  state = initial();
}

/** Newest first. */
export const listOpportunities = (): Opportunity[] => [...state.opportunities].sort((a, b) => b.id - a.id);
export const findOpportunity = (id: number) => state.opportunities.find((o) => o.id === id);
export const applicationsFor = (opportunityId: number): Application[] => state.applications.filter((a) => a.opportunityId === opportunityId);
export const applicationsOf = (userId: number): Application[] => state.applications.filter((a) => a.userId === userId).sort((a, b) => b.id - a.id);
export const findApplication = (id: number) => state.applications.find((a) => a.id === id);
export const waitingApplications = (): number => state.applications.filter((a) => a.status === "submitted").length;

export function addOpportunity(input: OpportunityInput, createdBy: string): Opportunity {
  const row = { ...input, id: state.nextId, createdAt: new Date().toISOString(), createdBy };
  state = { ...state, nextId: state.nextId + 1, opportunities: [...state.opportunities, row] };
  save();
  return row;
}
export function updateOpportunity(id: number, input: OpportunityInput): void {
  state = { ...state, opportunities: state.opportunities.map((o) => (o.id === id ? { ...o, ...input } : o)) };
  save();
}
export function removeOpportunity(id: number): void {
  state = { ...state, opportunities: state.opportunities.filter((o) => o.id !== id) };
  save();
}

/** A new application, replacing one the member took back. */
export function apply(input: Pick<Application, "opportunityId" | "userId" | "text" | "cvId" | "council" | "posts">): Application {
  const row: Application = { ...input, id: state.nextId, status: "submitted", note: "", appliedAt: new Date().toISOString(), decidedAt: null, decidedBy: null };
  const others = state.applications.filter((a) => !(a.opportunityId === input.opportunityId && a.userId === input.userId && a.status === "withdrawn"));
  state = { ...state, nextId: state.nextId + 1, applications: [...others, row] };
  save();
  return row;
}
export function moveApplication(id: number, status: ApplicationStatus, by: string | null, note = "", more: Pick<Application, "post" | "interview"> = {}): void {
  state = { ...state, applications: state.applications.map((a) => (a.id === id ? { ...a, ...more, status, note, decidedAt: new Date().toISOString(), decidedBy: by } : a)) };
  save();
}
export function endorseApplication(id: number, endorsement: Endorsement): void {
  state = { ...state, applications: state.applications.map((a) => (a.id === id ? { ...a, endorsement } : a)) };
  save();
}
/** Applications for council positions sent by members of one council. */
export const councilApplications = (institute: string): Application[] => state.applications.filter((a) => a.council === institute && a.status !== "withdrawn").sort((a, b) => b.id - a.id);
