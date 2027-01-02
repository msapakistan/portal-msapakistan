/** What councils ticked off in their work to do: by council, then by piece of work. */
import { registerSnapshotStore } from "./snapshotStore";

type Ticks = Record<string, { on: string; by: string }>;
let state: { done: Record<string, Ticks> } = { done: {} };
const save = registerSnapshotStore("council-work", () => state, (saved: Partial<typeof state>) => { state = { done: saved.done ?? {} }; });
export function resetCouncilWorkForTests(): void { state = { done: {} }; }

export const ticksOf = (institute: string): Ticks => (Object.hasOwn(state.done, institute) ? state.done[institute] : {});
export function tick(institute: string, id: string, value: { on: string; by: string } | null): void {
  const { [id]: _before, ...rest } = ticksOf(institute);
  state = { done: { ...state.done, [institute]: value ? { ...rest, [id]: value } : rest } };
  save();
}
