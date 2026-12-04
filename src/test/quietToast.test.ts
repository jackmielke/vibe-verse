import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const shown: { title: string; opts: Record<string, unknown> }[] = [];
vi.mock("sonner", () => {
  const fn = (title: string, opts: Record<string, unknown>) => {
    shown.push({ title, opts });
    return opts?.id;
  };
  return {
    toast: Object.assign(fn, {
      success: fn,
      error: fn,
      info: fn,
      warning: fn,
      message: fn,
      loading: fn,
      promise: fn,
      custom: fn,
      dismiss: () => undefined,
      getHistory: () => [],
      getToasts: () => [],
    }),
  };
});

import { hushToasts, resetToasts, toast } from "@/city/quietToast";

const close = (i: number) => (shown[i].opts.onAutoClose as (t: unknown) => void)({});

describe("Vibe City's quiet toasts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    shown.length = 0;
    resetToasts();
  });
  afterEach(() => vi.useRealTimers());

  it("says nothing during the hush, then one at a time", () => {
    hushToasts(10_000);
    toast("a");
    toast.success("b");
    expect(shown).toHaveLength(0);
    vi.advanceTimersByTime(10_000);
    expect(shown.map((s) => s.title)).toEqual(["a"]);
    close(0);
    vi.advanceTimersByTime(1000);
    expect(shown.map((s) => s.title)).toEqual(["a", "b"]);
  });

  it("drops the oldest when a lot piles up, and stale news", () => {
    hushToasts(Infinity);
    for (const t of ["1", "2", "3", "4", "5"]) toast(t);
    hushToasts(0);
    vi.advanceTimersByTime(10);
    expect(shown[0].title).toBe("3");

    resetToasts();
    shown.length = 0;
    hushToasts(60_000);
    toast("old");
    vi.advanceTimersByTime(60_000);
    expect(shown).toHaveLength(0);
  });

  it("updates the toast on screen in place", () => {
    toast("loading", { id: "x" });
    toast.success("done", { id: "x" });
    expect(shown.map((s) => s.title)).toEqual(["loading", "done"]);
  });
});
