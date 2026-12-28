/**
 * Vibe Biz card: shown while you stand at a shop on Biz Row or at one of the
 * carts out in the city. For sale: today's market price and Buy. Yours: the
 * till, stars, this shift's news, Collect, Serve (behind a row counter, with
 * somebody in line), the next upgrade, insurance, sell and a rename.
 *
 * 📈 My businesses opens the portfolio: every business you own, its till and
 * stars, your net worth, the whole Business News for this shift, the next
 * shift's weather and the market board.
 *
 * It polls `biz.ui()` itself, so City.tsx only has to mount it.
 */
import { useEffect, useRef, useState } from "react";
import type { Biz, BizPortfolio, BizUi } from "./index";
import { NAME_MAX, fmtWait } from "./layout";

function Stars(props: { n: number }) {
  const full = Math.round(props.n * 2) / 2;
  const out: string[] = [];
  for (let i = 1; i <= 5; i++) out.push(full >= i ? "★" : full >= i - 0.5 ? "⯪" : "☆");
  const tone = props.n < 3 ? "text-red-300" : props.n >= 4.5 ? "text-amber-200" : "text-amber-300";
  return (
    <span className={`${tone} tracking-tight`} title={`${props.n.toFixed(1)} stars`}>
      {out.join("")}
    </span>
  );
}

function Trend(props: { t: number }) {
  const pct = Math.round(props.t * 100);
  if (pct === 0) return <span className="opacity-70">flat</span>;
  return <span className={pct > 0 ? "text-emerald-300" : "text-red-300"}>{pct > 0 ? `▲ ${pct}%` : `▼ ${-pct}%`}</span>;
}

