import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

import type { Build } from "@/build-mode/api";

const now = new Date();
const build = (over: Partial<Build>): Build => ({
  id: Math.random().toString(36).slice(2),
  scope: "verse",
  prompt: "add a lawnmower",
  route: "/city (Vibe City)",
  ship: true,
  mode: "fast",
  status: "shipped",
  branch: "build/x",
  run_id: null,
  run_url: null,
  summary: null,
  head_sha: null,
  requester_name: "Kai",
  created_at: now.toISOString(),
  updated_at: now.toISOString(),
  ...over,
});
const yesterday = new Date(now.getTime() - 36 * 3600 * 1000).toISOString();

vi.mock("@/build-mode/api", () => ({
  listBuilds: async () => ({
    builds: [
      build({ prompt: "make the bridge glow" }),
      build({ prompt: "a broken idea", status: "failed", requester_name: "Jack" }),
      build({ prompt: "old thing", created_at: yesterday }),
    ],
    total: 3,
  }),
}));
vi.mock("@/lib/worldStats", () => ({
  fetchStats: async () => [{ world_key: "city", play_seconds: 7200, players: 12, sessions: 40 }],
  formatHours: (s: number) => `${Math.round(s / 3600)}h`,
}));

vi.mock("@/lib/activity", () => ({
  fetchDailyCounts: async () => [
    { day: "x", world_key: "verse", event: "new_guest", n: 3 },
    { day: "x", world_key: "verse", event: "last_guest", n: 42 },
    { day: "x", world_key: "city", event: "jet_crash", n: 7 },
    { day: "x", world_key: "city", event: "visit", n: 9 },
  ],
  fetchDailyReport: async () => ({ summary: "A big day for jets.", model: "m" }),
  guestNumber: () => null,
}));

import DailyReport, { buildsOn, localDay } from "@/build-mode/DailyReport";

describe("Daily report", () => {
  it("groups builds by the local day they were asked for", () => {
    const list = [build({ prompt: "a" }), build({ prompt: "b", created_at: yesterday })];
    expect(buildsOn(list, localDay(now)).map((b) => b.prompt)).toEqual(["a"]);
  });

  it("shows today's builds and the all-time play totals", async () => {
    render(<DailyReport />);
    await waitFor(() => expect(screen.getByText("make the bridge glow")).toBeTruthy());
    expect(screen.getByText("a broken idea")).toBeTruthy();
    expect(screen.queryByText("old thing")).toBeNull();
    expect(screen.getByText(/2 asked · 1 live · 2 builders/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText("12 players")).toBeTruthy());
    expect(screen.getByText("A big day for jets.")).toBeTruthy();
    expect(screen.getByText("#40 to #42")).toBeTruthy();
    expect(screen.getByText("jets crashed")).toBeTruthy();
  });
});
