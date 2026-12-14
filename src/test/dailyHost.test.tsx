/**
 * The Daily never opens over the front page on its own. `?daily` still does,
 * and opening What's New is what shows the film and clears the unread mark.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import DailyHost from "@/whatsnew/DailyHost";
import WhatsNewList from "@/whatsnew/WhatsNewList";
import { DAILY, dailyToShow, type DailyEpisode } from "@/whatsnew/daily";

const newest = DAILY[0];

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  // Pin "today" to the newest episode so the unread check does not rot
  // when that film ages out of the three-day window.
  if (newest) vi.setSystemTime(new Date(`${newest.date}T15:00:00`));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

function host(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DailyHost />
    </MemoryRouter>,
  );
}

describe("The Daily on the front page", () => {
  it("does not open a film when the page loads", () => {
    host("/");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(dailyToShow()).not.toBeNull();
  });

  it("opens when the address asks with ?daily", () => {
    host("/?daily");
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(screen.getByRole("dialog", { name: /in the Vibe Verse/ })).toBeTruthy();
  });

  it("pins the unwatched film at the top of What's New, once, and clears the mark", () => {
    const waiting = dailyToShow();
    expect(waiting).not.toBeNull();
    render(
      <MemoryRouter>
        <WhatsNewList
          entries={[
            {
              id: "same-day",
              date: (waiting as DailyEpisode).date,
              emoji: "✨",
              title: "A change from that day",
              body: "It shipped.",
            },
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: /in the Vibe Verse/ })).toBeTruthy();
    expect(screen.getByText("A change from that day")).toBeTruthy();
    expect(document.querySelectorAll("video")).toHaveLength(1);
    expect(dailyToShow()).toBeNull();
  });
});