function Portfolio(props: { p: BizPortfolio; onClose: () => void }) {
  const p = props.p;
  return (
    <div
      className="glass-panel backdrop-blur-md border-2 border-amber-200/70 text-white rounded-2xl px-4 py-3 w-[min(94vw,420px)] max-h-[44vh] overflow-y-auto shadow-[0_0_22px_rgba(255,216,74,0.3)]"
      style={{ background: "rgba(20,22,28,0.82)" }}
      data-biz-portfolio
    >
      <div className="flex items-center justify-between">
        <div className="font-bold">📈 My businesses</div>
        <button className="text-sm opacity-80 hover:opacity-100 px-2" onClick={props.onClose}>
          ✕
        </button>
      </div>
      <div className="mt-1 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-white/10 py-1.5">
          <div className="text-[10px] uppercase tracking-wider opacity-70">Net worth</div>
          <div className="font-bold">{p.worth} ✦</div>
        </div>
        <div className="rounded-xl bg-white/10 py-1.5">
          <div className="text-[10px] uppercase tracking-wider opacity-70">Earned</div>
          <div className="font-bold">{p.earned} ✦</div>
        </div>
        <div className="rounded-xl bg-white/10 py-1.5">
          <div className="text-[10px] uppercase tracking-wider opacity-70">Left today</div>
          <div className="font-bold">{p.roomToday} ✦</div>
        </div>
      </div>

      {p.rows.length ? (
        <div className="mt-3 flex flex-col gap-1.5">
          {p.rows.map((r) => (
            <div key={r.id} className="rounded-xl bg-white/5 border border-white/10 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-lg leading-none">{r.emoji}</span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{r.name}</div>
                  <div className="opacity-60 text-[10px]">
                    {r.where} · <Stars n={r.stars} /> {r.insured ? "· 🛡️" : ""}
                  </div>
                </div>
                <div className="text-right whitespace-nowrap">
                  <div>
                    till <b>{r.till}</b>/{r.tillCap}
                  </div>
                  <div className="opacity-60 text-[10px]">
                    {r.rate} ✦/hr · worth {r.value}
                  </div>
                </div>
              </div>
              {r.news.length > 0 && <div className="mt-1 text-[10px] opacity-80">{r.news.join("  ")}</div>}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-3 text-xs opacity-80">You don't own anything yet. Biz Row is across the street from the plaza, and there are carts for sale at Vibe Pier, Vibe Park, the Vibe '64 Fair and the marina.</div>
      )}

      <div className="mt-3 text-[10px] uppercase tracking-[0.18em] opacity-70">Business News · next paper in {p.nextIn >= 60 ? `${Math.floor(p.nextIn / 60)}h ${p.nextIn % 60}m` : `${p.nextIn}m`}</div>
      <div className="mt-1 flex flex-col gap-1">
        {p.news.map((n, i) => (
          <div key={i} className="text-xs">
            <span className="mr-1">{n.emoji}</span>
            <b className={n.good ? "text-emerald-200" : "text-red-200"}>{/[.!?]$/.test(n.headline) ? n.headline : `${n.headline}.`}</b> <span className="opacity-75">{n.blurb}</span>
          </div>
        ))}
        <div className="text-xs opacity-70">
          Next shift's weather: {p.forecast.emoji} {p.forecast.headline}
        </div>
      </div>

      <div className="mt-3 text-[10px] uppercase tracking-[0.18em] opacity-70">The market today</div>
      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
        {p.market.map((m) => (
          <div key={m.id} className="flex justify-between gap-2">
            <span className="truncate">
              {m.emoji} {m.kind}
              {m.owned ? " ✓" : m.owner ? ` · ${m.owner}` : ""}
            </span>
            <span className="whitespace-nowrap">
              {m.price} <Trend t={m.trend} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BizHud(props: { biz: React.MutableRefObject<Biz | null>; isTouch: boolean }) {
  const [ui, setUi] = useState<BizUi | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [showP, setShowP] = useState(false);
  const [port, setPort] = useState<BizPortfolio | null>(null);
  const lastKey = useRef("");
  const lastP = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.biz.current?.ui() ?? null;
      const key = u ? JSON.stringify(u) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(u);
      }
      id = window.setTimeout(tick, 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.biz]);
  useEffect(() => {
    if (!ui) {
      setNaming(null);
      setShowP(false);
    }
  }, [ui]);
  useEffect(() => {
    if (!showP) return;
    let id = 0;
    const tick = () => {
      const p = props.biz.current?.portfolio() ?? null;
      const key = p ? JSON.stringify(p) : "";
      if (key !== lastP.current) {
        lastP.current = key;
        setPort(p);
      }
      id = window.setTimeout(tick, 1000);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [showP, props.biz]);

  if (!ui) return null;
  const biz = props.biz.current;
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  const btn = "rounded-full px-3.5 py-1.5 text-sm font-semibold border transition hover:brightness-110 disabled:opacity-40";
  const pct = ui.tillCap ? Math.min(100, Math.round((ui.till / ui.tillCap) * 100)) : 0;
  const stop = (e: React.KeyboardEvent) => e.stopPropagation();
  const news = ui.news.filter((n) => n.mult !== 1 || n.note);

  return (
    <div className="pointer-events-auto select-none flex flex-col items-center gap-2" data-biz>
      {showP && port && <Portfolio p={port} onClose={() => setShowP(false)} />}
      <div
        className="glass-panel backdrop-blur-md border-2 border-amber-200/70 text-white rounded-2xl px-4 py-3 w-[min(92vw,380px)] shadow-[0_0_22px_rgba(255,216,74,0.3)]"
        style={{ background: "rgba(20,22,28,0.72)" }}
      >
        <div className="flex items-center gap-2">
          <span className="text-2xl leading-none">{ui.emoji}</span>
          <div className="flex-1 min-w-0">
            <div className="font-bold truncate">{ui.name}</div>
            <div className="text-[10px] uppercase tracking-[0.18em] opacity-70">
              {ui.owned ? `${ui.kind} · ${ui.level}` : ui.ownerName ? `${ui.kind} · owned by ${ui.ownerName}` : `For sale · ${ui.where}`}
            </div>
          </div>
          <div className="text-xs opacity-80 whitespace-nowrap">{ui.balance} ✦</div>
        </div>

        {!ui.owned && ui.ownerName ? (
          <div className="mt-2 text-xs opacity-90">
            <b>{ui.ownerName}</b> runs this one ({ui.level}, <Stars n={ui.stars} />).{" "}
            {ui.protectedH > 0 ? (
              <>They only just bought it: anybody can buy them out in {ui.protectedH}h.</>
            ) : (
              <>
                Buy them out for <b>{ui.buyout} ✦</b>, one and a half times what it's worth. They get paid, you get the business as it stands.
              </>
            )}
          </div>
        ) : !ui.owned ? (
          <div className="mt-2 text-xs opacity-90">
            Earns about <b>{ui.rate} ✦ an hour</b> while you're away (the till holds 4 hours){ui.kiosk ? "" : ", plus tips if you serve the line yourself"}. Market price today{" "}
            <b>{ui.market} ✦</b> <Trend t={ui.trend} />. The news, the weather and your stars move the takings.
          </div>
        ) : (
          <div className="mt-2">
            <div className="flex justify-between text-xs opacity-90">
              <span>
                Till: <b>{ui.till} ✦</b> of {ui.tillCap}
              </span>
              <span>
                {ui.rate} ✦/hr · {ui.fullIn === 0 ? "full!" : `full in ${fmtWait(ui.fullIn)}`}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full bg-amber-300" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-[11px]">
              <span>
                <Stars n={ui.stars} /> <span className="opacity-70">{ui.stars < 3 ? "fails inspections" : ""}</span>
              </span>
              <span className="opacity-70">
                worth {ui.value} ✦ · {ui.insuredH ? `🛡️ ${ui.insuredH}h` : "not insured"}
              </span>
            </div>
            <div className="mt-0.5 flex justify-between text-[11px] opacity-70">
              <span>{ui.kiosk ? `${ui.where}` : `${ui.queue} in line · ${ui.served} served`}</span>
              <span>
                {ui.earned} ✦ earned · {ui.roomToday} ✦ left today
              </span>
            </div>
          </div>
        )}

        {news.length > 0 && (
          <div className="mt-2 flex flex-col gap-0.5">
            {news.map((n, i) => (
              <div key={i} className={`text-[11px] rounded-lg px-2 py-1 ${n.mult >= 1 ? "bg-emerald-400/15" : "bg-red-400/15"}`}>
                {n.emoji} <b>{n.headline}</b>{" "}
                <span className="opacity-80">
                  {n.mult === 1 ? `(${n.note})` : n.mult === 0 ? "nothing sells this shift" : `${n.mult > 1 ? "+" : ""}${Math.round((n.mult - 1) * 100)}% this shift`}
                  {n.note && n.mult !== 1 ? ` · ${n.note}` : ""}
                </span>
              </div>
            ))}
          </div>
        )}

        {ui.flash && <div className="mt-2 text-center text-sm text-amber-200 font-semibold">{ui.flash}</div>}

        {naming !== null ? (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              biz?.rename(ui.id, naming);
              setNaming(null);
            }}
          >
            <input
              autoFocus
              value={naming}
              maxLength={NAME_MAX}
              onChange={(e) => setNaming(e.target.value)}
              onKeyDown={stop}
              onKeyUp={stop}
              className="flex-1 min-w-0 rounded-full bg-white/10 border border-white/30 px-3 py-1.5 text-sm outline-none"
            />
            <button type="submit" className={`${btn} bg-amber-300 text-black border-amber-200`}>
              Save
            </button>
          </form>
        ) : (
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {!ui.owned && ui.shared && !ui.signedIn && <div className="text-xs opacity-80 text-center w-full">Sign in (profile menu) to own a business. Every one has one owner, for everybody.</div>}
            {!ui.owned && ui.atMax && <div className="text-xs opacity-80 text-center w-full">You own 3 businesses, the most anybody may. Sell one to buy another.</div>}
            {!ui.owned && !(ui.shared && !ui.signedIn) && !ui.atMax && !(ui.ownerName && ui.protectedH > 0) && (
              <button
                disabled={ui.busy}
                className={`${btn} ${ui.confirmBuyout ? "bg-red-400 text-white border-red-300" : "bg-amber-300 text-black border-amber-200"} disabled:opacity-60`}
                onClick={(e) => {
                  biz?.buy(ui.id);
                  blur(e);
                }}
              >
                {ui.ownerName ? (ui.confirmBuyout ? `Sure? Buy out for ${ui.buyout} ✦` : `Buy out for ${ui.buyout} ✦`) : `Buy for ${ui.price} ✦`}
                {k("E")}
              </button>
            )}
            {ui.owned && ui.canServe && (
              <button
                className={`${btn} bg-emerald-400 text-black border-emerald-200`}
                onClick={(e) => {
                  biz?.serve(ui.id);
                  blur(e);
                }}
              >
                🛎️ Serve{k("E")}
              </button>
            )}
            {ui.owned && (
              <button
                className={`${btn} ${ui.canServe ? "bg-white/10 border-white/30" : "bg-amber-300 text-black border-amber-200"}`}
                disabled={ui.till < 1}
                onClick={(e) => {
                  biz?.collect(ui.id);
                  blur(e);
                }}
              >
                💰 Collect {ui.till} ✦{ui.canServe ? "" : k("E")}
              </button>
            )}
            {ui.owned && ui.upgrade && (
              <button
                className={`${btn} bg-white/10 border-white/30`}
                onClick={(e) => {
                  biz?.upgrade(ui.id);
                  blur(e);
                }}
              >
                ⬆️ {ui.upgrade.verb} · {ui.upgrade.cost} ✦
              </button>
            )}
            {ui.owned && ui.insureCost != null && (
              <button
                className={`${btn} bg-white/10 border-white/30`}
                onClick={(e) => {
                  biz?.insure(ui.id);
                  blur(e);
                }}
              >
                🛡️ Insure 3 days · {ui.insureCost} ✦
              </button>
            )}
            {ui.owned && (
              <button
                className={`${btn} ${ui.confirmSell ? "bg-red-400 text-black border-red-200" : "bg-white/10 border-white/30"}`}
                onClick={(e) => {
                  biz?.sell(ui.id);
                  blur(e);
                }}
              >
                {ui.confirmSell ? `Sure? Sell for ${ui.value} ✦` : `💸 Sell · ${ui.value} ✦`}
              </button>
            )}
            {ui.owned && (
              <button className={`${btn} bg-white/10 border-white/30`} onClick={() => setNaming(ui.name)}>
                ✏️
              </button>
            )}
            <button
              className={`${btn} bg-white/10 border-white/30`}
              onClick={(e) => {
                setShowP((v) => !v);
                blur(e);
              }}
            >
              📈 My businesses
            </button>
          </div>
        )}
        {ui.owned && !ui.kiosk && !ui.behind && ui.queue > 0 && (
          <div className="mt-2 text-center text-[11px] opacity-70">Walk round the east end of the counter to serve the line yourself.</div>
        )}
      </div>
    </div>
  );
}
