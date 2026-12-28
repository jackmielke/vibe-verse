/**
 * The First Drawing, in crayon, torn in four. Each quarter is drawn only once it
 * is found; the missing ones leave a faint outline. Put together it is a chick
 * and Vibey beside a cardboard house with a round door, under a red DENIED
 * stamp. In The Attic it hangs taped back together with a green YES over that.
 */
import { useId } from "react";
import type { Piece } from "./firstDrawing";

const W = 400, H = 300;
/** A torn line, the same every time. */
function torn(from: number, to: number, at: number, steps: number, seed: number, vertical: boolean): [number, number][] {
  const out: [number, number][] = []; let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i <= steps; i++) { const t = from + ((to - from) * i) / steps; const off = i === 0 || i === steps ? 0 : (rnd() - 0.5) * 11; out.push(vertical ? [at + off, t] : [t, at + off]); }
  return out;
}
const VCUT = torn(0, H, W / 2, 14, 7, true);   // top to bottom
const HCUT = torn(0, W, H / 2 + 4, 18, 11, false); // left to right
const crossAt = (cut: [number, number][], v: number, i: 0 | 1) => { for (let k = 1; k < cut.length; k++) { const a = cut[k - 1], b = cut[k]; if ((a[i] - v) * (b[i] - v) <= 0) { const t = (v - a[i]) / (b[i] - a[i] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as [number, number]; } } return cut[0]; };
// Where the two tears meet, near the middle.
const MID = crossAt(HCUT, W / 2, 0);
const vTop = VCUT.filter((p) => p[1] < MID[1]), vBot = VCUT.filter((p) => p[1] > MID[1]);
const hLeft = HCUT.filter((p) => p[0] < MID[0]), hRight = HCUT.filter((p) => p[0] > MID[0]);
const poly = (pts: [number, number][]) => pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
const QUARTERS: Record<Piece["quarter"], string> = {
  tl: poly([[0, 0], ...vTop, MID, ...[...hLeft].reverse()]),
  tr: poly([[W, 0], [W, hRight[hRight.length - 1][1]], ...[...hRight].reverse(), MID, ...[...vTop].reverse()]),
  bl: poly([[0, H], ...hLeft, MID, ...vBot, [W / 2, H]]),
  br: poly([[W, H], [W / 2, H], ...[...vBot].reverse(), MID, ...hRight]),
};
/** How far each piece drifts while it is still loose. */
const LOOSE: Record<Piece["quarter"], [number, number, number]> = { tl: [-7, -6, -2.2], tr: [7, -5, 1.8], bl: [-6, 7, 1.4], br: [6, 6, -1.6] };

function Picture() {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {/* The sun, with a face, because of course. */}
      <circle cx="346" cy="48" r="22" stroke="#f2b51d" strokeWidth="6" />
      <path d="M346 14v-9M346 82v9M380 48h9M312 48h-9M370 24l6-6M322 72l-6 6M370 72l6 6M322 24l-6-6" stroke="#f2b51d" strokeWidth="5" />
      <path d="M338 44v1M354 44v1" stroke="#9a5a10" strokeWidth="5" /><path d="M337 54q9 7 18 0" stroke="#9a5a10" strokeWidth="3" />
      {/* The ground. */}
      <path d="M8 262q100-14 196-4t188-6" stroke="#5cae4a" strokeWidth="7" />
      <path d="M20 276q80-8 160-2M230 274q70-6 150 0" stroke="#5cae4a" strokeWidth="4" />
      {/* The cardboard house. */}
      <path d="M44 120l62-62 66 62" stroke="#b9793a" strokeWidth="7" />
      <path d="M58 116v140M156 116v142M58 256h98" stroke="#b9793a" strokeWidth="7" />
      <path d="M70 132l22-2M120 130l24 1M66 150l14 1M136 150l12-1" stroke="#d3a86e" strokeWidth="4" />
      <rect x="72" y="140" width="26" height="22" stroke="#3a66c9" strokeWidth="5" /><rect x="118" y="140" width="26" height="22" stroke="#3a66c9" strokeWidth="5" />
      {/* The round door, which is the whole point. */}
      <circle cx="107" cy="216" r="30" stroke="#2f5fd0" strokeWidth="7" />
      <circle cx="107" cy="216" r="20" stroke="#6f8fe6" strokeWidth="3" />
      <circle cx="124" cy="218" r="3.5" fill="#e8b02a" stroke="#e8b02a" strokeWidth="2" />
      <path d="M100 76l6-6 7 6" stroke="#d8453a" strokeWidth="4" />
      {/* Vibey. */}
      <path d="M264 80v-16" stroke="#55606e" strokeWidth="4" /><circle cx="264" cy="60" r="5" fill="#e8453c" stroke="#e8453c" strokeWidth="2" />
      <ellipse cx="264" cy="112" rx="32" ry="28" stroke="#55606e" strokeWidth="6" />
      <path d="M252 106v2M276 106v2" stroke="#22272e" strokeWidth="8" /><path d="M253 122q11 9 22 0" stroke="#22272e" strokeWidth="4" />
      <ellipse cx="264" cy="190" rx="34" ry="42" stroke="#55606e" strokeWidth="6" />
      <path d="M264 172l2 2" stroke="#3a8fe0" strokeWidth="9" />
      <path d="M232 182l-22-16M296 184l22 14" stroke="#55606e" strokeWidth="6" />
      <path d="M250 230v22M278 230v22M242 252h14M272 252h14" stroke="#55606e" strokeWidth="6" />
      {/* The chick, holding Vibey's hand. */}
      <circle cx="334" cy="222" r="17" stroke="#efc21f" strokeWidth="6" />
      <path d="M327 218v1" stroke="#22272e" strokeWidth="6" /><path d="M347 222l9 3-9 3" stroke="#e8892b" strokeWidth="4" />
      <path d="M330 240v14M340 240v14" stroke="#e8892b" strokeWidth="4" /><path d="M322 212l-4-8M330 206l-1-8" stroke="#efc21f" strokeWidth="3" />
      <path d="M318 198q4 6 2 12" stroke="#55606e" strokeWidth="5" />
      {/* Words. */}
      <text x="30" y="38" fontSize="25" fill="#d23a30" fontFamily='"Marker Felt","Comic Sans MS","Segoe Print",cursive'>me and Vibey</text>
      <path d="M172 42q60 0 76 26" stroke="#d23a30" strokeWidth="3" /><path d="M238 62l10 7 1-12" stroke="#d23a30" strokeWidth="3" />
      <text x="292" y="290" fontSize="13" fill="#6b5a3a" fontFamily='"Marker Felt","Comic Sans MS","Segoe Print",cursive'>by me, age 6</text>
    </g>
  );
}
function Stamp({ yes }: { yes: boolean }) {
  return (
    <g transform={`rotate(${yes ? 9 : -11} 200 152)`} opacity={yes ? 0.92 : 0.8} fontFamily="Impact, 'Arial Black', system-ui, sans-serif" fontWeight={900}>
      {yes ? (
        <><rect x="140" y="104" width="120" height="76" rx="6" fill="none" stroke="#2b8a4a" strokeWidth="7" /><text x="200" y="166" fontSize="60" textAnchor="middle" fill="#2b8a4a" letterSpacing="2">YES</text></>
      ) : (
        <><rect x="96" y="118" width="208" height="62" rx="5" fill="none" stroke="#c2281f" strokeWidth="6" /><text x="200" y="166" fontSize="46" textAnchor="middle" fill="#c2281f" letterSpacing="6">DENIED</text></>
      )}
    </g>
  );
}

