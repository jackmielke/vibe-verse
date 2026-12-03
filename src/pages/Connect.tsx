/**
 * /connect: plug the Vibe Verse into your own Claude Code.
 *
 * Sign in, press the button, paste one line. The token is minted by the
 * `vibe-mcp` edge function (which is also the MCP server itself) and shown
 * once; nothing on this page stores it.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import VibeAuthDialog from "@/components/vibe-auth/VibeAuthDialog";

interface Status {
  name: string;
  builder: boolean;
  admin: boolean;
  allowed: boolean;
  blocked: boolean;
  access: string;
  endpoint: string;
}

async function call<T>(action: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke("vibe-mcp", { body: { action } });
  if (error) {
    const res = (error as { context?: Response }).context;
    let msg: string | null = null;
    try {
      const body = res && typeof res.json === "function" ? await res.json() : null;
      msg = typeof body?.error === "string" ? body.error : null;
    } catch {
      /* fall through */
    }
    throw new Error(msg ?? error.message);
  }
  if (!data?.ok) throw new Error(data?.error ?? "Something went wrong.");
  return data.data as T;
}

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1600);
        });
      }}
      className="shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-[13px] font-semibold hover:bg-white/20"
    >
      {done ? "Copied" : label}
    </button>
  );
}

function Code({ text }: { text: string }) {
  return (
    <div className="mt-2 flex items-start gap-2 rounded-lg border border-white/10 bg-black/40 p-3">
      <code className="min-w-0 flex-1 whitespace-pre-wrap break-all font-mono text-[12.5px] leading-relaxed text-emerald-200">{text}</code>
      <Copy text={text} />
    </div>
  );
}

const TOOLS: [string, string][] = [
  ["Look around", "Every world and where its code lives, the character roster, the story cast and their voices, the lore, every line of Vibe Life, What's New, and any file in the code."],
  ["Pitch an idea", "A world, a feature, a character, a twist. Jack reads it, and approved ideas are kept for good."],
  ["Write a film scene", "Beats and lines for Vibe Life, spoken by the real cast. Approved scenes go to the film pipeline."],
  ["Send real code", "Make a change in your own Claude Code and send it in. Jack reviews it, and the build agent checks it before it goes live."],
  ["Start a build", "Builders only: ask the Vibe Verse's own agent to make a change, just like Ask Vibey."],
];

export default function Connect() {
  const { user, loading } = useVibeIdentity();
  const [status, setStatus] = useState<Status | null>(null);
  const [token, setToken] = useState<{ token: string; expires: string; endpoint: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    document.title = "Build with Claude Code · Vibe Verse";
  }, []);

  useEffect(() => {
    if (!user) return;
    call<Status>("status").then(setStatus).catch((e) => setError(e.message));
  }, [user]);

  const mint = async () => {
    setBusy(true);
    setError(null);
    setRevoked(false);
    try {
      setToken(await call("mint"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const revokeAll = async () => {
    if (!window.confirm("Switch off every token you have made? Any Claude Code using one will stop working until you add a new one.")) return;
    setBusy(true);
    try {
      await call("revoke");
      setToken(null);
      setRevoked(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const endpoint = token?.endpoint ?? status?.endpoint ?? "https://efdqqnubowgwsnwvlalp.supabase.co/functions/v1/vibe-mcp";
  const command = token
    ? `claude mcp add --transport http --scope user vibeverse ${endpoint} --header "Authorization: Bearer ${token.token}"`
    : "";

  return (
    <main className="min-h-[100dvh] w-full bg-[#0b0f1f] text-white">
      <div className="mx-auto max-w-2xl px-4 pb-24 pt-20 sm:px-6">
        <Link to="/" className="text-[13px] text-white/55 hover:text-white">
          ← Back to the Vibe Verse
        </Link>
        <header className="mt-4 mb-8">
          <h1 className="font-heading text-[34px] font-bold leading-tight sm:text-[42px]">🛠️ Build with Claude Code</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-white/70">
            Plug the Vibe Verse into your own Claude Code. It can read everything here, and you can send ideas, film scenes and code
            for Jack to bring in.
          </p>
        </header>

        <ul className="mb-8 grid gap-2">
          {TOOLS.map(([t, d]) => (
            <li key={t} className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="text-[14px] font-semibold">{t}</div>
              <div className="text-[13px] leading-relaxed text-white/65">{d}</div>
            </li>
          ))}
        </ul>

        <section className="rounded-xl border border-white/15 bg-white/[0.04] p-5">
          <h2 className="text-[18px] font-bold">1. Get your token</h2>
          {loading ? (
            <p className="mt-2 text-white/60">Checking who you are…</p>
          ) : !user ? (
            <p className="mt-2 text-[14px] text-white/70">
              Sign in first, so the things you send carry your name.{" "}
              <button type="button" onClick={() => setAuthOpen(true)} className="font-semibold text-emerald-300 underline">Sign in</button>
            </p>
          ) : status && !status.allowed ? (
            <p className="mt-2 text-[14px] text-amber-200">
              {status.blocked ? "Your access is switched off. Ask Jack about it." : "This is open to builders right now. Ask Jack to add you."}
            </p>
          ) : (
            <>
              <p className="mt-2 text-[14px] text-white/70">
                Signed in as <b>{status?.name ?? user.email}</b>
                {status?.admin ? " (admin)" : status?.builder ? " (builder)" : ""}. Your token is shown once and lasts 90 days. Treat it
                like a password.
              </p>
              <button
                type="button"
                disabled={busy || !status}
                onClick={mint}
                className="mt-3 rounded-lg bg-emerald-400 px-4 py-2 text-[14px] font-bold text-black hover:bg-emerald-300 disabled:opacity-50"
              >
                {busy ? "Working…" : token ? "Make another token" : "Make a token"}
              </button>
            </>
          )}
          {error && <p className="mt-3 text-[13px] text-rose-300">{error}</p>}
          {revoked && <p className="mt-3 text-[13px] text-emerald-200">Done. Every earlier token is switched off.</p>}
        </section>

        {token && (
          <section className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-400/[0.05] p-5">
            <h2 className="text-[18px] font-bold">2. Add it to Claude Code</h2>
            <p className="mt-2 text-[14px] text-white/70">Paste this into a terminal:</p>
            <Code text={command} />
            <p className="mt-4 text-[14px] text-white/70">
              Then open Claude Code and try: <i>"Use the vibeverse guide, then pitch me a new world that fits the lore."</i>
            </p>
            <details className="mt-4 text-[13px] text-white/60">
              <summary className="cursor-pointer">Just the token</summary>
              <Code text={token.token} />
            </details>
          </section>
        )}

        {user && status?.allowed && (
          <p className="mt-6 text-[12.5px] text-white/45">
            Lost a token or shared it by mistake?{" "}
            <button type="button" onClick={revokeAll} disabled={busy} className="underline hover:text-white/80">
              Switch off all my tokens
            </button>
            .
          </p>
        )}
      </div>
      <VibeAuthDialog open={authOpen} onOpenChange={setAuthOpen} />
    </main>
  );
}
