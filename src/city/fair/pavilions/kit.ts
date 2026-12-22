/**
 * The toolkit a Builders' Row pavilion is filled with.
 *
 * Each hall on Builders' Row (Vibe '64, src/city/fair) belongs to one
 * builder, and what stands inside it is one file in this folder. That file
 * gets this kit and nothing else, so a build can fill a hall without
 * touching the fair, the city or anybody else's hall.
 *
 * Coordinates are the hall's own: the floor is y = 0, x runs -4.6 to 4.6
 * across, z runs -5.6 (the back wall) to 5.6 (the door). Labels face the
 * door. No real lights (Vibe City budgets them): use `glow` for things that
 * shine.
 */
import type * as THREE_NS from "three";

export interface PavilionKit {
  THREE: typeof THREE_NS;
  /** A box centred at x, y, z. `glow` 0..3 makes it shine. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, o?: { glow?: number; yaw?: number }): THREE_NS.Mesh;
  ball(r: number, x: number, y: number, z: number, color: number, o?: { glow?: number }): THREE_NS.Mesh;
  /** A cylinder (or a cone with rTop 0) standing on y. */
  cylinder(rTop: number, rBottom: number, h: number, x: number, y: number, z: number, color: number, o?: { glow?: number }): THREE_NS.Mesh;
  /** A sign facing the door. */
  label(text: string, x: number, y: number, z: number, o?: { w?: number; h?: number; color?: string; bg?: string; sub?: string }): THREE_NS.Mesh;
  /** Anything else built with THREE: added to the hall. */
  add<T extends THREE_NS.Object3D>(o: T): T;
  /** Called every frame while somebody is near the fair: t is seconds since it opened. */
  tick(fn: (t: number, dt: number) => void): void;
  night(): boolean;
}

export interface PavilionDef {
  /** Stable id: the file name. */
  id: string;
  /** Who it belongs to, as it reads over the door. Empty for an open hall. */
  owner: string;
  title: string;
  tagline: string;
  /** The door frame and the sign. */
  accent: number;
  /** What the guestbook says when you press E at it (one at a time). */
  lines: string[];
  fill(kit: PavilionKit): void;
}
