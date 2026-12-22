// Ask Vibey's clarifying questions (Jack, Dec 22 2026: "clarifying
// questions with a recommended answer, multiple choice, like how Claude
// does"). When a request could mean two quite different builds, the router
// answers `clarify` with two to four options and the one Vibey would pick;
// the panel shows them as buttons and a tap is the next message. Pure, so
// src/test/buildFollowUps.test.ts can hold it.

export interface ClarifyOption {
  label: string;
  detail: string;
}

export interface Clarify {
  options: ClarifyOption[];
  recommended: number;
}

const clip = (s: unknown, n: number) => {
  const t = String(s ?? "").replace(/\s+/g, " ").replace(/\s*[\u2014\u2013]\s*/g, ", ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** The model's options, cleaned; null unless there are at least two. */
export function cleanClarify(options: unknown, recommended: unknown): Clarify | null {
  const list = (Array.isArray(options) ? options : [])
    .map((o) => (typeof o === "string" ? { label: o } : o))
    .filter((o): o is Record<string, unknown> => !!o && typeof o === "object" && !!String((o as { label?: unknown }).label ?? "").trim())
    .slice(0, 4)
    .map((o) => ({ label: clip(o.label, 60), detail: clip(o.detail ?? "", 200) }));
  if (list.length < 2) return null;
  const r = Number(recommended);
  return { options: list, recommended: Number.isInteger(r) && r >= 0 && r < list.length ? r : 0 };
}

export const CLARIFY_RULES = `- "clarify": ONLY when the request could mean two or more quite different builds and guessing wrong would waste a build (which of several places, which of two features, a choice of style that changes everything). Not for small details: for those pick the sensible choice and route code. Never clarify twice in a row; after they answer, route code. Put the question in "say" (one short sentence), and add "options": two to four {"label": "under 40 characters", "detail": "one short sentence"} and "recommended": the index of the one you would pick.`;
