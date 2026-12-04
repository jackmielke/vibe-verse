/**
 * /creators and /creators/:id: who built the Vibe Verse, and what each of
 * them made, as a gallery.
 *
 * The data is `src/creators/roster.ts` (hand-written credits, plus everything
 * the cinema, the gallery and build mode already know). Guest games come live
 * from the portal, grouped by whoever the submission named as its author.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ExternalLink, Gamepad2, Sparkles, Wand2 } from "lucide-react";
import {
  allCreators,
  countMade,
  initials,
  MAKERS,
  type Creator,
  type Made,
  type MadeKind,
} from "@/creators/roster";
import { listPortalGames, type PortalGameListing } from "@/portal/api";
import { PLAYABLE } from "@/worlds/registry";

const KIND_LABEL: Record<MadeKind, string> = {
  world: "World",
  film: "Film",
  art: "Painting",
  place: "Place",
  idea: "Idea",
  build: "Build",
  character: "Character",
};

/** Things with a picture, one per picture, so a card never repeats a thumbnail. */
const uniqueByImage = (items: Made[]): Made[] => {
  const seen = new Set<string>();
  return items.filter((m) => !!m.image && !seen.has(m.image) && (seen.add(m.image), true));
};

const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Avatar({ c, size = 64 }: { c: Creator; size?: number }) {
  return (
    <div
      className="relative grid shrink-0 place-items-center rounded-full font-heading font-bold text-black"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: `radial-gradient(circle at 30% 25%, #fff8 0, transparent 45%), ${c.accent}`,
        boxShadow: `0 0 0 3px #0b0f1f, 0 0 0 5px ${c.accent}66, 0 10px 30px -8px ${c.accent}aa`,
      }}
      aria-hidden
    >
      {c.crew ? c.name[0] : initials(c.name)}
      <span
        className="absolute -bottom-1 -right-1 grid place-items-center rounded-full bg-[#0b0f1f]"
        style={{ width: size * 0.42, height: size * 0.42, fontSize: size * 0.24 }}
      >
        {c.emoji}
      </span>
    </div>
  );
}

function Thumb({ src, alt, className = "" }: { src?: string; alt: string; className?: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) {
    return <div className={`bg-gradient-to-br from-white/10 to-white/[0.02] ${className}`} aria-hidden />;
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setBad(true)} className={`object-cover ${className}`} />;
}

