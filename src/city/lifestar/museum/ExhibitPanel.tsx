/**
 * An exhibit card in the Hall of Firsts: the story, the words of the people
 * who did it, and an artifact you can use. Opens when you read a plinth,
 * closes when you walk away, press Close or Escape.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { FIRSTS } from "../layout";
import {
  CARD,
  EXHIBITS,
  GAME6,
  GAME6_NOTES,
  IMITATION,
  PROPOSAL_TOPICS,
  XOR,
  bernoulli,
  boardAfter,
  forward,
  fracText,
  makeCard,
  newNet,
  perceive,
  trainXor,
  type Exhibit,
} from "./exhibits";
import { startEliza, type ElizaChat } from "./eliza";

const glass = { background: "rgba(6,18,34,0.9)" };
const btn = "rounded-full border border-amber-200/40 px-3 py-1.5 text-xs font-bold text-amber-100 hover:bg-amber-200/10 disabled:opacity-40";
let seed = Date.now() % 2147483647 || 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export function ExhibitPanel(props: { id: string; onClose: () => void }) {
  const ex = EXHIBITS[props.id];
  const first = FIRSTS.find((f) => f.id === props.id);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [props]);
  if (!ex || !first) return null;
  return (
    <div className="pointer-events-auto fixed inset-x-2 bottom-24 top-16 z-40 mx-auto flex max-w-2xl flex-col overflow-hidden rounded-3xl border border-amber-200/30 text-white shadow-2xl sm:bottom-28 sm:top-20" style={glass} data-star-exhibit={ex.id}>
      <div className="flex items-start gap-3 border-b border-white/10 px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold uppercase tracking-[0.3em] text-amber-200">{first.year} · Hall of Firsts</div>
          <div className="text-2xl font-extrabold leading-tight">{first.title}</div>
          <div className="text-sm text-white/70">{ex.who}</div>
        </div>
        <button type="button" className={btn} onClick={props.onClose} aria-label="Close the exhibit">
          Close
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm leading-relaxed">
        {ex.story.map((p, i) => (
          <p key={i} className="text-white/90">
            {p}
          </p>
        ))}
        {ex.quote && (
          <figure className="border-l-2 border-amber-300/70 pl-4">
            <blockquote className="font-serif text-base italic text-amber-50">"{ex.quote.text}"</blockquote>
            <figcaption className="mt-1 text-xs text-white/60">{ex.quote.source}</figcaption>
          </figure>
        )}
        {ex.artifact !== "none" && (
          <section className="rounded-2xl border border-cyan-200/20 bg-black/30 p-4">
            <div className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-cyan-200">{ex.caption}</div>
            <Artifact ex={ex} />
          </section>
        )}
        {ex.note && <p className="text-xs text-white/55">{ex.note}</p>}
      </div>
    </div>
  );
}

function Artifact({ ex }: { ex: Exhibit }) {
  switch (ex.artifact) {
    case "noteg":
      return <NoteG />;
    case "imitation":
      return <Imitation />;
    case "proposal":
      return (
        <ol className="list-decimal space-y-1 pl-5 font-serif text-amber-50">
          {PROPOSAL_TOPICS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
      );
    case "perceptron":
      return <Perceptron />;
    case "eliza":
      return <ElizaTerminal />;
    case "layers":
      return <Layers />;
    case "chess":
      return <Chess />;
    default:
      return null;
  }
}

function NoteG() {
  const B = useMemo(() => bernoulli(8), []);
  const [n, setN] = useState(0);
  // Ada numbered only the ones that are not zero: her B1, B3, B5, B7 are today's B2, B4, B6, B8.
  const hers = [2, 4, 6, 8];
  return (
    <div>
      <div className="grid grid-cols-4 gap-2 text-center">
        {hers.map((m, i) => (
          <div key={m} className={`rounded-xl border px-2 py-3 ${i < n ? "border-amber-300/70 bg-amber-200/10" : "border-white/10"}`}>
            <div className="text-[11px] text-white/60">Ada's B{2 * i + 1}</div>
            <div className="font-mono text-lg font-bold text-amber-100">{i < n ? fracText(B[m]) : "?"}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" className={btn} disabled={n >= 4} onClick={() => setN((v) => v + 1)}>
          {n === 0 ? "Turn the crank" : n < 4 ? "Next number" : "Done"}
        </button>
        <span className="text-xs text-white/60">{n >= 4 ? "B7 = -1/30 is the number her table was built to reach. Each one is made from all the ones before it, which is why it needs a loop." : "Each turn works out the next one exactly, as a fraction."}</span>
      </div>
    </div>
  );
}

function ElizaTerminal(props: { compact?: boolean }) {
  const eliza = useRef<ElizaChat | null>(null);
  const [lines, setLines] = useState<Array<{ who: "eliza" | "you"; text: string }>>([]);
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    try {
      eliza.current = startEliza();
      setLines([{ who: "eliza", text: eliza.current.hello }]);
    } catch {
      setLines([{ who: "eliza", text: "THE TELETYPE IS JAMMED." }]);
    }
  }, []);
  useEffect(() => {
    box.current?.scrollTo({ top: 1e6 });
  }, [lines]);
  const send = async () => {
    const t = text.trim();
    if (!t || !eliza.current) return;
    setText("");
    setLines((l) => [...l, { who: "you", text: t.toUpperCase() }]);
    const r = await eliza.current.reply(t);
    setLines((l) => [...l, { who: "eliza", text: r }]);
  };
  return (
    <div className="rounded-xl bg-[#0d1408] p-3 font-mono text-[13px] text-lime-200" style={{ textShadow: "0 0 6px rgba(160,255,120,0.45)" }}>
      <div ref={box} className={`${props.compact ? "h-32" : "h-48"} space-y-1 overflow-y-auto`} data-eliza-log>
        {lines.map((l, i) => (
          <div key={i} className={l.who === "you" ? "text-lime-100/70" : ""}>
            {l.who === "you" ? "> " : ""}
            {l.text}
          </div>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          maxLength={160}
          placeholder="Type, then Enter"
          className="min-w-0 flex-1 rounded-md border border-lime-300/30 bg-black/40 px-2 py-1.5 text-lime-100 outline-none placeholder:text-lime-200/40"
          data-eliza-input
        />
        <button type="submit" className="rounded-md border border-lime-300/40 px-3 text-lime-100">
          Send
        </button>
      </form>
    </div>
  );
}

function Imitation() {
  const [i, setI] = useState(0);
  const [eliza] = useState(() => {
    try {
      return startEliza();
    } catch {
      return null;
    }
  });
  const [answers, setAnswers] = useState<{ a: string; b: string; machine: "a" | "b" } | null>(null);
  const [pick, setPick] = useState<"a" | "b" | null>(null);
  const [score, setScore] = useState({ right: 0, played: 0 });
  useEffect(() => {
    let live = true;
    setPick(null);
    setAnswers(null);
    const q = IMITATION[i % IMITATION.length];
    void (eliza ? eliza.reply(q.q) : Promise.resolve("PLEASE GO ON")).then((m) => {
      if (!live) return;
      const machineFirst = rand() < 0.5;
      setAnswers(machineFirst ? { a: m, b: q.person, machine: "a" } : { a: q.person, b: m, machine: "b" });
    });
    return () => {
      live = false;
    };
  }, [i, eliza]);
  const q = IMITATION[i % IMITATION.length];
  return (
    <div className="space-y-2">
      <div className="text-white/80">
        <span className="font-bold text-cyan-200">Judge:</span> {q.q}
      </div>
      {answers &&
        (["a", "b"] as const).map((k) => (
          <button
            key={k}
            type="button"
            disabled={pick !== null}
            onClick={() => {
              setPick(k);
              setScore((s) => ({ right: s.right + (k === answers.machine ? 1 : 0), played: s.played + 1 }));
            }}
            className={`block w-full rounded-xl border px-3 py-2 text-left ${pick && k === answers.machine ? "border-rose-300/70 bg-rose-300/10" : pick ? "border-emerald-300/50" : "border-white/15 hover:bg-white/5"}`}
          >
            <span className="font-bold text-white/60">{k.toUpperCase()}:</span> {answers[k]}
            {pick && <span className="ml-2 text-xs text-white/60">{k === answers.machine ? "(ELIZA, 1966)" : "(a person)"}</span>}
          </button>
        ))}
      <div className="flex items-center gap-3 text-xs text-white/60">
        {!pick ? <span>Tap the one you think is the machine.</span> : <span>{pick === answers?.machine ? "Caught it." : "Fooled."} You have spotted the machine {score.right} of {score.played}.</span>}
        {pick && (
          <button type="button" className={btn} onClick={() => setI((v) => v + 1)}>
            Next question
          </button>
        )}
      </div>
    </div>
  );
}

function Perceptron() {
  const [w, setW] = useState(() => new Array(CARD * CARD + 1).fill(0));
  const [card, setCard] = useState(() => makeCard(rand));
  const [last, setLast] = useState<{ guess: boolean; right: boolean } | null>(null);
  const [log, setLog] = useState<boolean[]>([]);
  const look = () => {
    const r = perceive(w, card.px, card.right);
    setW(r.w);
    setLast({ guess: r.guess, right: card.right });
    setLog((l) => [...l.slice(-19), r.guess === card.right]);
  };
  const next = () => {
    setCard(makeCard(rand));
    setLast(null);
  };
  const max = Math.max(1, ...w.slice(0, CARD * CARD).map(Math.abs));
  const grid = (cells: (i: number) => string) => (
    <div className="grid w-24 grid-cols-5 gap-0.5">
      {Array.from({ length: CARD * CARD }, (_, i) => (
        <div key={i} className="h-4 w-4 rounded-[3px]" style={{ background: cells(i) }} />
      ))}
    </div>
  );
  const ok = log.filter(Boolean).length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-5">
        <div>
          <div className="mb-1 text-[11px] text-white/60">The card</div>
          {grid((i) => (card.px[i] ? "#ffe9a8" : "rgba(255,255,255,0.08)"))}
        </div>
        <div>
          <div className="mb-1 text-[11px] text-white/60">Its weights (gold says right, blue says left)</div>
          {grid((i) => {
            const v = w[i] / max;
            return v > 0 ? `rgba(255,200,90,${0.15 + v * 0.85})` : v < 0 ? `rgba(90,190,255,${0.15 - v * 0.85})` : "rgba(255,255,255,0.08)";
          })}
        </div>
        <div className="text-xs text-white/75">
          {last ? (
            <>
              It said <b>{last.guess ? "right" : "left"}</b>. The mark is on the <b>{last.right ? "right" : "left"}</b>.
              <br />
              {last.guess === last.right ? "Correct, so nothing changes." : "Wrong, so it nudges every weight under the mark."}
            </>
          ) : (
            "Show it the card and let it guess."
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!last ? (
          <button type="button" className={btn} onClick={look}>
            Show it the card
          </button>
        ) : (
          <button type="button" className={btn} onClick={next}>
            Next card
          </button>
        )}
        <button
          type="button"
          className={btn}
          onClick={() => {
            let ww = w;
            const l: boolean[] = [];
            for (let i = 0; i < 20; i++) {
              const c = makeCard(rand);
              const r = perceive(ww, c.px, c.right);
              ww = r.w;
              l.push(r.guess === c.right);
            }
            setW(ww);
            setLog((o) => [...o, ...l].slice(-20));
            next();
          }}
        >
          Show it 20 more
        </button>
        <span className="text-xs text-white/60">{log.length ? `Right ${ok} of its last ${log.length}.` : ""}</span>
      </div>
    </div>
  );
}

function Layers() {
  const [net, setNet] = useState(() => newNet(rand));
  const [epochs, setEpochs] = useState(0);
  const [err, setErr] = useState<number | null>(null);
  const run = (k: number) => {
    let n = net,
      e = 0;
    for (let i = 0; i < k; i++) ({ net: n, err: e } = trainXor(n));
    setNet(n);
    setErr(e);
    setEpochs((v) => v + k);
  };
  return (
    <div className="space-y-3">
      <table className="w-full max-w-xs text-center font-mono text-sm">
        <thead className="text-[11px] text-white/60">
          <tr>
            <th>A</th>
            <th>B</th>
            <th>A XOR B</th>
            <th>The network says</th>
          </tr>
        </thead>
        <tbody>
          {XOR.map(([a, b, t]) => {
            const y = forward(net, a, b).y;
            const good = Math.abs(y - t) < 0.2;
            return (
              <tr key={`${a}${b}`}>
                <td>{a}</td>
                <td>{b}</td>
                <td>{t}</td>
                <td className={good ? "text-emerald-300" : "text-white/70"}>{y.toFixed(2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={() => run(100)}>
          Learn 100 times
        </button>
        <button type="button" className={btn} onClick={() => run(1000)}>
          Learn 1,000 times
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => {
            setNet(newNet(rand));
            setEpochs(0);
            setErr(null);
          }}
        >
          Start over
        </button>
        <span className="text-xs text-white/60">{epochs ? `${epochs.toLocaleString()} passes, error ${err?.toFixed(3)}` : "One output, three hidden units, random to start."}</span>
      </div>
    </div>
  );
}

const PIECES: Record<string, string> = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
function Chess() {
  const [ply, setPly] = useState(GAME6.length);
  const sq = boardAfter(ply);
  const lastMove = ply > 0 ? GAME6[ply - 1] : null;
  const at = (s: string) => (8 - +s[1]) * 8 + (s.charCodeAt(0) - 97);
  const lit = lastMove ? new Set([at(lastMove.from), at(lastMove.to)]) : new Set<number>();
  const note = GAME6_NOTES[ply - 1];
  return (
    <div className="flex flex-wrap gap-4">
      <div className="grid h-64 w-64 shrink-0 grid-cols-8 overflow-hidden rounded-lg border border-white/20">
        {sq.map((p, i) => {
          const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
          return (
            <div key={i} className="flex items-center justify-center text-[26px] leading-none" style={{ background: lit.has(i) ? (dark ? "#a08a3c" : "#d8c872") : dark ? "#4a6a8a" : "#c8d6e4", color: p === p.toUpperCase() ? "#fffdf6" : "#101418", textShadow: p === p.toUpperCase() ? "0 0 2px #000, 0 0 2px #000" : "none" }}>
              {p !== "." ? PIECES[p] : ""}
            </div>
          );
        })}
      </div>
      <div className="min-w-[10rem] flex-1 space-y-2 text-xs">
        <div className="flex gap-2">
          <button type="button" className={btn} onClick={() => setPly(0)}>
            Start
          </button>
          <button type="button" className={btn} disabled={ply === 0} onClick={() => setPly((v) => v - 1)}>
            Back
          </button>
          <button type="button" className={btn} disabled={ply >= GAME6.length} onClick={() => setPly((v) => v + 1)}>
            Next
          </button>
        </div>
        <div className="font-mono leading-6 text-white/75">
          {GAME6.map((m, i) => (
            <span key={i} className={i === ply - 1 ? "rounded bg-amber-200/20 px-1 text-amber-100" : ""}>
              {i % 2 === 0 ? `${i / 2 + 1}. ` : ""}
              {m.san}{" "}
            </span>
          ))}
          <span className="text-white/50">1-0</span>
        </div>
        {note && <div className="text-amber-100">{note}</div>}
      </div>
    </div>
  );
}
