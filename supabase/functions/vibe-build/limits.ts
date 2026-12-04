// What a single Ask Vibey build may be. Pure, so the browser tests can hold it.

/**
 * Asks that are bigger than any one build should be. The biggest thing a
 * prompt should make is about the size of the Vibe Circus; "remake the Vibe
 * Verse but cooler" would be a rewrite of a hundred thousand lines.
 */
export const TOO_BIG: RegExp[] = [
  /\b(whole|entire)\s+(vibe ?verse|site|website|app|codebase|project|universe)\b/i,
  /\b(re-?make|re-?build|re-?create|re-?write|re-?do|overhaul|start over|from scratch)\b[^.?!]{0,30}\b(everything|vibe ?verse)\b/i,
  /\b(make|build|create|clone|copy)\b[^.?!]{0,20}\bvibe ?verse\b[^.?!]{0,20}\b(but|again|better|cooler|from scratch|2|two)\b/i,
  /\b(every|all( of)?( the)?) (worlds|games|pages|routes)\b/i,
  /\bdelete\b[^.?!]{0,30}\b(everything|all the|the whole)\b/i,
  /\b(clone|copy|recreate|remake)\b[^.?!]{0,30}\b(minecraft|fortnite|gta|grand theft auto|roblox|mario|zelda|pokemon)\b/i,
];
export const TOO_BIG_SAY =
  "That is bigger than one build can be. The biggest build is about the size of the Vibe Circus: one new place with a few things to do in it. Pick one piece of the idea and I will build that.";

export function tooBig(prompt: string): boolean {
  return TOO_BIG.some((r) => r.test(prompt));
}
