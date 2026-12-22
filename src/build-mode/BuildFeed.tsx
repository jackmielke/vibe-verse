/**
 * What a build is doing, live, the way Claude Code shows it: its to-do list,
 * each step in plain words ("Reading src/city/circus/index.ts",
 * "Typechecking"), what it says between steps, and at the end what it cost.
 * If the builder stopped to ask a multiple-choice question, the choices are
 * buttons here and a tap sends the answer as a follow-up.
 *
 * The runner pushes the log to `build-chat/<id8>` (scripts/build-mode/
 * activity.mjs) and `vibe-build activity` reads it back, so this polls only
 * while the build is live and reads a finished one once.
 */
import { useEffect, useRef, useState } from "react";

import { LIVE_STATUSES, buildActivity, type Build, type BuildActivity, type Choice } from "./api";

const cache = new Map<string, BuildActivity>();

export function useBuildActivity(build: Build, enabled = true): BuildActivity | null {
  const [act, setAct] = useState<BuildActivity | null>(() => cache.get(build.id) ?? null);
  const live = LIVE_STATUSES.includes(build.status);
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const read = async () => {
      try {
        const { activity } = await buildActivity(build.id);
        if (stop || !activity) return;
        cache.set(build.id, activity);
        setAct(activity);
      } catch {
        /* the next poll will do */
      }
    };
    const have = cache.get(build.id);
    // A finished build's log does not change once it says so.
    if (!live && have?.done) return;
    void read();
    if (!live) return;
    const t = window.setInterval(() => void read(), 4000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [build.id, build.status, live, enabled]);
  return act;
}

/** Two to four choices, the recommended one first in weight but not in place. */
export function Choices({
  options,
  recommended,
  onPick,
  disabled,
}: {
  options: Choice[];
  recommended: number;
  onPick: (choice: Choice) => void;
  disabled?: boolean;
}) {
  return (
    <div className="mt-2 space-y-1.5" role="group" aria-label="Choices">
      {options.map((o, i) => (
        <button
          key={`${i}-${o.label}`}
          type="button"
          disabled={disabled}
          onClick={() => onPick(o)}
          className={`block w-full rounded-md border px-2.5 py-1.5 text-left transition disabled:opacity-40 ${
            i === recommended
              ? "border-emerald-300/60 bg-emerald-300/10 hover:bg-emerald-300/20"
              : "border-white/15 bg-white/[0.03] hover:bg-white/10"
          }`}
        >
          <span className="text-[12px] font-semibold text-white">
            {o.label}
            {i === recommended && (
              <span className="ml-1.5 rounded bg-emerald-300/25 px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-emerald-100">
                Recommended
              </span>
            )}
          </span>
          {o.detail && <span className="mt-0.5 block text-[11px] leading-snug text-white/55">{o.detail}</span>}
        </button>
      ))}
    </div>
  );
}

const MARK = { completed: "✓", in_progress: "✱", pending: "○" } as const;

function since(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export default function BuildFeed({
  build,
  compact = false,
  onAnswer,
  busy,
}: {
  build: Build;
  /** The panel's cards: the plan and the last few steps; tap for all. */
  compact?: boolean;
  /** A tap on one of the builder's choices; the text becomes a follow-up. */
  onAnswer?: (text: string) => void;
  busy?: boolean;
}) {
  const live = LIVE_STATUSES.includes(build.status);
  const act = useBuildActivity(build);
  const [all, setAll] = useState(!compact);
  const [, tick] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  // The clock on a live build moves even when the log does not.
  useEffect(() => {
    if (!live) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [live]);

  useEffect(() => {
    if (all && live) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [act?.events.length, all, live]);

  const question = build.status === "question" ? act?.question ?? null : null;
  if (!act) {
    if (build.status === "question" && build.summary) {
      return <div className="mt-1.5 text-[12px] text-sky-100/90">{build.summary}</div>;
    }
    return null;
  }

  const events = act.events.filter((e) => e.k !== "ask");
  const shown = all ? events : events.slice(-3);
  return (
    <div className="mt-1.5 space-y-1.5">
      {act.plan.length > 0 && (
        <ul className="space-y-0.5 rounded-md border border-white/10 bg-black/20 px-2 py-1.5 text-[11px]" aria-label="Plan">
          {act.plan.map((p) => (
            <li
              key={p.id}
              className={
                p.status === "completed" ? "text-white/45 line-through decoration-white/25" : p.status === "in_progress" ? "text-amber-100" : "text-white/70"
              }
            >
              <span className="mr-1.5 inline-block w-3 text-center">{MARK[p.status]}</span>
              {p.text}
            </li>
          ))}
        </ul>
      )}
      {shown.length > 0 && (
        <div className={`space-y-0.5 text-[11px] leading-snug ${all ? "max-h-64 overflow-y-auto pr-1" : ""}`} aria-live="polite">
          {!all && events.length > shown.length && (
            <button type="button" onClick={() => setAll(true)} className="text-white/40 underline hover:text-white/80">
              Show all {events.length} steps
            </button>
          )}
          {shown.map((e, i) =>
            e.k === "say" ? (
              <div key={`${e.t}-${i}`} className="whitespace-pre-line text-white/80">
                {e.s}
              </div>
            ) : (
              <div key={`${e.t}-${i}`} className={`truncate font-mono ${e.k === "note" ? "text-rose-200/80" : "text-white/45"}`} title={e.s}>
                {e.k === "note" ? "! " : "› "}
                {e.s}
              </div>
            ),
          )}
          <div ref={endRef} />
        </div>
      )}
      {live && !compact && (
        <div className="text-[10px] text-white/35">
          {build.step ?? "Working"} · {since(act.started)}
        </div>
      )}
      {!live && act.cost !== null && (
        <div className="text-[10px] text-white/35">
          {act.turns ?? 0} steps · about ${act.cost.toFixed(2)}
        </div>
      )}
      {question && (
        <div className="rounded-md border border-sky-300/30 bg-sky-300/5 p-2">
          <div className="text-[12px] font-semibold text-sky-50">{question.question}</div>
          <Choices
            options={question.options}
            recommended={question.recommended}
            disabled={busy || !onAnswer}
            onPick={(o) => onAnswer?.(`${o.label}${o.detail ? `: ${o.detail}` : ""}`)}
          />
          <div className="mt-1.5 text-[10px] text-white/40">Or reply in your own words.</div>
        </div>
      )}
    </div>
  );
}
