/**
 * /party?i=<invite>: where an event QR code lands.
 *
 * Says whose party it is, gets the guest signed in (the usual dialog; the
 * 6-digit code keeps them on this page), asks vibe-build to let them build
 * until the invite runs out, then sends them into Vibe City beside the host
 * (`?near=<host id>`, see City's live map feed) or wherever the invite says.
 *
 * /party?show&i=<invite> is the big-screen version for a TV at the party: just
 * the code, huge, and what it is for.
 *
 * The invite is read here only to draw the page. The server checks it.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import VibeAuthDialog from "@/components/vibe-auth/VibeAuthDialog";
import { QrCode } from "@/oni/ui/QrCode";
import { forgetStatus, joinInvite, type JoinReply } from "@/build-mode/api";
import { peekInvite } from "../../supabase/functions/vibe-build/invite.ts";
import { PENDING_INVITE, clearPendingInvite } from "@/lib/inviteResume";

function time(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function cityPathFor(r: Pick<JoinReply, "spawn" | "host">): string {
  return r.spawn ? `/city?spawn=${encodeURIComponent(r.spawn)}` : `/city?near=${encodeURIComponent(r.host)}`;
}

export default function EventJoin() {
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const token = params.get("i") ?? "";
  const show = params.has("show");
  const claims = useMemo(() => peekInvite(token), [token]);
  const { user, loading } = useVibeIdentity();
  const [authOpen, setAuthOpen] = useState(false);
  const [joined, setJoined] = useState<JoinReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(false);

  const ended = claims ? claims.e * 1000 < Date.now() : false;

  // Remember the invite through a sign-in that leaves the page (a magic link).
  useEffect(() => {
    if (show || !claims || ended || user) return;
    localStorage.setItem(PENDING_INVITE, JSON.stringify({ token, at: Date.now() }));
  }, [show, claims, ended, user, token]);

  useEffect(() => {
    if (show || !claims || ended || !user || asked.current) return;
    asked.current = true;
    setAuthOpen(false);
    joinInvite(token)
      .then((r) => {
        clearPendingInvite();
        forgetStatus();
        setJoined(r);
      })
      .catch((e) => {
        clearPendingInvite();
        setError((e as Error).message);
      });
  }, [show, claims, ended, user, token]);

  if (show && claims) {
    const url = `${window.location.origin}/party?i=${encodeURIComponent(token)}`;
    const side = Math.min(window.innerWidth * 0.8, window.innerHeight * 0.62, 720);
    return (
      <main className="flex min-h-[100dvh] w-full flex-col items-center justify-center gap-6 bg-[#0b0f1f] px-6 text-center text-white">
        <div>
          <div className="text-[clamp(16px,2.4vw,26px)] uppercase tracking-[0.2em] text-white/50">
            {claims.l || `${claims.hn}'s build night`}
          </div>
          <h1 className="font-heading text-[clamp(30px,5vw,64px)] font-bold leading-tight">Scan to build with us</h1>
        </div>
        <QrCode text={url} size={side} />
        <p className="max-w-xl text-[clamp(14px,1.8vw,22px)] leading-snug text-white/65">
          Sign in, ask Vibey for something new in Vibe City, and watch it appear for everybody. Open until{" "}
          {time(claims.e * 1000)}.
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-[100dvh] w-full bg-[#0b0f1f] text-white">
      <div className="mx-auto flex max-w-md flex-col px-5 pb-24 pt-16">
        <Link to="/" className="text-[13px] text-white/55 hover:text-white">
          ← The Vibe Verse
        </Link>

        {!claims ? (
          <Card title="That link is not quite right">
            <p className="text-[15px] text-white/70">Scan the code again, or ask the host to send the link.</p>
          </Card>
        ) : ended ? (
          <Card title="This invite has ended">
            <p className="text-[15px] text-white/70">Ask {claims.hn} for a fresh one. You can still play, of course.</p>
            <Go to="/city">Go to Vibe City</Go>
          </Card>
        ) : joined ? (
          <Card title="You're in ✨">
            <p className="text-[15px] leading-relaxed text-white/75">
              {joined.already
                ? "You can already build, so nothing changes for you."
                : `You can ask Vibey to build until ${time(joined.until)}, with ${joined.credits} build credit${joined.credits === 1 ? "" : "s"} (a Fast build is 1, a Smart one 3).`}
            </p>
            <p className="text-[14px] leading-relaxed text-white/60">
              In Vibe City, tap your face at the top and pick <b>Ask Vibey</b>. Say what you want to exist, like "a
              trampoline on the plaza that launches you onto the roof". Pick <b>Everyone</b> so it shows up for the whole
              party.
            </p>
            <Go onClick={() => navigate(cityPathFor(joined))}>
              {joined.spawn ? "Go to Vibe City" : `Go to Vibe City, next to ${joined.hostName}`}
            </Go>
          </Card>
        ) : (
          <Card title={`${claims.hn} invited you to build`}>
            {claims.l && <div className="-mt-1 text-[13px] uppercase tracking-wider text-white/45">{claims.l}</div>}
            <p className="text-[15px] leading-relaxed text-white/75">
              Play in Vibe City together, then ask Vibey to add something of your own. It ships live for everybody.
              Open until {time(claims.e * 1000)}.
            </p>
            {error ? (
              <p className="text-[14px] text-rose-300">{error}</p>
            ) : loading || user ? (
              <p className="text-[14px] text-white/55">Letting you in…</p>
            ) : (
              <>
                <Go onClick={() => setAuthOpen(true)}>Sign in to join</Go>
                <p className="text-[12.5px] text-white/45">
                  New here? Make an account with your email in the same box. It takes a minute.
                </p>
              </>
            )}
            {error && <Go to="/city">Play anyway</Go>}
          </Card>
        )}
      </div>
      <VibeAuthDialog open={authOpen} onOpenChange={setAuthOpen} />
    </main>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 flex flex-col gap-4 rounded-2xl border border-white/15 bg-white/[0.04] p-6">
      <h1 className="font-heading text-[28px] font-bold leading-tight">{title}</h1>
      {children}
    </section>
  );
}

function Go({ to, onClick, children }: { to?: string; onClick?: () => void; children: React.ReactNode }) {
  const cls =
    "block w-full rounded-xl bg-emerald-400 px-4 py-3 text-center text-[16px] font-bold text-black hover:bg-emerald-300";
  return to ? (
    <Link to={to} className={cls}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}
