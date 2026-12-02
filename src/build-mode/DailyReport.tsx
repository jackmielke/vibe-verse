/**
 * Admins only: one day in the Vibe Verse, as two logs.
 *
 * - **Built**: every build somebody asked Vibey for that day (with its
 *   outcome), plus every What's New line that went live, which is how changes
 *   made outside build mode show up too.
 * - **Played**: what players did. This half reads `world_stats`, which keeps
 *   running totals per world and deliberately nothing per player, so for now
 *   it can say "where the hours are" but not "what happened today". Daily
 *   counts (new guests, cars crashed, jets crashed) need a small counters
 *   table that is not switched on yet; the panel says so rather than
 *   inventing numbers.
 */
import { useEffect, useMemo, useState } from "react";

import { listBuilds, type Build } from "./api";
import { WHATS_NEW, dayLabel } from "@/whatsnew";
import { fetchStats, formatHours, type WorldStatsRow } from "@/lib/worldStats";
import { WORLDS } from "@/worlds/registry";

/** YYYY-MM-DD in this browser's own time zone. */
export function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function shiftDay(day: string, by: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + by));
}

/** Builds whose request was made on `day`, oldest first so the log reads as a story. */
export function buildsOn(builds: Build[], day: string): Build[] {
  return builds.filter((b) => localDay(new Date(b.created_at)) === day).reverse();
}

const OUTCOME: Record<Build["status"], [string, string]> = {
  shipped: ["Live", "text-emerald-200"],
  ready: ["Waiting to ship", "text-sky-200"],
  running: ["Building", "text-amber-200"],
  queued: ["Queued", "text-white/60"],
  failed: ["Failed", "text-rose-200"],
  nochange: ["No change", "text-white/45"],
  discarded: ["Thrown away", "text-white/35"],
};

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

const worldName = (key: string) => WORLDS.find((w) => w.key === key)?.name ?? key;

export default function DailyReport() {
  const today = localDay(new Date());
  const [day, setDay] = useState(today);
  const [builds, setBuilds] = useState<Build[] | null>(null);
  const [stats, setStats] = useState<WorldStatsRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listBuilds(100, 0)
      .then((r) => alive && setBuilds(r.builds))
      .catch((e) => alive && setErr((e as Error).message));
    fetchStats()
      .then((r) => alive && setStats(r))
      .catch(() => alive && setStats([]));
    return () => {
      alive = false;
    };
  }, []);

  const dayBuilds = useMemo(() => (builds ? buildsOn(builds, day) : []), [builds, day]);
  const shipped = WHATS_NEW.filter((e) => e.date === day);
  const live = dayBuilds.filter((b) => b.status === "shipped").length;
  const people = new Set(dayBuilds.map((b) => b.requester_name).filter(Boolean)).size;

  const top = useMemo(
    () => [...(stats ?? [])].sort((a, b) => b.play_seconds - a.play_seconds).slice(0, 6),
    [stats],
  );
  const totalSecs = (stats ?? []).reduce((s, r) => s + r.play_seconds, 0);
  const totalPlayers = (stats ?? []).reduce((s, r) => s + r.players, 0);
  const totalSessions = (stats ?? []).reduce((s, r) => s + r.sessions, 0);

  const label = day === today ? "Today" : day === shiftDay(today, -1) ? "Yesterday" : dayLabel(day);

  return (
    <div className="space-y-4" data-testid="daily-report">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setDay((d) => shiftDay(d, -1))}
          className="rounded px-2 py-1 text-sm text-white/60 hover:bg-white/10 hover:text-white"
          aria-label="Previous day"
        >
          ‹
        </button>
        <div className="text-center">
          <div className="text-sm font-semibold">{label}</div>
          {label !== dayLabel(day) && <div className="text-[10px] text-white/40">{dayLabel(day)}</div>}
        </div>
        <button
          type="button"
          onClick={() => setDay((d) => shiftDay(d, 1))}
          disabled={day >= today}
          className="rounded px-2 py-1 text-sm text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-20"
          aria-label="Next day"
        >
          ›
        </button>
      </div>

      <section className="space-y-2">
        <h3 className="flex items-baseline justify-between text-[11px] font-semibold uppercase tracking-wider text-white/45">
          <span>Build log</span>
          {builds && (
            <span className="font-normal normal-case tracking-normal text-white/35">
              {dayBuilds.length} asked · {live} live{people > 0 ? ` · ${people} ${people === 1 ? "builder" : "builders"}` : ""}
            </span>
          )}
        </h3>
        {err && <div className="rounded-md bg-rose-500/15 px-3 py-2 text-xs text-rose-100">{err}</div>}
        {!builds && !err && <div className="text-xs text-white/40">Loading…</div>}
        {builds && dayBuilds.length === 0 && shipped.length === 0 && (
          <div className="text-xs text-white/40">Nothing was built this day.</div>
        )}
        {dayBuilds.map((b) => {
          const [word, tone] = OUTCOME[b.status];
          return (
            <div key={b.id} className="flex gap-2.5 text-xs">
              <span className="w-14 shrink-0 pt-px text-[10px] text-white/35">{time(b.created_at)}</span>
              <div className="min-w-0 flex-1">
                <div className="text-white/85">{b.prompt}</div>
                <div className="mt-0.5 text-[10px] text-white/40">
                  <span className={tone}>{word}</span>
                  {b.requester_name ? ` · ${b.requester_name}` : ""}
                  {b.route ? ` · ${b.route.split(" ")[0]}` : ""}
                </div>
              </div>
            </div>
          );
        })}
        {shipped.length > 0 && (
          <div className="space-y-1.5 rounded-md border border-white/10 bg-white/[0.03] p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-white/40">In What's New</div>
            {shipped.map((e) => (
              <div key={e.id} className="flex gap-2 text-xs text-white/80">
                <span className="shrink-0">{e.emoji}</span>
                <span className="min-w-0">
                  {e.title}
                  {e.world ? <span className="text-white/35"> · {e.world}</span> : null}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Activity log</h3>
        <div className="rounded-md border border-dashed border-white/15 px-3 py-2 text-[11px] leading-snug text-white/50">
          Day by day counts (new guests, cars crashed, jets crashed and so on) start once the activity counters are
          switched on. Until then, here is where all the time has gone so far.
        </div>
        {stats === null && <div className="text-xs text-white/40">Loading…</div>}
        {stats && stats.length > 0 && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                [formatHours(totalSecs), "played"],
                [totalPlayers.toLocaleString(), "players"],
                [totalSessions.toLocaleString(), "visits"],
              ].map(([n, l]) => (
                <div key={l} className="rounded-md bg-white/[0.04] py-2">
                  <div className="text-sm font-semibold">{n}</div>
                  <div className="text-[10px] text-white/40">{l}, all time</div>
                </div>
              ))}
            </div>
            {top.map((r) => (
              <div key={r.world_key} className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate text-white/80">{worldName(r.world_key)}</span>
                <span className="text-white/40">{r.players} players</span>
                <span className="w-12 text-right text-white/60">{formatHours(r.play_seconds)}</span>
              </div>
            ))}
          </>
        )}
        {stats && stats.length === 0 && <div className="text-xs text-white/40">No play has been counted yet.</div>}
      </section>
    </div>
  );
}
