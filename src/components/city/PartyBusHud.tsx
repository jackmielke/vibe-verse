/**
 * The Party Bus HUD: the Hop on prompt, the ride card (next stop, the tour
 * guide's line, Call the crew, Invite, Hop off) and the card a friend's call
 * puts in front of everybody else in the city.
 *
 * All state lives in `src/city/partyBus`; this only draws it.
 */
import { useEffect, useState } from "react";
import type { PartyBusUi } from "@/city/partyBus";

export interface BusInvite {
  name: string;
  at: number;
}

const INVITE_LIFE_MS = 25000;

export function PartyBusHud(props: {
  ui: PartyBusUi | null;
  invite: BusInvite | null;
  isTouch: boolean;
  onAct: () => void;
  onCall: () => void;
  onJoin: () => void;
  onDismissInvite: () => void;
}) {
  const { ui, invite, isTouch, onAct, onCall, onJoin, onDismissInvite } = props;
  const [copied, setCopied] = useState(false);

  // A call is only an invitation for a while.
  useEffect(() => {
    if (!invite) return;
    const left = INVITE_LIFE_MS - (Date.now() - invite.at);
    const t = window.setTimeout(onDismissInvite, Math.max(0, left));
    return () => window.clearTimeout(t);
  }, [invite, onDismissInvite]);

  const shareLink = async () => {
    const url = `${window.location.origin}/city?spawn=bus`;
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> };
    try {
      if (isTouch && nav.share) {
        await nav.share({ title: "Party Bus", text: "Hop on the Party Bus with me in Vibe City 🎉", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Share sheet dismissed or clipboard blocked: nothing to do. */
    }
  };

  if (!ui && !invite) return null;
  const btn =
    "glass-panel rounded-full px-4 py-2 text-sm text-white border-2 backdrop-blur-md hover:bg-white/10 pointer-events-auto";

  return (
    <div className="flex flex-col items-center gap-2" data-party-bus>
      {invite && !ui?.riding && (
        <div
          className="glass-panel pointer-events-auto rounded-2xl px-4 py-2.5 text-white border-2 border-fuchsia-300/70 backdrop-blur-md shadow-[0_0_30px_rgba(255,61,242,0.45)] flex items-center gap-3"
          style={{ background: "rgba(45,10,70,0.7)" }}
        >
          <div className="text-2xl animate-bounce">🚌</div>
          <div className="text-left">
            <div className="text-[10px] uppercase tracking-[0.2em] text-fuchsia-200/90">Party Bus</div>
            <div className="text-sm font-semibold leading-tight">{invite.name} is calling the crew!</div>
          </div>
          <button
            onClick={(e) => {
              onJoin();
              e.currentTarget.blur();
            }}
            className="rounded-full px-4 py-1.5 text-sm font-bold text-[#2a0640] bg-gradient-to-r from-yellow-300 to-fuchsia-300 hover:brightness-110"
          >
            🎉 Hop on
          </button>
          <button onClick={onDismissInvite} aria-label="Not now" className="text-white/60 hover:text-white text-lg leading-none px-1">
            ×
          </button>
        </div>
      )}
      {ui?.riding && (
        <div
          className="glass-panel rounded-2xl px-5 py-2.5 text-center text-white border border-fuchsia-300/60 backdrop-blur-md shadow-[0_0_28px_rgba(255,61,242,0.35)] max-w-[22rem]"
          style={{ background: "rgba(40,10,70,0.6)" }}
        >
          <div className="text-[10px] uppercase tracking-[0.2em] text-fuchsia-200/90">🎉 Party Bus · Vibe City Tours</div>
          <div className="text-base font-semibold leading-tight">
            {ui.at ? `Now at ${ui.at}` : `Next stop: ${ui.next}`}
          </div>
          <div className="text-[11px] text-white/75 tabular-nums">
            {ui.at ? `leaving in ${ui.secs} s` : `about ${ui.secs} s`}
          </div>
          {ui.guide && <div className="mt-1 text-xs italic text-yellow-100/95">🎙️ Vibey: “{ui.guide}”</div>}
        </div>
      )}
      {!ui?.riding && ui?.guide && ui.dist < 40 && (
        <div className="glass-panel rounded-full px-4 py-1.5 text-xs text-fuchsia-50 border border-fuchsia-300/40 pointer-events-none max-w-[22rem] text-center" style={{ background: "rgba(40,10,70,0.55)" }}>
          🎙️ {ui.guide}
        </div>
      )}
      {ui && (ui.canBoard || ui.riding) && (
        <div className="flex flex-wrap justify-center gap-2">
          {ui.riding && (
            <>
              <button
                onClick={(e) => {
                  onCall();
                  e.currentTarget.blur();
                }}
                className={`${btn} border-yellow-300/70 shadow-[0_0_20px_rgba(255,230,80,0.35)]`}
                style={{ background: "rgba(60,40,0,0.55)" }}
              >
                📣 Call the crew
              </button>
              <button
                onClick={(e) => {
                  void shareLink();
                  e.currentTarget.blur();
                }}
                className={`${btn} border-cyan-300/70`}
                style={{ background: "rgba(0,40,60,0.55)" }}
              >
                {copied ? "✅ Link copied" : "🔗 Invite"}
              </button>
            </>
          )}
          <button
            onClick={(e) => {
              onAct();
              e.currentTarget.blur();
            }}
            className={`${btn} border-fuchsia-300/80 shadow-[0_0_24px_rgba(255,61,242,0.4)]`}
            style={{ background: "rgba(40,10,70,0.6)" }}
          >
            {ui.riding ? "🚏 Hop off" : "🎉 Hop on the Party Bus"}
            {isTouch ? "" : " (E)"}
          </button>
        </div>
      )}
    </div>
  );
}
