/**
 * The on-screen half of snow play: the Penguin Factions panel and the frost
 * that flashes when a snowball gets you. The game itself is src/city/snow.
 */
import { useEffect, useState } from "react";
import { FACTIONS, type SnowHud } from "@/city/snow/snowPlay";

/** A white splat at the edge of the screen that melts away in a second. */
export function SplatFrost() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setOn(false), 900);
    return () => window.clearTimeout(t);
  }, []);
  if (!on) return null;
  return (
    <div
      aria-hidden
      className="fixed inset-0 z-40 pointer-events-none transition-opacity duration-700"
      style={{
        background:
          "radial-gradient(ellipse at 30% 40%, rgba(255,255,255,0.9) 0 8%, rgba(255,255,255,0.0) 22%), radial-gradient(ellipse at center, rgba(255,255,255,0) 55%, rgba(230,244,255,0.75) 100%)",
        animation: "splat-frost 0.9s ease-out forwards",
      }}
    >
      <style>{"@keyframes splat-frost { from { opacity: 1 } to { opacity: 0 } }"}</style>
    </div>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function PenguinFactionsPanel(props: {
  hud: SnowHud;
  onJoin: (f: number) => void;
  onLeave: () => void;
  onCommand: (target: number | null) => void;
}) {
  const { hud } = props;
  const mine = hud.faction;
  const [open, setOpen] = useState(hud.faction < 0);
  return (
    <div
      data-testid="penguin-factions"
      className="fixed top-[calc(env(safe-area-inset-top)+4.5rem)] left-1/2 -translate-x-1/2 md:top-[13rem] md:left-4 md:translate-x-0 z-30 glass-panel rounded-2xl px-3 py-2 text-xs text-white w-[min(19rem,calc(100vw-2rem))]"
    >
      <button className="w-full flex items-center justify-between gap-2" onClick={() => setOpen((o) => !o)}>
        <span className="font-heading font-semibold tracking-wide">🐧 PENGUIN FACTIONS</span>
        <span className="text-white/70">
          {hud.winner >= 0 ? `Next round in ${hud.roundLeft} s` : fmt(hud.roundLeft)} {open ? "▴" : "▾"}
        </span>
      </button>
      <div className="mt-1.5 space-y-1">
        {FACTIONS.map((f, i) => (
          <div key={f.name} className="flex items-center gap-2">
            <span className="w-[5.5rem] shrink-0 truncate" style={{ color: f.css }}>
              {f.emoji} {f.name}
              {mine === i ? " (you)" : ""}
            </span>
            <div className="flex-1 h-2 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${hud.hp[i]}%`, background: f.css }} />
            </div>
            <span className="w-8 shrink-0 text-right tabular-nums">{hud.hp[i] > 0 ? hud.hp[i] : "💥"}</span>
          </div>
        ))}
      </div>
      {open && (
        <div className="mt-2 border-t border-white/10 pt-2 space-y-1.5">
          {hud.winner >= 0 && (
            <div className="text-center font-semibold" style={{ color: FACTIONS[hud.winner].css }}>
              {FACTIONS[hud.winner].emoji} Team {FACTIONS[hud.winner].name} wins!
            </div>
          )}
          {mine < 0 ? (
            <>
              <div className="text-white/80">Pick a team (or step on a palace's welcome mat):</div>
              <div className="flex gap-1.5">
                {FACTIONS.map((f, i) => (
                  <button
                    key={f.name}
                    onClick={(e) => {
                      props.onJoin(i);
                      e.currentTarget.blur();
                    }}
                    className="flex-1 rounded-full px-2 py-1.5 font-semibold border hover:bg-white/10"
                    style={{ borderColor: f.css, color: f.css }}
                  >
                    {f.emoji} {f.name}
                    {hud.members[i] ? ` · ${hud.members[i]}` : ""}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 text-white/85">
                <span>
                  {hud.leader ? "👑 You lead " : "Leader: "}
                  {hud.leader ? `Team ${FACTIONS[mine].name}` : hud.leaders[mine] ?? "nobody yet"}
                </span>
                <span className="tabular-nums">⭐ {hud.pts}</span>
              </div>
              {hud.leader ? (
                <div className="flex flex-wrap gap-1.5">
                  {FACTIONS.map((f, i) =>
                    i === mine ? null : (
                      <button
                        key={f.name}
                        disabled={hud.hp[i] <= 0}
                        onClick={(e) => {
                          props.onCommand(i);
                          e.currentTarget.blur();
                        }}
                        className={`rounded-full px-2.5 py-1 border disabled:opacity-40 ${hud.cmd[mine] === i ? "bg-white/20" : "hover:bg-white/10"}`}
                        style={{ borderColor: f.css }}
                      >
                        ⚔️ Charge {f.name}
                      </button>
                    ),
                  )}
                  <button
                    onClick={(e) => {
                      props.onCommand(-1);
                      e.currentTarget.blur();
                    }}
                    className={`rounded-full px-2.5 py-1 border border-white/40 ${hud.cmd[mine] === -1 ? "bg-white/20" : "hover:bg-white/10"}`}
                  >
                    🛡️ Defend
                  </button>
                </div>
              ) : (
                <div className="text-white/60">Score the most for your team to become its leader and command the penguins.</div>
              )}
              <button onClick={props.onLeave} className="text-white/50 hover:text-white/80 underline-offset-2 hover:underline">
                Leave team
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
