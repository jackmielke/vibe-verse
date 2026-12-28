/**
 * Takes Vibe City's camera through the lounge's door. While it runs, the city
 * and the photoreal room are both drawn, from the same eye in the same tick:
 * going in, the room's page is clear everywhere but the doorway; coming out, it
 * is clear only where the open door shows the deck. The moment the eye is past
 * the wall one of them covers everything, and the other can stop.
 */
import * as THREE from "three";
import { approach, approachTime, BEFORE, goingIn, goingOut, IN, OUT, WALL, wayRound, ease, nearYaw, type Pose } from "./crossing";

export interface RoomFrame extends Pose { open: number; lever: number; /** How much of the room's picture is up, 0 to 1. */ show: number; way: "in" | "out" }
/** The photoreal room, from out here (engine.ts). */
export interface RoomLink { ready(): boolean; hour(t: number): void; drive(f: RoomFrame, dt: number): void; /** You are inside: the room runs itself, and shuts its door behind you. */ land(): void; latch(): void; stand: { x: number; z: number } }
export interface ThresholdEvents { /** You are in: the city can stop. */ onIn(): void; /** Over the step: the player goes here, the room is not needed. */ onOut(): void; /** Hands are free again. */ onFree(): void; /** At the door, and the room is still on its way. */ onWait(waiting: boolean): void }
type Phase = "idle" | "approach" | "in" | "out" | "back";
export interface Threshold {
  goIn(e: ThresholdEvents): void; goOut(from: Pose, link: RoomLink, e: ThresholdEvents): void; link(l: RoomLink | null): void; cancel(): void;
  /** Hands off the player. */ holds(): boolean; /** The camera is in somebody's head. */ hides(): boolean; busy(): boolean;
  /** After the city has put its own camera where it wants it. True if this one took it. */ frame(dt: number): boolean;
  dispose(): void;
}
interface Pavilion { openUp(leaf: boolean, room: boolean): void }

export function createThreshold(camera: THREE.PerspectiveCamera, origin: THREE.Vector3, pavilion: Pavilion): Threshold {
  let phase: Phase = "idle", t = 0, show = 0, waited = false, from: Pose | null = null, way: [number, number][] = [], last: Pose | null = null, room: RoomLink | null = null, on: ThresholdEvents | null = null, latched = false, pinned: number | null = null; const to = new THREE.Vector3(), f = new THREE.Vector3();
  const read = (): Pose => { camera.getWorldDirection(f); return { x: camera.position.x - origin.x, y: camera.position.y - origin.y, z: camera.position.z - origin.z, yaw: Math.atan2(-f.z, -f.x), pitch: Math.asin(Math.max(-1, Math.min(1, f.y))), fov: camera.fov }; };
  const put = (p: Pose) => { const c = Math.cos(p.pitch); camera.position.set(origin.x + p.x, origin.y + p.y, origin.z + p.z); camera.up.set(0, 1, 0); camera.lookAt(to.set(camera.position.x - Math.cos(p.yaw) * c, camera.position.y + Math.sin(p.pitch), camera.position.z - Math.sin(p.yaw) * c)); if (camera.fov !== p.fov) { camera.fov = p.fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); last = p; };
  const wait = (w: boolean) => { if (w !== waited) { waited = w; on?.onWait(w); } };
  const enter = (p: Phase) => { phase = p; t = 0; };
  const api: Threshold = {
    goIn(e) { if (phase !== "idle") return; on = e; show = 0; latched = false; from = null; pinned = null; enter("approach"); },
    goOut(p, link, e) { on = e; room = link; from = p; show = 1; latched = false; pinned = null; pavilion.openUp(true, true); enter("out"); },
    link(l) { room = l; },
    cancel() { if (phase !== "approach") return; wait(false); pavilion.openUp(false, false); enter("back"); },
    holds: () => phase !== "idle" && phase !== "back", hides: () => phase === "approach" || phase === "in" || phase === "out", busy: () => phase !== "idle",
    frame(dt) {
      if (phase === "idle") return false; const aspect = camera.aspect; t = pinned ?? t + dt;
      if (phase === "approach") {
        if (!from) { from = read(); way = wayRound(from.x, from.z); t = pinned ?? 0; } const T = approachTime(way), up = !!room?.ready(); const p = approach(from, way, t, aspect);
        // Somebody waiting at a door breathes.
        if (t > T) { const w = t - T; p.y += Math.sin(w * 1.7) * 0.004; wait(!up && w > 0.35); } put(p);
        if (up && t > T * 0.7 && p.x > BEFORE.x - 0.6) { show = Math.min(1, show + dt / 0.4); room!.drive({ ...p, open: 0, lever: 0, show: ease(show), way: "in" }, dt); if (show >= 1 && t >= T) { wait(false); pavilion.openUp(true, true); enter("in"); } }
        return true;
      }
      if (phase === "in") {
        if (!latched) { latched = true; room?.latch(); } const s = goingIn(Math.min(t, IN.end), aspect); put(s.pose); room?.drive({ ...s.pose, open: s.open, lever: s.lever, show: 1, way: "in" }, dt);
        if (t >= IN.end) { enter("idle"); room?.land(); on?.onIn(); } return true;
      }
      if (phase === "out") {
        if (!latched && t > 0.6) { latched = true; room?.latch(); } const s = goingOut(from!, room?.stand ?? { x: 4, z: -3.72 }, Math.min(t, OUT.end), aspect); put(s.pose);
        room?.drive({ ...s.pose, open: s.open, lever: s.lever, show: s.pose.x < WALL.in - 0.02 ? 1 : 0, way: "out" }, dt);
        if (t >= OUT.end) { enter("back"); from = last; room = null; on?.onOut(); } return true;
      }
      // Back behind your shoulder, wherever the city wants its camera by now.
      const a = last ?? read(), b = read(), k = ease(t / 1.25); if (k >= 1) { enter("idle"); pavilion.openUp(false, false); on?.onFree(); return false; }
      const mix = (u: number, v: number) => u + (v - u) * k; const keep = last; put({ x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), yaw: mix(a.yaw, nearYaw(a.yaw, b.yaw)), pitch: mix(a.pitch, b.pitch), fov: mix(a.fov, b.fov) }); last = keep; return true;
    },
    dispose() { const w = window as unknown as { __threshold?: unknown }; if (w.__threshold === hook) delete w.__threshold; },
  };
  /** For scripts: hold any moment of the walk still (seconds into the phase), or let it run. */
  const hook = { state: () => ({ phase, t, show, ready: !!room?.ready(), pose: last }), pin(at: number | null) { pinned = at; if (at !== null) t = at; }, phase(p: Phase) { enter(p); if (p === "in") pavilion.openUp(true, true); } };
  (window as unknown as { __threshold?: typeof hook }).__threshold = hook;
  return api;
}
