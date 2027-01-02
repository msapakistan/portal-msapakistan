/** A slide as the portal shows it on the screen: the same boxes, words and pictures as in the PowerPoint file, in pixels of 1280 by 720. */
export const SCENE_W = 1280, SCENE_H = 720;
export type SceneEffect = "fade" | "wipe" | "rise" | "zoom";
export type SceneForm = "rect" | "round" | "leaf" | "ellipse" | "pill" | "arch" | "slant";
export type SceneWords = { text: string; /** In points. */ size: number; colour?: string; grad?: [string, string]; bold?: boolean; italic?: boolean; font?: "head" | "tall"; caps?: boolean; align?: "l" | "ctr" | "r"; after?: number; wide?: number; bullet?: boolean; line?: number };
type Common = { box: [x: number, y: number, w: number, h: number]; form?: SceneForm; effect?: SceneEffect; /** Milliseconds after the slide opens. */ at?: number; clear?: number };
/** The words of the slide that a box shows: a field, one box of the slide (title, text or both), or several boxes at once. */
export type SceneSource = "title" | "lead" | "cards" | { card: number; part: "title" | "text" | "both" };
export type SceneItem =
  | (Common & { kind: "box"; words: SceneWords[]; fill?: string; grad?: [string, string]; edge?: string; anchor?: "t" | "ctr" | "b"; inset?: [number, number]; /** Goes to this slide when pressed. */ goTo?: number; from?: SceneSource })
  | (Common & { kind: "picture"; file: string; name: string; cover?: boolean; soft?: number });
export type Scene = { title: string; back: string; dark: boolean; notes: string; items: SceneItem[] };
