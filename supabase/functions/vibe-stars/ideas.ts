/**
 * The Unknown's idea board: the only words an idea star can be made of.
 *
 * Like Vibe Chat, nobody types, so nothing rude can be written into a sky
 * that other people look at. An idea is four ids, one from each list, and it
 * reads "What if robots could paint the sky?". The edge function refuses
 * anything else, and the browser imports this same file to draw the board
 * and to read a star back, so the two can never disagree.
 *
 * Ids are stored. Never rename or remove one; add new ones.
 * Pure on purpose: no imports, runs in Deno and in the browser.
 */

export interface IdeaWord {
  id: string;
  text: string;
}

const w = (id: string, text: string): IdeaWord => ({ id, text });

export const STARTERS: IdeaWord[] = [
  w("what_if", "What if"),
  w("i_wish", "I wish"),
  w("someday", "Someday"),
  w("imagine", "Imagine if"),
  w("one_day", "One day"),
  w("why_cant", "Why can't"),
];

export const WHO: IdeaWord[] = [
  w("everyone", "everyone"), w("kids", "kids"), w("robots", "robots"), w("cities", "cities"),
  w("trees", "trees"), w("oceans", "oceans"), w("computers", "computers"), w("cats", "cats"),
  w("dogs", "dogs"), w("grandparents", "grandparents"), w("strangers", "strangers"), w("schools", "schools"),
  w("songs", "songs"), w("the_moon", "the Moon"), w("cars", "cars"), w("books", "books"),
  w("whales", "whales"), w("artists", "artists"), w("scientists", "scientists"), w("friends", "friends"),
  w("machines", "machines"), w("our_ideas", "our ideas"), w("games", "games"), w("houses", "houses"),
  w("i", "I"), w("we", "we"), w("you", "you"), w("vibey", "Vibey"),
];

export const DOES: IdeaWord[] = [
  w("talk_to", "talk to"), w("paint", "paint"), w("fly_over", "fly over"), w("dance_with", "dance with"),
  w("grow", "grow"), w("heal", "heal"), w("build", "build"), w("remember", "remember"),
  w("teach", "teach"), w("sing_to", "sing to"), w("explore", "explore"), w("clean_up", "clean up"),
  w("light_up", "light up"), w("listen_to", "listen to"), w("protect", "protect"), w("invent", "invent"),
  w("share", "share"), w("understand", "understand"), w("fix", "fix"), w("dream_about", "dream about"),
  w("visit", "visit"), w("make_friends_with", "make friends with"), w("map", "map"), w("translate", "translate"),
];

export const WHAT: IdeaWord[] = [
  w("the_sky", "the sky"), w("the_ocean", "the ocean"), w("every_forest", "every forest"), w("each_other", "each other"),
  w("old_stories", "old stories"), w("new_planets", "new planets"), w("the_deep_sea", "the deep sea"), w("our_cities", "our cities"),
  w("the_stars", "the stars"), w("broken_things", "broken things"), w("every_language", "every language"), w("the_weather", "the weather"),
  w("tiny_bugs", "tiny bugs"), w("music", "music"), w("the_future", "the future"), w("faraway_friends", "faraway friends"),
  w("hard_problems", "hard problems"), w("the_past", "the past"), w("a_better_game", "a better game"), w("mars", "Mars"),
  w("sad_days", "sad days"), w("homework", "homework"), w("coral_reefs", "coral reefs"), w("everything", "everything"),
  w("the_whole_world", "the whole world"), w("dreams", "dreams"), w("animals", "animals"), w("clean_air", "clean air"),
];

export const LISTS = [STARTERS, WHO, DOES, WHAT] as const;

/** An idea: one id from each list, in order. */
export type Idea = [string, string, string, string];

export function validIdea(v: unknown): v is Idea {
  return Array.isArray(v) && v.length === 4 && v.every((id, i) => typeof id === "string" && LISTS[i].some((x) => x.id === id));
}

/** "What if robots could paint the sky?" */
export function ideaText(idea: Idea): string {
  const [a, b, c, d] = idea.map((id, i) => LISTS[i].find((x) => x.id === id)?.text ?? "...");
  const q = idea[0] === "what_if" || idea[0] === "why_cant";
  if (idea[0] === "why_cant") return `Why can't ${b} ${c} ${d}?`;
  return `${a} ${b} could ${c} ${d}${q ? "?" : "."}`;
}

/** Starter ideas, so the sky is never empty on a first visit. */
export const SEED_IDEAS: Idea[] = [
  ["what_if", "robots", "paint", "the_sky"],
  ["i_wish", "everyone", "understand", "every_language"],
  ["someday", "we", "visit", "new_planets"],
  ["imagine", "whales", "teach", "music"],
  ["what_if", "trees", "remember", "old_stories"],
  ["one_day", "kids", "invent", "the_future"],
  ["why_cant", "computers", "dream_about", "the_stars"],
  ["i_wish", "machines", "heal", "coral_reefs"],
  ["what_if", "games", "fix", "hard_problems"],
  ["imagine", "cities", "grow", "every_forest"],
  ["someday", "friends", "map", "the_deep_sea"],
  ["what_if", "our_ideas", "light_up", "the_whole_world"],
];
