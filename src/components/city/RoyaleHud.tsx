/**
 * Vibe Royale on screen: the lobby, the match strip with its little map,
 * the takedown feed, the zone's warning, and the result. The game is
 * src/city/royale; this only draws what `royale.hud()` says.
 */
import type { RoyaleHud as Hud } from "@/city/royale/royale";

const fmt = (s: number) => {
  const v = Math.max(0, Math.ceil(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
};

function MiniMap({ hud, half }: { hud: Hud; half: number }) {
  const z = hud.zone;
  const S = 76;
  const k = S / (half * 2);
  const px = (x: number) => (x + half) * k;
  const pz = (zz: number) => (zz + half) * k;
  return (
    <svg width={S} height={S} className="rounded-lg bg-slate-950/60 border border-white/10 shrink-0" aria-hidden>
      {/* The streets, roughly. */}
      {Array.from({ length: 10 }, (_, i) => (
        <g key={i} stroke="rgba(255,255,255,0.08)" strokeWidth={1}>
          <line x1={i * (S / 9)} y1={0} x2={i * (S / 9)} y2={S} />
          <line x1={0} y1={i * (S / 9)} x2={S} y2={i * (S / 9)} />
        </g>
      ))}
      {z && (
        <>
          <circle cx={px(z.x)} cy={pz(z.z)} r={Math.max(0.5, z.r * k)} fill="rgba(139,92,255,0.18)" stroke="#a78bfa" strokeWidth={1.5} />
          {z.nr > 0.5 && z.nr < z.r - 0.5 && (
            <circle cx={px(z.nx)} cy={pz(z.nz)} r={z.nr * k} fill="none" stroke="white" strokeWidth={1} strokeDasharray="3 2" />
          )}
        </>
      )}
      <circle cx={px(hud.me.x)} cy={pz(hud.me.z)} r={3} fill="#facc15" stroke="black" strokeWidth={1} />
    </svg>
  );
}

export function RoyaleHud(props: {
  hud: Hud;
  half: number;
  isTouch: boolean;
  onJoin: () => void;
  onLeave: () => void;
  onClose: () => void;
  /** The result card was put away ("Watch"). */
  cardHidden?: boolean;
}) {
  const { hud, half, onJoin, onLeave, onClose } = props;

  if (hud.phase === "off") {
    if (!hud.invite) return null;
    return (
      <button
        onClick={onJoin}
        className="fixed top-[4.25rem] sm:top-[7.5rem] left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-4 py-2 text-xs font-heading font-semibold text-violet-200 hover:bg-muted/50 animate-fade-in"
        data-testid="royale-invite"
      >
        🪂 {hud.invite.by} opened Vibe Royale · drops in {hud.invite.startsIn} s · <span className="text-white underline">Join</span>
      </button>
    );
  }

  if (hud.phase === "lobby") {
    return (
      <div
        className="fixed top-[4.25rem] sm:top-[7.5rem] left-1/2 -translate-x-1/2 z-30 glass-panel rounded-2xl px-4 py-3 text-xs text-center w-[min(92vw,340px)] animate-fade-in"
        data-testid="royale-lobby"
      >
        <div className="font-heading font-black text-base tracking-wide text-violet-200">🪂 VIBE ROYALE</div>
        <div className="mt-1 text-2xl font-heading font-black tabular-nums">{fmt(hud.startsIn)}</div>
        <div className="text-muted-foreground mt-0.5">
          👤 {hud.humans} {hud.humans === 1 ? "player" : "players"}
          {hud.bots > 0 ? ` + 🤖 ${hud.bots} bots` : ""}
        </div>
        <div className="mt-1 text-[11px] text-foreground/70">
          You drop in with nothing. Crates on the streets hold guns, pineapples and med kits. Stay inside the zone. Last one standing wins.
        </div>
        <button onClick={onLeave} className="mt-2 rounded-full px-3 py-1 text-[11px] bg-white/10 hover:bg-white/20">
          Leave lobby
        </button>
      </div>
    );
  }

  const z = hud.zone;
  const ended = hud.phase === "out" || hud.phase === "done";
  return (
    <>
      {/* The zone's edge, when you are on the wrong side of it. */}
      {hud.outside && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-30"
          style={{ background: "radial-gradient(ellipse at center, rgba(139,92,255,0) 45%, rgba(139,92,255,0.55) 100%)" }}
          data-testid="royale-outside"
        >
          <div className="absolute bottom-[28%] left-1/2 -translate-x-1/2 font-heading font-black text-lg sm:text-2xl text-violet-100 drop-shadow-[0_0_12px_rgba(139,92,255,0.9)] animate-pulse whitespace-nowrap">
            🌀 Get back inside the zone!
          </div>
        </div>
      )}
      <div
        className="fixed top-[4.25rem] sm:top-[7.5rem] left-1/2 -translate-x-1/2 z-30 glass-panel rounded-2xl px-2.5 py-2 text-[11px] sm:text-xs flex items-center gap-2.5 select-none"
        data-testid="royale-strip"
      >
        <MiniMap hud={hud} half={half} />
        <div className="flex flex-col gap-0.5 min-w-[118px]">
          <div className="font-heading font-black tracking-wide text-violet-200">🪂 VIBE ROYALE</div>
          <div className="font-heading font-semibold">
            👥 <span className="tabular-nums">{hud.alive}</span> left · 💥 <span className="tabular-nums">{hud.kills}</span>
          </div>
          {z && (
            <div className={`tabular-nums ${z.shrinking ? "text-violet-300" : "text-muted-foreground"}`}>
              {z.r <= 0.5 ? "🌀 Zone closed" : z.shrinking ? `🌀 Closing ${fmt(z.left)}` : `🌀 Moves in ${fmt(z.left)}`}
            </div>
          )}
          {hud.phase === "drop" && <div className="text-amber-200">Steer down to a crate</div>}
          {hud.feed.map((f) => (
            <div key={f.at + f.text} className="text-[10px] text-foreground/75 leading-tight truncate max-w-[170px]">
              {f.text}
            </div>
          ))}
        </div>
        {!ended && (
          <button
            onClick={onLeave}
            className="self-start rounded-full w-6 h-6 text-[11px] bg-white/10 hover:bg-white/20"
            title="Give up and leave the match"
            aria-label="Leave the match"
          >
            ✕
          </button>
        )}
      </div>
      {ended && !props.cardHidden && (
        <div className="fixed inset-0 z-40 flex items-center justify-center pointer-events-none" data-testid="royale-result">
          <div className="pointer-events-auto glass-panel rounded-3xl px-6 py-5 text-center w-[min(90vw,340px)] animate-scale-in">
            {hud.won ? (
              <>
                <div className="text-5xl">👑</div>
                <div className="font-heading font-black text-2xl mt-1 text-amber-200">Last one standing!</div>
              </>
            ) : (
              <>
                <div className="font-heading font-black text-4xl text-rose-400">#{hud.place ?? "?"}</div>
                <div className="font-heading font-bold text-base mt-1">
                  {hud.phase === "done" ? (hud.winner ? `${hud.winner} won Vibe Royale` : "Nobody made it") : "You're out"}
                </div>
              </>
            )}
            <div className="text-xs text-muted-foreground mt-1">
              {hud.kills} {hud.kills === 1 ? "takedown" : "takedowns"} · {hud.total} dropped
              {hud.phase === "out" ? ` · ${hud.alive} still fighting` : ""}
            </div>
            <div className="mt-3 flex gap-2 justify-center">
              <button onClick={onJoin} className="rounded-full px-4 py-1.5 text-xs font-heading font-semibold bg-violet-500/80 hover:bg-violet-500 text-white">
                Play again
              </button>
              <button onClick={onClose} className="rounded-full px-4 py-1.5 text-xs bg-white/10 hover:bg-white/20">
                {hud.phase === "out" ? "Watch" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
