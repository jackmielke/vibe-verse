/**
 * Admins only: an event invite. Pick how long it lasts and how many builds
 * each guest gets, and the panel shows a QR code. A guest who scans it lands
 * on /party, signs in, and can ask Vibey to build until the invite runs out,
 * then drops into Vibe City beside you.
 *
 * The invite itself is signed by vibe-build (invite.ts), so nothing here is
 * trusted: the numbers are clamped on the server too.
 */
import { useCallback, useEffect, useState } from "react";
import { QrCode } from "@/oni/ui/QrCode";
import { endInvite, listGuests, makeInvite, removeGuest, type InviteClaims, type InviteGuest } from "./api";

const KEY = "vibe.invite.current";

const HOURS = [3, 6, 12, 24] as const;
const CREDITS = [
  [1, "1 Fast"],
  [3, "3 Fast or 1 Smart"],
  [5, "5"],
] as const;
const GUESTS = [20, 40, 100] as const;
/** Where guests land. "" is beside the host (the join page asks City for `near`). */
const SPAWNS = [
  ["", "Next to you"],
  ["island", "Vibe Island"],
  ["bus", "The Party Bus"],
  ["circus", "The Circus"],
  ["pier", "Vibe Pier"],
  ["wilds", "The Wilds"],
] as const;

interface Saved {
  token: string;
  claims: InviteClaims;
}

function readSaved(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (!s?.token || !s.claims || s.claims.e * 1000 < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

export function inviteUrl(token: string, show = false): string {
  return `${window.location.origin}/party?${show ? "show&" : ""}i=${encodeURIComponent(token)}`;
}

function until(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-1 text-[11px] ${
    on ? "border-white bg-white font-semibold text-black" : "border-white/15 text-white/70 hover:border-white/40"
  }`;

export default function InviteTab() {
  const [saved, setSaved] = useState<Saved | null>(readSaved);
  const [label, setLabel] = useState("");
  const [hours, setHours] = useState<number>(6);
  const [credits, setCredits] = useState<number>(3);
  const [guests, setGuests] = useState<number>(40);
  const [spawn, setSpawn] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [list, setList] = useState<InviteGuest[] | null>(null);
  const [copied, setCopied] = useState(false);

  const create = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await makeInvite({ hours, credits, spawn, label, guests });
      localStorage.setItem(KEY, JSON.stringify(r));
      setSaved(r);
      setList([]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const load = useCallback(() => {
    if (!saved) return;
    listGuests(saved.claims.i)
      .then((r) => setList(r.guests))
      .catch((e) => setErr((e as Error).message));
  }, [saved]);
  useEffect(() => {
    load();
    if (!saved) return;
    const t = window.setInterval(load, 20_000);
    return () => window.clearInterval(t);
  }, [load, saved]);

  if (saved) {
    const url = inviteUrl(saved.token);
    const c = saved.claims;
    return (
      <div className="space-y-3">
        <div className="flex flex-col items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-4 text-center">
          {c.l && <div className="text-sm font-semibold">{c.l}</div>}
          <QrCode text={url} size={220} />
          <div className="text-[11px] leading-snug text-white/55">
            Scan to sign in and build. Open until {until(c.e * 1000)}, {c.c} build credit{c.c === 1 ? "" : "s"} each, up
            to {c.m} guests.
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() =>
                navigator.clipboard?.writeText(url).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                })
              }
              className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-black"
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <a
              href={inviteUrl(saved.token, true)}
              target="_blank"
              rel="noreferrer"
              className="rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20"
            >
              Show on a big screen
            </a>
          </div>
        </div>

        {err && <div className="rounded-md bg-rose-500/15 px-3 py-2 text-xs text-rose-100">{err}</div>}

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-white/50">
            <span>Who joined{list ? ` (${list.length})` : ""}</span>
            <button type="button" onClick={load} className="hover:text-white">
              Refresh
            </button>
          </div>
          {list === null && <div className="text-xs text-white/40">Loading…</div>}
          {list?.length === 0 && <div className="text-xs text-white/40">Nobody yet. Their names show up here.</div>}
          {list?.map((g) => (
            <div key={g.user_id} className="mb-1.5 flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{g.name ?? g.email ?? "Guest"}</div>
                {g.email && g.name && <div className="truncate text-[11px] text-white/40">{g.email}</div>}
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm(`Stop ${g.name ?? g.email ?? "this guest"} from building?`)) return;
                  try {
                    await removeGuest(g.user_id);
                    setList((l) => l?.filter((x) => x.user_id !== g.user_id) ?? null);
                  } catch (e) {
                    setErr((e as Error).message);
                  }
                }}
                className="rounded px-2 py-1 text-[11px] text-white/50 hover:bg-white/10 hover:text-white"
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <div className="flex gap-2 border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm("End this invite now? Nobody new can join and its guests stop building.")) return;
              try {
                await endInvite(c.i);
              } catch (e) {
                setErr((e as Error).message);
                return;
              }
              localStorage.removeItem(KEY);
              setSaved(null);
              setList(null);
            }}
            className="rounded-md px-3 py-1.5 text-xs text-rose-200/80 hover:bg-rose-500/15"
          >
            End it now
          </button>
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem(KEY);
              setSaved(null);
              setList(null);
            }}
            className="rounded-md px-3 py-1.5 text-xs text-white/60 hover:bg-white/10"
          >
            Make another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-snug text-white/50">
        A QR code for a party. Guests scan it, sign in, and can ask Vibey for builds until it runs out, on their own small
        allowance paid from the console key. They land in Vibe City next to you.
      </p>
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        maxLength={60}
        placeholder="What is it called? (optional)"
        className="w-full rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
      />
      <Row title="Open for">
        {HOURS.map((h) => (
          <button key={h} type="button" className={chip(hours === h)} onClick={() => setHours(h)}>
            {h} hours
          </button>
        ))}
      </Row>
      <Row title="Builds each">
        {CREDITS.map(([n, label]) => (
          <button key={n} type="button" className={chip(credits === n)} onClick={() => setCredits(n)}>
            {label}
          </button>
        ))}
      </Row>
      <Row title="Up to">
        {GUESTS.map((n) => (
          <button key={n} type="button" className={chip(guests === n)} onClick={() => setGuests(n)}>
            {n} guests
          </button>
        ))}
      </Row>
      <Row title="They land at">
        {SPAWNS.map(([k, label]) => (
          <button key={k || "near"} type="button" className={chip(spawn === k)} onClick={() => setSpawn(k)}>
            {label}
          </button>
        ))}
      </Row>
      {err && <div className="rounded-md bg-rose-500/15 px-3 py-2 text-xs text-rose-100">{err}</div>}
      <button
        type="button"
        disabled={busy}
        onClick={() => void create()}
        className="w-full rounded-md bg-white py-2 text-sm font-semibold text-black disabled:opacity-40"
      >
        {busy ? "Making it…" : "Make the QR code"}
      </button>
      <p className="text-[10px] leading-snug text-white/35">
        Worst case {guests * credits} Fast builds if every guest uses every credit; each is capped at about $3 of agent
        time.
      </p>
    </div>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[11px] text-white/50">{title}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}
