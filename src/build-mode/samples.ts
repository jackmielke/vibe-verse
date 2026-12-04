/**
 * Hand-built designs for `?wizard=local`, where the Wizard cannot be reached.
 * They are what lets the preview and the placing be driven and photographed
 * in the sandbox, and they are written in exactly the format the model uses.
 */
import type { Part, Thing } from "../../supabase/functions/vibe-wizard/spec.ts";

const cottage = (): Thing => {
  const parts: Part[] = [
    { s: "box", p: [0, 0.15, 0], size: [6.6, 0.3, 5.6], c: "#a89a86" },
    { s: "box", p: [0, 1.65, 0], size: [6, 2.7, 5], c: "#f3e3c3" },
    { s: "pyramid", p: [0, 4.1, 0], size: [7.2, 2.3, 6.2], c: "#b5452f" },
    { s: "box", p: [1.8, 4.7, -1], size: [0.7, 1.9, 0.7], c: "#8a5a44" },
    { s: "box", p: [1.8, 5.7, -1], size: [0.9, 0.2, 0.9], c: "#6e4535" },
    { s: "box", p: [0, 1.3, 2.53], size: [1.1, 2, 0.1], c: "#6b3e22" },
    { s: "sphere", p: [0.35, 1.3, 2.62], size: [0.13, 0.13, 0.13], c: "#ffd76a", m: 0.8 },
    { s: "box", p: [0, 2.45, 2.6], size: [1.5, 0.15, 0.4], c: "#5a3a22" },
  ];
  for (const x of [-1.8, 1.8]) {
    parts.push(
      { s: "box", p: [x, 1.9, 2.52], size: [1.1, 1, 0.08], c: "#9fd8ff", e: 0.5 },
      { s: "box", p: [x, 1.9, 2.58], size: [1.2, 0.08, 0.05], c: "#ffffff" },
      { s: "box", p: [x, 1.9, 2.58], size: [0.08, 1.1, 0.05], c: "#ffffff" },
      { s: "box", p: [x, 1.28, 2.7], size: [1.2, 0.25, 0.32], c: "#7a4a2a" },
      { s: "sphere", p: [x - 0.35, 1.48, 2.7], size: [0.28, 0.24, 0.28], c: "#ff6f91" },
      { s: "sphere", p: [x, 1.48, 2.7], size: [0.28, 0.24, 0.28], c: "#ffd166" },
      { s: "sphere", p: [x + 0.35, 1.48, 2.7], size: [0.28, 0.24, 0.28], c: "#c77dff" },
    );
  }
  for (const z of [-1.2, 1.2]) parts.push({ s: "box", p: [3.02, 1.9, z], size: [0.08, 1, 1], c: "#9fd8ff", e: 0.5 });
  parts.push(
    { s: "box", p: [0, 0.04, 4], size: [1.2, 0.08, 2.6], c: "#d8c49a" },
    { s: "cylinder", p: [2.3, 0.8, 3.6], size: [0.12, 1.6, 0.12], c: "#2c2c34" },
    { s: "sphere", p: [2.3, 1.75, 3.6], size: [0.38, 0.38, 0.38], c: "#ffe9a8", e: 2.2 },
    { s: "text", t: "Vibe Cottage", p: [0, 3.15, 2.62], size: [2.4, 0.5, 0.1], c: "#6b3e22" },
    { s: "cone", p: [-3.6, 1.1, 1.6], size: [1.2, 2.2, 1.2], c: "#3f8f4a" },
    { s: "cylinder", p: [-3.6, 0.2, 1.6], size: [0.25, 0.4, 0.25], c: "#6b3e22" },
  );
  return { id: "vibe-cottage", name: "Vibe Cottage", at: [0, 0, 0], yaw: 0, scale: 1, parts };
};

const lighthouse = (): Thing => {
  const parts: Part[] = [
    { s: "cylinder", p: [0, 0.5, 0], size: [5.2, 1, 5.2], c: "#8d8f94" },
    { s: "dodeca", p: [2.2, 0.6, 1.6], size: [1.4, 1, 1.2], c: "#7c7f86" },
    { s: "dodeca", p: [-2.4, 0.5, -1.2], size: [1.2, 0.9, 1.2], c: "#7c7f86" },
  ];
  for (let i = 0; i < 6; i++) {
    const w = 3.2 - i * 0.2;
    parts.push({ s: "cylinder", p: [0, 1.75 + i * 1.5, 0], size: [w, 1.5, w], c: i % 2 ? "#f4f4f4" : "#d23b3b" });
  }
  parts.push(
    { s: "box", p: [0, 1.9, 1.56], size: [0.9, 1.6, 0.12], c: "#4a3b2a" },
    { s: "box", p: [0, 4.8, 1.42], size: [0.5, 0.7, 0.1], c: "#9fd8ff", e: 0.6 },
    { s: "box", p: [0, 7.8, 1.27], size: [0.5, 0.7, 0.1], c: "#9fd8ff", e: 0.6 },
    { s: "cylinder", p: [0, 10.15, 0], size: [3.4, 0.3, 3.4], c: "#2f3138" },
    { s: "ring", p: [0, 10.75, 0], size: [3.4, 0.08, 3.4], c: "#2f3138", m: 0.6 },
    { s: "cylinder", p: [0, 11.1, 0], size: [2, 1.6, 2], c: "#fff6c8", e: 2, o: 0.85 },
    { s: "cone", p: [0, 12.6, 0], size: [2.5, 1.4, 2.5], c: "#d23b3b" },
    { s: "sphere", p: [0, 13.4, 0], size: [0.4, 0.4, 0.4], c: "#2f3138", m: 0.6 },
    { s: "box", p: [0, 11.1, 0], size: [9, 0.35, 0.35], c: "#fff2b0", e: 3, o: 0.3, a: { k: "spin", sp: 0.2, ax: "y" } },
    { s: "text", t: "Vibe Light", p: [0, 2.95, 1.62], size: [1.6, 0.36, 0.1], c: "#d23b3b" },
  );
  return { id: "vibe-light", name: "Vibe Lighthouse", at: [0, 0, 0], yaw: 0, scale: 1, parts, light: { c: "#fff2b0", i: 4, d: 30 } };
};