/** A link that works for both paths inside the site and full URLs. */
function Go({ href, className, children, label }: { href?: string; className?: string; children: React.ReactNode; label?: string }) {
  if (!href) return <div className={className}>{children}</div>;
  if (/^https?:/.test(href)) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={className} aria-label={label}>
        {children}
      </a>
    );
  }
  return (
    <Link to={href} className={className} aria-label={label}>
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// The index
// ---------------------------------------------------------------------------

function Spotlight({ c }: { c: Creator }) {
  const picks = uniqueByImage(c.shelves.flatMap((s) => s.items)).slice(0, 3);
  return (
    <section
      className="relative overflow-hidden rounded-[28px] border border-white/10"
      style={{ background: `linear-gradient(135deg, ${c.accent}22, #0b0f1f 60%)` }}
    >
      {c.cover && (
        <Thumb src={c.cover} alt="" className="absolute inset-0 h-full w-full opacity-35 [mask-image:linear-gradient(90deg,transparent,black_55%)]" />
      )}
      <div className="relative grid gap-6 p-6 sm:p-9 md:grid-cols-[1.1fr_1fr] md:items-center">
        <div>
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: c.accent }}>
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> Creator spotlight
          </div>
          <div className="flex items-center gap-4">
            <Avatar c={c} size={72} />
            <div>
              <h2 className="font-heading text-[30px] font-bold leading-tight sm:text-[38px]">{c.name}</h2>
              <div className="text-[14px] text-white/65">{c.role}</div>
            </div>
          </div>
          <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-white/85">{c.tagline}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {c.shelves.map((s) => (
              <span key={s.title} className="rounded-full bg-white/[0.07] px-3 py-1 text-[12px] text-white/75">
                {s.title} · {s.items.length}
              </span>
            ))}
          </div>
          <Link
            to={`/creators/${c.id}`}
            className="mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-semibold text-black transition hover:brightness-110"
            style={{ background: c.accent }}
          >
            See everything {c.name.split(" ")[0]} made <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {picks.map((m, i) => (
            <Link
              key={m.title}
              to={`/creators/${c.id}`}
              className={`group relative overflow-hidden rounded-2xl border border-white/10 bg-black/40 ${i === 0 ? "col-span-2 aspect-[16/8]" : "aspect-[4/3]"}`}
            >
              <Thumb src={m.image} alt={m.title} className="h-full w-full transition duration-500 group-hover:scale-[1.04]" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2.5 pt-8">
                <div className="truncate text-[12.5px] font-semibold">{m.title}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function CreatorCard({ c }: { c: Creator }) {
  const picks = uniqueByImage(c.shelves.flatMap((s) => s.items)).slice(0, 3);
  const n = countMade(c);
  return (
    <Link
      to={`/creators/${c.id}`}
      className="group flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.05]"
    >
      <div className="relative h-28 overflow-hidden">
        <Thumb src={c.cover ?? picks[0]?.image} alt="" className="h-full w-full opacity-70 transition duration-500 group-hover:scale-105" />
        <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent, #0d1226), linear-gradient(90deg, ${c.accent}33, transparent)` }} />
      </div>
      <div className="-mt-9 flex flex-1 flex-col px-5 pb-5">
        <Avatar c={c} size={60} />
        <h3 className="mt-3 font-heading text-[20px] font-bold leading-tight">{c.name}</h3>
        <div className="text-[13px]" style={{ color: c.accent }}>{c.role}</div>
        <p className="mt-2 flex-1 text-[14px] leading-relaxed text-white/70">{c.tagline}</p>
        {picks.length > 0 && (
          <div className="mt-4 flex gap-2">
            {picks.map((m) => (
              <Thumb key={m.title} src={m.image} alt={m.title} className="aspect-square w-14 rounded-xl border border-white/10" />
            ))}
            {n > picks.length && (
              <div className="grid aspect-square w-14 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-[12px] text-white/60">
                +{n - picks.length}
              </div>
            )}
          </div>
        )}
      </div>
    </Link>
  );
}

/** Guest games from the portal, grouped by the author each submission named. */
function GuestCreators() {
  const [games, setGames] = useState<PortalGameListing[] | null>(null);
  useEffect(() => {
    let live = true;
    listPortalGames()
      .then((r) => live && setGames(r.games))
      .catch(() => live && setGames([]));
    return () => {
      live = false;
    };
  }, []);
  const groups = useMemo(() => {
    const m = new Map<string, PortalGameListing[]>();
    for (const g of games ?? []) {
      const who = (g.author ?? "").trim();
      // Our own reference game is not a guest.
      if (!who || /^the vibe ?verse$/i.test(who)) continue;
      m.set(who, [...(m.get(who) ?? []), g]);
    }
    return [...m.entries()];
  }, [games]);
  if (games === null || groups.length === 0) return null;
  return (
    <section className="mt-16">
      <SectionHead kicker="From outside" title="Guest game makers" line="Games built somewhere else and brought into the arcade. They play inside the Vibe Verse and pay out Vibey Coins." />
      <div className="grid gap-3 sm:grid-cols-2">
        {groups.map(([who, list]) => (
          <div key={who} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center gap-2 text-[13px] text-white/60">
              <Gamepad2 className="h-4 w-4 text-emerald-300" aria-hidden /> {who}
            </div>
            <ul className="mt-2 space-y-2">
              {list.map((g) => (
                <li key={g.slug}>
                  <Link to={`/play/${g.slug}`} className="group flex items-baseline justify-between gap-3">
                    <span className="font-semibold group-hover:underline">{g.title}</span>
                    <span className="text-[12px] text-white/45">Play</span>
                  </Link>
                  {g.tagline && <p className="text-[13px] text-white/60">{g.tagline}</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function SectionHead({ kicker, title, line }: { kicker: string; title: string; line?: string }) {
  return (
    <header className="mb-5">
      <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45">{kicker}</div>
      <h2 className="mt-1 font-heading text-[24px] font-bold sm:text-[28px]">{title}</h2>
      {line && <p className="mt-1 max-w-2xl text-[14.5px] leading-relaxed text-white/65">{line}</p>}
    </header>
  );
}

function BecomeABuilder() {
  const doors = [
    { icon: <Sparkles className="h-5 w-5" />, title: "Ask Vibey", line: "Builders get a sparkle in the corner of every world. Say what you want and watch it ship.", href: "/city" , cta: "Open a world" },
    { icon: <Wand2 className="h-5 w-5" />, title: "Build from your own Claude", line: "Connect the Vibe Verse to Claude Code and propose new worlds, scenes and ideas.", href: "/connect", cta: "Connect" },
    { icon: <Gamepad2 className="h-5 w-5" />, title: "Bring a game", line: "Made a game somewhere else? Paste one link and it can join the arcade.", href: "/submit-game", cta: "Submit a game" },
  ];
  return (
    <section className="mt-16 rounded-[28px] border border-white/10 bg-gradient-to-br from-violet-500/15 via-transparent to-teal-400/10 p-6 sm:p-8">
      <SectionHead kicker="Your turn" title="Everyone is a builder" line="Three ways in. Whatever you make shows up on this page with your name on it." />
      <div className="grid gap-3 md:grid-cols-3">
        {doors.map((d) => (
          <Link key={d.title} to={d.href} className="group flex flex-col rounded-2xl border border-white/10 bg-black/25 p-4 transition hover:border-white/25">
            <div className="text-violet-200">{d.icon}</div>
            <div className="mt-2 font-semibold">{d.title}</div>
            <p className="mt-1 flex-1 text-[13.5px] leading-relaxed text-white/65">{d.line}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-white/85 group-hover:text-white">
              {d.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function CreatorsIndex() {
  const creators = useMemo(() => allCreators(), []);
  const people = creators.filter((c) => !c.crew);
  const crew = creators.filter((c) => c.crew);
  const spot = people.find((c) => c.spotlight) ?? people[0];
  const rest = people.filter((c) => c !== spot);
  const made = people.reduce((n, c) => n + countMade(c), 0);

  return (
    <>
      <header className="mt-5 mb-10 max-w-3xl">
        <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-300/90">Creators</div>
        <h1 className="mt-2 font-heading text-[38px] font-bold leading-[1.05] sm:text-[56px]">
          The people who built <span className="bg-gradient-to-r from-teal-300 via-sky-300 to-violet-300 bg-clip-text text-transparent">the Vibe Verse</span>
        </h1>
        <p className="mt-4 text-[16px] leading-relaxed text-white/70">
          Every world, film, painting and building here started with somebody asking for it. This is who, and what they made.
        </p>
        <div className="mt-6 flex flex-wrap gap-6 text-[13px] text-white/55">
          <Stat n={people.length} label={people.length === 1 ? "builder" : "builders"} />
          <Stat n={made} label="things made" />
          <Stat n={PLAYABLE.length} label="worlds to visit" />
        </div>
      </header>

      {spot && <Spotlight c={spot} />}

      {rest.length > 0 && (
        <section className="mt-14">
          <SectionHead kicker="Builders" title="Everybody building here" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[spot, ...rest].filter(Boolean).map((c) => (
              <CreatorCard key={c!.id} c={c!} />
            ))}
          </div>
        </section>
      )}

      <GuestCreators />

      <section className="mt-16 grid gap-4 md:grid-cols-2">
        {crew.map((c) => (
          <div key={c.id} className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
            <div className="flex items-center gap-4">
              <Avatar c={c} size={52} />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45">The crew</div>
                <h3 className="font-heading text-[20px] font-bold">{c.name}</h3>
              </div>
            </div>
            {c.bio.map((p) => (
              <p key={p} className="mt-3 text-[14px] leading-relaxed text-white/70">{p}</p>
            ))}
          </div>
        ))}
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45">With thanks</div>
          <h3 className="font-heading text-[20px] font-bold">The pieces we build with</h3>
          <ul className="mt-3 space-y-3">
            {MAKERS.map((m) => (
              <li key={m.name}>
                <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold hover:underline">
                  {m.name} <ExternalLink className="h-3 w-3 text-white/40" aria-hidden />
                </a>
                <div className="text-[13.5px] text-white/60">{m.what}</div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <BecomeABuilder />
    </>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div>
      <span className="font-heading text-[26px] font-bold text-white">{n}</span> <span>{label}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One profile
// ---------------------------------------------------------------------------

const SHELF_CAP = 8;

function MadeCard({ m, accent }: { m: Made; accent: string }) {
  return (
    <Go href={m.href} label={m.title} className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:border-white/25">
      <div className={`relative overflow-hidden bg-black/40 aspect-video`}>
        {m.image || m.kind !== "build" ? (
          <Thumb src={m.image} alt={m.title} className="h-full w-full transition duration-500 group-hover:scale-[1.04]" />
        ) : (
          <div
            className="flex h-full w-full flex-col justify-end p-3"
            style={{ background: `radial-gradient(circle at 80% 20%, ${accent}55, transparent 60%), linear-gradient(135deg, #1b2140, #0d1226)` }}
          >
            <div className="text-[34px] leading-none" aria-hidden>🛠️</div>
            <div className="mt-2 line-clamp-2 font-heading text-[15px] font-bold leading-snug text-white/90">{m.title.split(":")[0]}</div>
          </div>
        )}
        <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider backdrop-blur" style={{ color: accent }}>
          {KIND_LABEL[m.kind]}
        </span>
        {m.date && (
          <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10.5px] text-white/80 backdrop-blur">{dayLabel(m.date)}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3.5">
        <div className="font-semibold leading-snug">{m.title}</div>
        {m.credit && <div className="mt-0.5 text-[12px] text-white/50">{m.credit}</div>}
        {m.note && <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-white/65">{m.note}</p>}
      </div>
    </Go>
  );
}

function ShelfView({ title, line, items, accent }: { title: string; line?: string; items: Made[]; accent: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHELF_CAP);
  if (!items.length) return null;
  return (
    <section className="mt-12">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-heading text-[22px] font-bold sm:text-[26px]">
            {title} <span className="text-white/35">{items.length}</span>
          </h2>
          {line && <p className="text-[14px] text-white/60">{line}</p>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((m, i) => (
          <MadeCard key={`${m.title}-${i}`} m={m} accent={accent} />
        ))}
      </div>
      {items.length > SHELF_CAP && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-4 rounded-full border border-white/15 px-4 py-2 text-[13px] text-white/80 hover:border-white/35 hover:text-white"
        >
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </section>
  );
}

function Profile({ c, others }: { c: Creator; others: Creator[] }) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [c.id]);
  return (
    <>
      <section className="relative mt-5 overflow-hidden rounded-[28px] border border-white/10">
        <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${c.accent}30, #0b0f1f 70%)` }} />
        {c.cover && <Thumb src={c.cover} alt="" className="absolute inset-0 h-full w-full opacity-40 [mask-image:linear-gradient(180deg,black,transparent)]" />}
        <div className="relative p-6 pt-24 sm:p-10 sm:pt-36">
          <Avatar c={c} size={92} />
          <h1 className="mt-4 font-heading text-[36px] font-bold leading-tight sm:text-[50px]">{c.name}</h1>
          <div className="text-[15px] font-semibold" style={{ color: c.accent }}>{c.role}</div>
          <div className="mt-4 max-w-2xl space-y-3">
            {c.bio.map((p) => (
              <p key={p} className="text-[15.5px] leading-relaxed text-white/80">{p}</p>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {c.shelves.map((s) => (
              <a key={s.title} href={`#${encodeURIComponent(s.title)}`} className="rounded-full bg-black/35 px-3 py-1 text-[12.5px] text-white/80 hover:bg-black/55">
                {s.title} · {s.items.length}
              </a>
            ))}
          </div>
        </div>
      </section>

      {c.shelves.map((s) => (
        <div key={s.title} id={encodeURIComponent(s.title)} className="scroll-mt-20">
          <ShelfView title={s.title} line={s.line} items={s.items} accent={c.accent} />
        </div>
      ))}

      {others.length > 0 && (
        <section className="mt-16">
          <SectionHead kicker="Creators" title="More builders" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((o) => (
              <CreatorCard key={o.id} c={o} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function Creators() {
  const { id } = useParams<{ id?: string }>();
  const creators = useMemo(() => allCreators(), []);
  const one = id ? creators.find((c) => c.id === id) : undefined;

  useEffect(() => {
    document.title = one ? `${one.name} · Creators · Vibe Verse` : "Creators · Vibe Verse";
  }, [one]);

  return (
    <main className="min-h-[100dvh] w-full bg-[#0b0f1f] font-body text-white">
      <div className="mx-auto max-w-6xl px-4 pb-24 pt-20 sm:px-6">
        {id ? (
          <Link to="/creators" className="inline-flex items-center gap-1 text-[13px] text-white/55 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> All creators
          </Link>
        ) : (
          <Link to="/" className="inline-flex items-center gap-1 text-[13px] text-white/55 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to the Vibe Verse
          </Link>
        )}
        {id && !one ? (
          <div className="mt-16 text-center">
            <h1 className="font-heading text-[28px] font-bold">Nobody by that name yet</h1>
            <p className="mt-2 text-white/65">Maybe they have not shipped their first build.</p>
            <Link to="/creators" className="mt-6 inline-block rounded-full bg-white px-5 py-2 font-semibold text-black">
              See every creator
            </Link>
          </div>
        ) : one ? (
          <Profile c={one} others={creators.filter((c) => c !== one && !c.crew)} />
        ) : (
          <CreatorsIndex />
        )}
      </div>
    </main>
  );
}
