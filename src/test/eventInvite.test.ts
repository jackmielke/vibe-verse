import { describe, expect, it } from "vitest";
import {
  MAX_CREDITS,
  MAX_GUESTS,
  MAX_HOURS,
  eventGrant,
  inviteClaims,
  mintInvite,
  peekInvite,
  verifyInvite,
} from "../../supabase/functions/vibe-build/invite";

const SECRET = "test-service-role-key";
const host = { hostId: "11111111-2222-3333-4444-555555555555", hostName: "Jack" };

describe("event invites", () => {
  it("round-trips a genuine invite", async () => {
    const now = Date.UTC(2026, 11, 9, 20);
    const claims = inviteClaims({ ...host, hours: 6, credits: 3, spawn: "bus", label: "Build night" }, now);
    const token = await mintInvite(SECRET, claims);
    const v = await verifyInvite(SECRET, token, now + 3600_000);
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.claims.h).toBe(host.hostId);
      expect(v.claims.c).toBe(3);
      expect(v.claims.s).toBe("bus");
      expect(v.claims.e).toBe(Math.floor(now / 1000 + 6 * 3600));
    }
    expect(peekInvite(token)?.hn).toBe("Jack");
  });

  it("refuses a forged, edited or expired invite", async () => {
    const now = Date.now();
    const token = await mintInvite(SECRET, inviteClaims({ ...host, hours: 1, credits: 1 }, now));
    expect((await verifyInvite("another-key", token, now)).ok).toBe(false);
    // Hand someone 10 credits by editing the payload: the signature no longer matches.
    const [payload, sig] = token.slice(4).split(".");
    const edited = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    edited.c = 10;
    const forged = `vvi_${btoa(JSON.stringify(edited)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.${sig}`;
    expect((await verifyInvite(SECRET, forged, now)).ok).toBe(false);
    const late = await verifyInvite(SECRET, token, now + 2 * 3600_000);
    expect(late.ok).toBe(false);
    expect(late.ok ? "" : (late as { why: string }).why).toMatch(/ended/);
    expect((await verifyInvite(SECRET, "vvb_nope.nope", now)).ok).toBe(false);
  });

  it("clamps what an admin asks for", () => {
    const c = inviteClaims({ ...host, hours: 999, credits: 999, guests: 99999, spawn: "../../etc", label: "x".repeat(200) }, 0);
    expect(c.e).toBe(MAX_HOURS * 3600);
    expect(c.c).toBe(MAX_CREDITS);
    expect(c.m).toBe(MAX_GUESTS);
    expect(c.s).toBe("");
    expect(c.l.length).toBe(60);
    const d = inviteClaims({ ...host }, 0);
    expect([d.c, d.m, d.e]).toEqual([3, 40, 6 * 3600]);
  });

  it("grants building only while the invite lasts", () => {
    const now = 1_000_000;
    expect(eventGrant({ event_until: now + 1, event_credits: 3, event_invite: "abc" }, now)).toEqual({
      until: now + 1, credits: 3, invite: "abc",
    });
    expect(eventGrant({ event_until: now, event_credits: 3 }, now)).toBeNull();
    expect(eventGrant({ event_until: 0 }, now)).toBeNull();
    expect(eventGrant({}, now)).toBeNull();
    expect(eventGrant(null, now)).toBeNull();
    expect(eventGrant({ event_until: now + 5, event_credits: 500 }, now)?.credits).toBe(MAX_CREDITS);
  });
});
