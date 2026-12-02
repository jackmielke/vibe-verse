/**
 * Vibe City's presence budget.
 *
 * Supabase allows a client five presence updates per 30 seconds and closes
 * the whole channel on the sixth: presence, positions and chat all stop. That
 * is how two players stood in the same spot without seeing each other
 * (Dec 2 2026). These pin the two halves of the fix: presence writes are
 * coalesced under the limit however busy arrival is, and a closed channel
 * comes back on its own.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

type Status = "SUBSCRIBED" | "CLOSED" | "CHANNEL_ERROR" | "TIMED_OUT";
type FakeChannel = {
  tracks: { at: number; meta: Record<string, unknown> }[];
  fire: (s: Status) => void;
  removed: boolean;
};
const channels: FakeChannel[] = [];

vi.mock("@/integrations/supabase/client", () => {
  const make = () => {
    let cb: ((s: Status) => void) | null = null;
    const fc: FakeChannel = { tracks: [], fire: (s) => cb?.(s), removed: false };
    const ch = {
      on: () => ch,
      subscribe: (f: (s: Status) => void) => { cb = f; return ch; },
      track: (meta: Record<string, unknown>) => { fc.tracks.push({ at: Date.now(), meta }); return Promise.resolve("ok"); },
      send: () => Promise.resolve("ok"),
      presenceState: () => ({}),
      __fake: fc,
    };
    channels.push(fc);
    return ch;
  };
  return {
    supabase: {
      channel: make,
      removeChannel: (ch: { __fake: FakeChannel }) => { ch.__fake.removed = true; return Promise.resolve("ok"); },
    },
  };
});

const { createMultiplayer } = await import("@/components/city/multiplayer");

const me = (char: string) => ({ x: 0, y: 0, z: 0, yaw: 0, air: false, char });

describe("Vibe City presence", () => {
  beforeEach(() => { vi.useFakeTimers(); channels.length = 0; });
  afterEach(() => { vi.useRealTimers(); });

  const open = () => createMultiplayer({
    scene: new THREE.Scene(),
    characterUrl: () => undefined,
    name: "pilot",
    onChat: () => {},
    onPeers: () => {},
  });

  it("stays under five presence updates per 30 seconds through a busy arrival", () => {
    const mp = open();
    const ch = channels[0];
    ch.fire("SUBSCRIBED");
    // Everything a signed-in player does in their first minute.
    mp.setUserId("user-1");
    mp.setName("Jack");
    mp.update(0.016, me("Flux"));
    mp.setName("Jack M");
    vi.advanceTimersByTime(200);
    mp.update(0.016, me("Robot"));
    mp.sendTimeMode(false);
    for (let t = 0; t < 60; t++) {
      vi.advanceTimersByTime(1000);
      mp.update(0.016, me(t % 3 ? "Robot" : "Pug"));
      if (t % 5 === 0) mp.sendTimeMode(t % 2 === 0);
    }
    vi.advanceTimersByTime(30000);
    const at = ch.tracks.map((t) => t.at);
    for (const start of at) {
      expect(at.filter((x) => x >= start && x < start + 30000).length).toBeLessThanOrEqual(5);
    }
    // ...and the last thing presence says is the truth.
    const last = ch.tracks[ch.tracks.length - 1].meta;
    expect(last.name).toBe("Jack M");
    expect(last.userId).toBe("user-1");
    mp.dispose();
  });

  it("does not spend an update on nothing", () => {
    const mp = open();
    const ch = channels[0];
    ch.fire("SUBSCRIBED");
    vi.advanceTimersByTime(1000);
    mp.update(0.016, me("Flux"));
    vi.advanceTimersByTime(60000);
    const n = ch.tracks.length;
    for (let i = 0; i < 20; i++) { vi.advanceTimersByTime(2000); mp.update(0.016, me("Flux")); }
    expect(ch.tracks.length).toBe(n);
    expect(ch.tracks[n - 1].meta.char).toBe("Flux");
    mp.dispose();
  });

  it("rejoins by itself when the channel is closed", () => {
    const mp = open();
    channels[0].fire("SUBSCRIBED");
    channels[0].fire("CLOSED");
    vi.advanceTimersByTime(2500);
    expect(channels.length).toBe(2);
    expect(channels[0].removed).toBe(true);
    channels[1].fire("SUBSCRIBED");
    vi.advanceTimersByTime(8000);
    expect(channels[1].tracks.length).toBeGreaterThan(0);
    // The replaced channel's late callbacks change nothing.
    channels[0].fire("CLOSED");
    vi.advanceTimersByTime(60000);
    expect(channels.length).toBe(2);
    mp.dispose();
  });
});
