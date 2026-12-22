/**
 * /boomtown: paintball in a 1957 desert test town.
 *
 * Name, character, in. Everybody on the page is in the same town (or the
 * same `?room=`), bots fill a round to six, three hits splats you, most
 * splats when the siren ends the round wins, and then the Big Flash paints
 * the whole place pink.
 *
 *  - `?practice` plays alone with bots and nothing on the network.
 *  - `?bots=N` fills to N instead of six (`?bots=0` for none).
 *  - `?go&name=` skips the card, for scripts.
 *
 * The engine is `src/boomtown/engine.ts`; the rules are `src/boomtown/rules.ts`.
 */
import { useEffect, useRef, useState } from "react";
import { useWorldStamp } from "@/hooks/use-world-stamp";
import { Joystick } from "@/magician/ui/Joystick";
import { JoinCard } from "@/oni/ui/JoinCard";
import { readCharacter, readName } from "@/oni/profile";
import { createBoomtown, type BoomtownEngine, type FeedLine, type Hud } from "@/boomtown/engine";
import { BOT_FILL, MAX_HP, MARKER, clock } from "@/boomtown/rules";

function isPhone(): boolean {
  try {
    return window.matchMedia("(max-width: 640px)").matches || (window.matchMedia("(pointer: coarse)").matches && window.innerWidth < 1000);
  } catch { return false; }
}

function params() {
  try { return new URLSearchParams(window.location.search); } catch { return new URLSearchParams(); }
}

const INK = "#1d2b3a";
const CREAM = "#fff4dc";
const CORAL = "#ff6f61";
const TEAL = "#40b8b0";

function Title({ big = false }: { big?: boolean }) {
  return (
    <div className="text-center">
      <div className="text-xs font-bold tracking-[0.5em]" style={{ color: TEAL }}>ATOMIC PROVING GROUND · EST. 1957</div>
      <h1 className={`${big ? "text-6xl sm:text-7xl" : "text-4xl"} font-black italic leading-none`} style={{ color: CORAL, fontFamily: "Georgia, 'Times New Roman', serif", textShadow: `3px 3px 0 ${INK}` }}>
        Boomtown
      </h1>
    </div>
  );
}

