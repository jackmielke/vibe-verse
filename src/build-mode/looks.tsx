/**
 * The faces Ask Vibey can wear in the corner. Jack picked six from the 35 in
 * the design playground (Nov 29) and asked for the magic wand emoji as a
 * seventh (Dec 2); each is an SVG on a disc drawn by
 * launcher.css, which also gives each its own motion while a build runs and
 * a mint glow when it goes live. The pick is per device.
 *
 * Dec 4: "Vibey" is now Vibey's own face from the Vibe Life show (the gold
 * goggle robot, cropped from its portrait), the show's Wizard joins him, and
 * any photographed roster character can be summoned as `char:<id>`, drawn as
 * a round profile photo. The id stays `robot` so an old pick carries over.
 */
import { useEffect, useState } from "react";

import { CHARACTER_FACES } from "@/lib/characterFaces";
import vibeyFace from "@/assets/build-mode/vibey-face.png";
import wizardFace from "@/assets/build-mode/wizard-face.png";

export const LOOKS = [
  { id: "robot", name: "Vibey" },
  { id: "wizard", name: "The Wizard" },
  { id: "halo", name: "Halo" },
  { id: "star", name: "Star buddy" },
  { id: "wave", name: "Waveform" },
  { id: "terminal", name: "Terminal" },
  { id: "bulb", name: "Light bulb" },
  { id: "magic", name: "Magic wand" },
] as const;
/** One of LOOKS, or `char:<roster id>` for a summoned character. */
export type Look = (typeof LOOKS)[number]["id"] | `char:${string}`;

/** A summoned character's id, or null for a built-in look. */
export const charOf = (look: Look): string | null => (look.startsWith("char:") ? look.slice(5) : null);

/** The round photo a look shows, if it is a photo rather than a glyph. */
export function lookPhoto(look: Look): string | undefined {
  if (look === "robot") return vibeyFace;
  if (look === "wizard") return wizardFace;
  const id = charOf(look);
  return id ? CHARACTER_FACES[id] : undefined;
}

const isLook = (v: string | null): v is Look =>
  !!v && (LOOKS.some((l) => l.id === v) || (v.startsWith("char:") && !!CHARACTER_FACES[v.slice(5)]));

const KEY = "vibe.buildMode.look";
const EVENT = "vibe-build-look";

function read(): Look {
  try {
    const v = localStorage.getItem(KEY);
    if (isLook(v)) return v;
  } catch {
    /* private mode */
  }
  return "robot";
}

export function setLook(look: Look) {
  try {
    localStorage.setItem(KEY, look);
  } catch {
    /* a preference */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: look }));
}

/** The current look, kept in step between the launcher and the panel. */
export function useLook(): Look {
  const [look, set] = useState<Look>(read);
  useEffect(() => {
    const on = () => set(read());
    window.addEventListener(EVENT, on);
    window.addEventListener("storage", on);
    return () => {
      window.removeEventListener(EVENT, on);
      window.removeEventListener("storage", on);
    };
  }, []);
  return look;
}

const SPARK = "M8 1.5c.5 3.2 1.8 4.6 5 5-3.2.5-4.5 1.8-5 5-.5-3.2-1.8-4.5-5-5 3.2-.4 4.5-1.8 5-5z";

/** The glyph inside the disc, 24 units square. */
export function LookGlyph({ look }: { look: Look }) {
  const photo = lookPhoto(look);
  if (photo) return <img className="vbl-photo" src={photo} alt="" draggable={false} decoding="async" loading="lazy" />;
  switch (look) {
    case "halo":
      return (
        <svg className="vbl-glyph" viewBox="0 0 24 24">
          <path transform="translate(4 4)" d={SPARK} fill="#6d5cf6" />
        </svg>
      );
    case "star":
      return (
        <svg className="vbl-glyph" viewBox="0 0 24 24">
          <path
            d="M12 3.8l2.4 5 5.4.7-4 3.7 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.7 5.4-.7z"
            fill="#ffd84a"
            stroke="#ffd84a"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <g className="vbl-eyes">
            <circle className="vbl-eye" cx="10.2" cy="11.6" r="1.3" fill="#3a2a00" />
            <circle className="vbl-eye" cx="13.8" cy="11.6" r="1.3" fill="#3a2a00" />
          </g>
          <path className="vbl-smile" d="M10.4 13.6q1.6 1.4 3.2 0" fill="none" stroke="#3a2a00" strokeWidth="1" strokeLinecap="round" />
        </svg>
      );
    case "wave":
      return (
        <svg className="vbl-glyph" viewBox="0 0 24 24">
          {[
            [6, 6],
            [9.5, 10],
            [13, 8],
            [16.5, 4],
          ].map(([x, h], i) => (
            <rect
              key={x}
              className="vbl-wv"
              style={{ animationDelay: `${i * -0.18}s` }}
              x={x}
              y={12 - h / 2}
              width="2.2"
              height={h}
              rx="1.1"
              fill="#fff"
            />
          ))}
        </svg>
      );
    case "terminal":
      return (
        <svg className="vbl-glyph" viewBox="0 0 24 24">
          <path d="M6.5 8.5l3.5 3.5-3.5 3.5" stroke="#5ef2c2" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <rect className="vbl-cur" x="11.5" y="14.5" width="6" height="2" rx="1" fill="#5ef2c2" />
        </svg>
      );
    case "bulb":
      return (
        <svg className="vbl-glyph" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" strokeLinecap="round">
          <g className="vbl-rays" stroke="#ffd88a">
            <path d="M12 1.2v1.6M4.4 4.4l1.1 1.1M19.6 4.4l-1.1 1.1M2 11h1.6M20.4 11H22" />
          </g>
          <path className="vbl-glass" d="M12 4.5a5.6 5.6 0 0 0-3.3 10.1c.6.5.9 1.1.9 1.8v.6h4.8v-.6c0-.7.3-1.3.9-1.8A5.6 5.6 0 0 0 12 4.5z" />
          <path className="vbl-fil" d="M10.4 17V13l1.6-1.6 1.6 1.6V17" />
          <path className="vbl-fil" d="M10 19.5h4M10.6 21.5h2.8" />
        </svg>
      );
    case "magic":
      // The emoji itself, so it looks like the wand people know from their
      // keyboard, with two sparkles that twinkle.
      return (
        <svg className="vbl-glyph" viewBox="0 0 24 24">
          <text className="vbl-wand" x="12" y="13" textAnchor="middle" dominantBaseline="central" fontSize="16">
            🪄
          </text>
          {/* The CSS twinkle sets transform, so the placement lives on a wrapper. */}
          <g transform="translate(13.5 -1.5) scale(0.62)">
            <path className="vbl-tw" d={SPARK} fill="#ffe89a" />
          </g>
          <g transform="translate(-0.5 12.5) scale(0.45)">
            <path className="vbl-tw vbl-tw2" d={SPARK} fill="#c8bcff" />
          </g>
        </svg>
      );
    default:
      return null;
  }
}
