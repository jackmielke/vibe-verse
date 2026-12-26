/**
 * Local storage persistence for gratitude lanterns.
 */

import type { LanternData } from "./lanterns";

const STORAGE_KEY = "empyrean.lanterns";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function saveLanterns(lanterns: LanternData[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lanterns));
  } catch (e) {
    console.warn("Failed to save lanterns to localStorage:", e);
  }
}

export function loadLanterns(): LanternData[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    
    const lanterns = JSON.parse(stored) as LanternData[];
    const now = Date.now();
    
    // Filter out old lanterns
    return lanterns.filter(l => (now - l.timestamp) < MAX_AGE_MS);
  } catch (e) {
    console.warn("Failed to load lanterns from localStorage:", e);
    return [];
  }
}