export default function Boomtown() {
  useWorldStamp("/boomtown", "Boomtown");
  const q = params();
  const practice = q.has("practice");
  const fillQ = q.get("bots");
  const fill = fillQ === null ? BOT_FILL : Math.max(0, Math.min(11, parseInt(fillQ, 10) || 0));
  const [phone] = useState(isPhone);
  const [joined, setJoined] = useState<{ name: string; char: string } | null>(() => {
    const n = q.get("name") ?? readName();
    return q.has("go") && n ? { name: n.slice(0, 16), char: readCharacter() } : null;
  });
  const [hud, setHud] = useState<Hud | null>(null);
  const [feed, setFeed] = useState<FeedLine[]>([]);
  const [muted, setMuted] = useState(false);
  const [board, setBoard] = useState(false);
  const [hitFlash, setHitFlash] = useState(0);
  const [hurtFlash, setHurtFlash] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BoomtownEngine | null>(null);
  const lastHits = useRef(0);
  const lastHurt = useRef(0);

  useEffect(() => {
    if (!joined || !containerRef.current) return;
    const engine = createBoomtown({
      container: containerRef.current,
      name: joined.name,
      char: joined.char,
      phone,
      fill,
      offline: practice,
      onHud: setHud,
      onFeed: (l) => setFeed((f) => [...f.slice(-5), l]),
    });
    engineRef.current = engine;
    return () => { engine.dispose(); engineRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined]);

  // Crosshair and damage flashes.
  useEffect(() => {
    if (!hud) return;
    if (hud.hits !== lastHits.current) { lastHits.current = hud.hits; setHitFlash(Date.now()); }
    if (hud.hurt !== lastHurt.current) { lastHurt.current = hud.hurt; setHurtFlash(Date.now()); }
  }, [hud]);

  useEffect(() => {
    const t = window.setInterval(() => setFeed((f) => f.filter((l) => Date.now() - l.at < 7000)), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Tab") { e.preventDefault(); setBoard(e.type === "keydown"); } };
    window.addEventListener("keydown", k); window.addEventListener("keyup", k);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); };
  }, []);

  // ---- the card ------------------------------------------------------------------
  if (!joined) {
    return (
      <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-4 py-10" style={{ background: `radial-gradient(120% 80% at 50% 0%, #bfe8f2 0%, #f6dcb0 55%, #e3b884 100%)`, color: INK }}>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(transparent, rgba(227,184,132,0.9))" }} />
        <Title big />
        <p className="mt-3 max-w-md text-center text-sm font-medium" style={{ color: `${INK}cc` }}>
          A little desert test town, a paintball marker and a bag of water balloons. Three hits and you're splatted, most splats when the siren sounds wins, and then the Big Flash paints the whole town pink.
        </p>
        <div className="relative mt-6 w-full max-w-sm rounded-3xl p-5 shadow-2xl" style={{ background: INK, color: "white", border: `3px solid ${TEAL}` }}>
          <JoinCard onJoin={(name, c) => setJoined({ name, char: c })} cta="Paint up" size={phone ? 116 : 136} autoFocus={!phone} />
        </div>
        <div className="relative mt-4 text-xs font-semibold" style={{ color: `${INK}99` }}>
          Everybody here plays in one town · bots fill in to six
        </div>
        <a href="/boomtown?practice" className="relative mt-1 text-xs font-semibold underline decoration-dotted underline-offset-4" style={{ color: `${INK}aa` }}>or practice alone with bots</a>
      </div>
    );
  }

  const phase = hud?.phase ?? "lobby";
  const showBoard = board || phase === "over";
  const top = hud?.rows.slice(0, 5) ?? [];
  const mine = hud?.rows.find((r) => r.me);
  const hitOn = Date.now() - hitFlash < 160;
  const hurtOn = Date.now() - hurtFlash < 260;

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-[#efd9b4]" style={{ color: "white" }}>
      <div ref={containerRef} className="absolute inset-0" />

      {/* Being hit: a paint-coloured rim. */}
      <div className="pointer-events-none absolute inset-0 transition-opacity duration-200" style={{ opacity: hurtOn ? 1 : 0, boxShadow: "inset 0 0 120px 30px rgba(255,61,127,0.55)" }} />
      {/* The Big Flash. */}
      <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(circle at 50% 30%, #ffffff 0%, #ffd1ea 45%, #ff6fb5 100%)", opacity: hud?.flash ?? 0 }} />

      {/* Crosshair. */}
      {phase !== "over" && hud?.alive !== false && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <svg width="36" height="36" viewBox="0 0 36 36">
            <circle cx="18" cy="18" r="2.2" fill={hitOn ? CORAL : "white"} stroke={INK} strokeWidth="1" />
            {[[18, 4, 18, 11], [18, 25, 18, 32], [4, 18, 11, 18], [25, 18, 32, 18]].map(([a, b, c, d], i) => (
              <line key={i} x1={a} y1={b} x2={c} y2={d} stroke={hitOn ? CORAL : "white"} strokeWidth={hitOn ? 3.2 : 2.2} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 1px ${INK})` }} />
            ))}
          </svg>
        </div>
      )}

      {/* Top: the clock. */}
      <div className={`pointer-events-none absolute top-3 text-center ${phone ? "right-3" : "left-1/2 -translate-x-1/2"}`}>
        <div className="rounded-2xl px-4 py-1.5 shadow-lg" style={{ background: hud?.siren ? "#d6453d" : `${INK}e6`, border: `2px solid ${hud?.siren ? "#ffd400" : TEAL}` }}>
          <div className={`font-mono font-black tabular-nums leading-none ${phone ? "text-xl" : "text-2xl"}`}>
            {phase === "play" ? clock(hud?.left ?? 0) : phase === "countdown" ? Math.ceil((hud?.left ?? 0) / 1000) : phase === "over" ? "BIG FLASH" : "· · ·"}
          </div>
          <div className="mt-0.5 text-[10px] font-bold tracking-[0.25em] text-white/80">
            {phase === "play" ? (hud?.siren ? "SIREN! GET YOUR LAST SPLATS" : "MOST SPLATS WINS") : phase === "countdown" ? "PAINT UP" : phase === "over" ? "ROUND OVER" : "WAITING FOR THE TOWN"}
          </div>
        </div>
      </div>

      {/* Top left: sound, scores on a phone, the feed. */}
      {/* The global way home owns the very corner; this sits beside it. */}
      <div className="absolute top-3 flex flex-col items-start gap-1.5" style={{ left: "calc(var(--vv-home-clear, 56px) + 10px)" }}>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => { const m = !muted; setMuted(m); engineRef.current?.setMuted(m); }} className="rounded-full px-3 py-1.5 text-xs font-bold shadow" style={{ background: `${INK}cc` }}>{muted ? "🔇" : "🔊"}</button>
          {phone && <button type="button" onClick={() => setBoard((b) => !b)} className="rounded-full px-3 py-1.5 text-xs font-bold shadow" style={{ background: `${INK}cc` }}>🏆</button>}
        </div>
        <div className="pointer-events-none mt-1 flex flex-col gap-1">
          {(phone ? feed.slice(-3) : feed).map((l) => (
            <div key={l.at + l.text} className={`w-fit rounded-lg px-2 py-0.5 font-semibold ${phone ? "text-[11px]" : "text-xs"}`} style={{ background: l.kind === "you" ? `${CORAL}e6` : `${INK}b3` }}>{l.text}</div>
          ))}
        </div>
      </div>

      {/* Top right: the leaders. */}
      {!phone && phase !== "over" && (
        <div className="pointer-events-none absolute right-3 top-3 w-48 rounded-2xl p-2 text-xs shadow-lg" style={{ background: `${INK}cc` }}>
          {top.map((r, i) => (
            <div key={r.id} className="flex items-center justify-between rounded px-1.5 py-0.5" style={{ background: r.me ? `${TEAL}55` : "transparent" }}>
              <span className="truncate">{i + 1}. {r.bot ? "🤖 " : ""}{r.name}</span><span className="font-mono font-bold">{r.splats}</span>
            </div>
          ))}
          {mine && !top.some((r) => r.me) && (
            <div className="mt-0.5 flex justify-between rounded px-1.5 py-0.5" style={{ background: `${TEAL}55` }}><span>{hud?.myRank}. {mine.name}</span><span className="font-mono font-bold">{mine.splats}</span></div>
          )}
          <div className="mt-1 text-center text-[10px] text-white/55">{hud?.humans ?? 1} here · {hud?.bots ?? 0} bots{hud?.connected ? "" : practice ? " · practice" : " · offline"}</div>
        </div>
      )}

      {/* Bottom: paint meter, hopper, balloon. */}
      <div className="pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 items-end gap-3" style={{ bottom: phone ? 150 : 16 }}>
        <div className="flex gap-1 rounded-2xl px-3 py-2 shadow-lg" style={{ background: `${INK}cc` }}>
          {Array.from({ length: MAX_HP }, (_, i) => (
            <span key={i} className="text-xl" style={{ opacity: (hud?.hp ?? MAX_HP) > i ? 1 : 0.2 }}>🛡️</span>
          ))}
        </div>
        <div className="rounded-2xl px-3 py-1.5 text-center shadow-lg" style={{ background: `${INK}cc` }}>
          <div className="font-mono text-xl font-black tabular-nums leading-none">{hud?.reloading ? "···" : hud?.ammo ?? MARKER.hopper}<span className="text-xs text-white/50">/{MARKER.hopper}</span></div>
          <div className="text-[9px] font-bold tracking-widest text-white/60">{hud?.reloading ? "RELOADING" : "PAINT"}</div>
        </div>
        <div className="rounded-2xl px-3 py-1.5 text-center shadow-lg" style={{ background: `${INK}cc`, opacity: (hud?.balloon ?? 0) > 0 ? 0.55 : 1 }}>
          <div className="text-xl leading-none">🎈</div>
          <div className="mt-0.5 h-1 w-8 overflow-hidden rounded bg-white/20"><div className="h-full" style={{ width: `${(1 - (hud?.balloon ?? 0)) * 100}%`, background: TEAL }} /></div>
        </div>
      </div>

      {!phone && hud && !hud.locked && phase !== "over" && (
        <div className="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs font-semibold shadow" style={{ background: `${INK}cc` }}>
          Click to aim with the mouse · WASD move · click paint · Q balloon · R reload · Space jump · Tab scores
        </div>
      )}

      {/* Splatted. */}
      {hud && !hud.alive && phase === "play" && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 text-center">
          <div className="text-5xl font-black italic" style={{ color: CORAL, fontFamily: "Georgia, serif", textShadow: `3px 3px 0 ${INK}` }}>Splat!</div>
          <div className="mt-1 text-sm font-bold" style={{ textShadow: `0 1px 2px ${INK}` }}>Back in {Math.ceil(hud.respawnIn / 1000)}</div>
        </div>
      )}

      {/* The table: Tab, the trophy on a phone, and after the Big Flash. */}
      {showBoard && hud && (
        <div className="pointer-events-auto absolute left-1/2 top-1/2 w-[min(92vw,380px)] -translate-x-1/2 -translate-y-1/2 rounded-3xl p-4 shadow-2xl" style={{ background: CREAM, color: INK, border: `3px solid ${TEAL}` }} onClick={() => phone && phase !== "over" && setBoard(false)}>
          <Title />
          {phase === "over" && (
            <div className="mt-2 text-center text-sm font-bold">
              {hud.winner ? <>🏆 {hud.winner} wins the round!</> : <>Nobody landed a splat. Paint harder.</>}
            </div>
          )}
          <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-x-3 text-sm">
            <div className="text-[10px] font-bold tracking-widest opacity-60">PLAYER</div>
            <div className="text-[10px] font-bold tracking-widest opacity-60">SPLATS</div>
            <div className="text-[10px] font-bold tracking-widest opacity-60">SPLATTED</div>
            {hud.rows.slice(0, 10).map((r, i) => (
              <div key={r.id} className="contents" style={{ fontWeight: r.me ? 800 : 500 }}>
                <div className="truncate">{i + 1}. {r.bot ? "🤖 " : ""}{r.name}{r.me ? " (you)" : ""}</div>
                <div className="text-center font-mono">{r.splats}</div>
                <div className="text-center font-mono opacity-70">{r.splatted}</div>
              </div>
            ))}
          </div>
          {phase === "over" && hud.next !== null && <div className="mt-3 text-center text-xs font-semibold opacity-70">Next round in {Math.ceil(hud.next / 1000)}…</div>}
        </div>
      )}

      {/* Phone controls. */}
      {phone && (
        <>
          <div className="absolute bottom-6 left-5"><Joystick onMove={(x, y) => engineRef.current?.setStick(x, y)} size={122} /></div>
          <div className="absolute bottom-6 right-4 flex items-end gap-3">
            <div className="flex flex-col gap-3">
              <button type="button" onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.balloon(); }} className="h-14 w-14 rounded-full text-2xl shadow-lg active:scale-95" style={{ background: `${INK}cc`, border: `2px solid ${TEAL}` }}>🎈</button>
              <button type="button" onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.jump(); }} className="h-14 w-14 rounded-full text-sm font-black shadow-lg active:scale-95" style={{ background: `${INK}cc`, border: `2px solid ${TEAL}` }}>JUMP</button>
            </div>
            <button
              type="button"
              onPointerDown={(e) => { e.stopPropagation(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); engineRef.current?.setFiring(true); }}
              onPointerUp={() => engineRef.current?.setFiring(false)}
              onPointerCancel={() => engineRef.current?.setFiring(false)}
              className="h-24 w-24 rounded-full text-sm font-black shadow-xl active:scale-95"
              style={{ background: CORAL, border: `3px solid ${CREAM}`, color: "white" }}
            >
              PAINT
            </button>
          </div>
        </>
      )}
    </div>
  );
}
