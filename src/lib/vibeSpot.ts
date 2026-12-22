/**
 * Where in a world somebody is, in words, for Ask Vibey (Jack, Dec 22 2026:
 * "I want it to be very obvious ... which game we're in and what part of the
 * game we're in").
 *
 * The route already says which world. This says which part of it: a world
 * (or a game inside it) calls `useSpot` or `provideSpot` with a short phrase
 * ("Metal Mechanics", "phase 2: the furnace"), and the Ask Vibey panel shows
 * it under its title and sends it with every ask and every build. Several
 * keys stack in the order they were first set, so a page can say the mode and
 * the game inside it can say the moment, and each clears its own on unmount.
 *
 * A provider may be a function, read only when somebody asks, so a world
 * that moves every frame (Vibe City) pays nothing until the panel opens.
 */
import { useEffect } from "react";

type Source = string | (() => string | null | undefined);

const spots = new Map<string, Source>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

/** Say where you are under `key`. Returns the undo. */
export function provideSpot(key: string, src: Source | null | undefined): () => void {
  if (src == null || src === "") {
    if (spots.delete(key)) notify();
    return () => {};
  }
  spots.set(key, src);
  notify();
  return () => {
    if (spots.get(key) === src) {
      spots.delete(key);
      notify();
    }
  };
}

/** The same, as a hook: the phrase follows `text` and goes away on unmount. */
export function useSpot(key: string, text: string | null | undefined): void {
  useEffect(() => provideSpot(key, text), [key, text]);
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 160);

/** Every phrase, joined: "Metal Mechanics · phase 2: the furnace". Empty if none. */
export function readSpot(): string {
  const parts: string[] = [];
  for (const src of spots.values()) {
    let s: string | null | undefined;
    try {
      s = typeof src === "function" ? src() : src;
    } catch {
      s = null;
    }
    if (s && clean(s)) parts.push(clean(s));
  }
  return parts.join(" · ").slice(0, 300);
}

/** Tell me when a phrase is set or cleared (not when a function's answer changes). */
export function onSpot(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