export function Drawing({ have, approved = false, className, style }: { have: ReadonlyArray<Piece["quarter"]>; approved?: boolean; className?: string; style?: React.CSSProperties }) {
  const uid = useId().replace(/:/g, ""); const whole = have.length === 4;
  return (
    <svg viewBox={`-16 -16 ${W + 32} ${H + 32}`} className={className} style={style} role="img" aria-label={whole ? "The first drawing: me and Vibey, beside a cardboard house with a round door" : `The first drawing, ${have.length} of 4 pieces`}>
      <defs>
        <filter id={`wax${uid}`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="d" />
          <feComposite in="d" in2="n" operator="arithmetic" k1="0" k2="1" k3="-.18" k4=".05" />
        </filter>
        {(Object.keys(QUARTERS) as Piece["quarter"][]).map((q) => <clipPath key={q} id={`q${q}${uid}`}><polygon points={QUARTERS[q]} /></clipPath>)}
      </defs>
      {(Object.keys(QUARTERS) as Piece["quarter"][]).map((q) => {
        const got = have.includes(q); const [dx, dy, r] = whole ? [0, 0, 0] : LOOSE[q];
        if (!got) return <polygon key={q} points={QUARTERS[q]} fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.28)" strokeDasharray="5 6" strokeWidth="1.5" transform={`translate(${dx} ${dy}) rotate(${r} 200 150)`} />;
        return (
          <g key={q} transform={`translate(${dx} ${dy}) rotate(${r} 200 150)`}>
            <polygon points={QUARTERS[q]} fill="#f5eed8" stroke="#d9ccaa" strokeWidth="1.2" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,.35))" }} />
            <g clipPath={`url(#q${q}${uid})`}><g filter={`url(#wax${uid})`}><Picture /><Stamp yes={false} /></g></g>
          </g>
        );
      })}
      {whole && (
        <g opacity=".55">{/* Tape over the tears. */}
          <rect x="186" y="40" width="28" height="70" fill="#f3e6a6" transform="rotate(4 200 75)" /><rect x="188" y="196" width="28" height="70" fill="#f3e6a6" transform="rotate(-3 200 230)" />
          <rect x="60" y="140" width="70" height="26" fill="#f3e6a6" transform="rotate(-2 95 153)" /><rect x="270" y="144" width="70" height="26" fill="#f3e6a6" transform="rotate(3 305 157)" />
        </g>
      )}
      {approved && whole && <g filter={`url(#wax${uid})`}><Stamp yes /></g>}
    </svg>
  );
}
