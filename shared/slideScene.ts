/** A slide as the portal shows it on the screen: the same boxes, words and pictures as in the PowerPoint file, in pixels of 1280 by 720. */
export const SCENE_W = 1280, SCENE_H = 720;
export type SceneEffect = "fade" | "wipe" | "rise" | "zoom";
export type SceneForm = "rect" | "round" | "leaf" | "ellipse" | "pill" | "arch" | "slant";
export type SceneWords = { text: string; /** In points. */ size: number; colour?: string; grad?: [string, string]; bold?: boolean; italic?: boolean; font?: "head" | "tall"; caps?: boolean; align?: "l" | "ctr" | "r"; after?: number; wide?: number; bullet?: boolean; line?: number };
type Common = { box: [x: number, y: number, w: number, h: number]; form?: SceneForm; effect?: SceneEffect; /** Milliseconds after the slide opens. */ at?: number; clear?: number };
export type SceneItem =
  | (Common & { kind: "box"; words: SceneWords[]; fill?: string; grad?: [string, string]; edge?: string; anchor?: "t" | "ctr" | "b"; inset?: [number, number]; /** Goes to this slide when pressed. */ goTo?: number })
  | (Common & { kind: "picture"; file: string; name: string; cover?: boolean; soft?: number });
export type Scene = { title: string; back: string; dark: boolean; notes: string; items: SceneItem[] };
export type SceneShow = { scenes: Scene[]; /** Pictures as data addresses, each once. */ pictures: Record<string, string> };