const windmill = (): Thing => {
  const sail = { k: "spin" as const, sp: 0.18, ax: "z" as const };
  const parts: Part[] = [
    { s: "cylinder", p: [0, 1.5, 0], size: [4, 3, 4], c: "#f2ead8" },
    { s: "cylinder", p: [0, 4.2, 0], size: [3.4, 2.4, 3.4], c: "#efe4cc" },
    { s: "cone", p: [0, 6.5, 0], size: [3.9, 2.4, 3.9], c: "#7a4630" },
    { s: "ring", p: [0, 3.05, 0], size: [4.4, 0.1, 4.4], c: "#5a3a22" },
    { s: "box", p: [0, 1.1, 2.0], size: [1, 2, 0.12], c: "#5a3a22" },
    { s: "box", p: [0, 4.2, 1.72], size: [0.6, 0.8, 0.1], c: "#9fd8ff", e: 0.5 },
    { s: "sphere", p: [0, 5.4, 1.95], size: [0.6, 0.6, 0.6], c: "#5a3a22" },
    { s: "box", p: [0, 7.3, 2.05], size: [0.75, 3.6, 0.08], c: "#fdfaf0", a: sail },
    { s: "box", p: [0, 3.5, 2.05], size: [0.75, 3.6, 0.08], c: "#fdfaf0", a: sail },
    { s: "box", p: [1.9, 5.4, 2.05], size: [3.6, 0.75, 0.08], c: "#fdfaf0", a: sail },
    { s: "box", p: [-1.9, 5.4, 2.05], size: [3.6, 0.75, 0.08], c: "#fdfaf0", a: sail },
    { s: "text", t: "Vibe Mill", p: [0, 2.45, 2.03], size: [1.5, 0.35, 0.1], c: "#7a4630" },
  ];
  for (const [x, c] of [[-2.8, "#ffd166"], [-3.4, "#ff6f91"], [2.9, "#c77dff"], [3.3, "#ffd166"]] as const) {
    parts.push({ s: "cylinder", p: [x, 0.35, 1.4], size: [0.06, 0.7, 0.06], c: "#3f8f4a" }, { s: "sphere", p: [x, 0.75, 1.4], size: [0.3, 0.3, 0.3], c });
  }
  return { id: "vibe-mill", name: "Vibe Windmill", at: [0, 0, 0], yaw: 0, scale: 1, parts };
};

const SAMPLES: Array<{ words: RegExp; make: () => Thing; accent: string }> = [
  { words: /light ?house|tower|beacon/i, make: lighthouse, accent: "#d23b3b" },
  { words: /wind ?mill|mill|farm/i, make: windmill, accent: "#7a4630" },
  { words: /./, make: cottage, accent: "#b5452f" },
];

const COLOURS: Record<string, string> = {
  red: "#d23b3b", blue: "#3b6fd2", green: "#3f9f5a", yellow: "#f2c53d", purple: "#8a4fd2", pink: "#ff6fa8",
  orange: "#f08a2c", black: "#24242a", white: "#f4f4f4", gold: "#e0b03a", teal: "#2fb3a8",
};

export function sampleFor(text: string, base?: Thing): Thing {
  if (base) {
    const word = Object.keys(COLOURS).find((w) => new RegExp(`\\b${w}\\b`, "i").test(text));
    const accent = SAMPLES.find((s) => s.make().id === base.id)?.accent;
    let next: Thing = { ...base };
    if (word && accent) next = { ...next, parts: next.parts.map((p) => (p.c === accent ? { ...p, c: COLOURS[word] } : p)) };
    if (/bigger|larger|huge|taller/i.test(text)) next = { ...next, scale: Math.min(20, (next.scale ?? 1) * 1.4) };
    if (/smaller|tiny|little/i.test(text)) next = { ...next, scale: Math.max(0.05, (next.scale ?? 1) / 1.4) };
    return next;
  }
  return SAMPLES.find((s) => s.words.test(text))!.make();
}
