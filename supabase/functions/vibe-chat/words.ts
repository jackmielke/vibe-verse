/**
 * The Vibe Chat word board: the only words a message can be made of.
 *
 * Jack (Dec 22 2026): "maybe there should only be chosen words so people
 * don't say bad words to other people". So nobody types. A message is a
 * list of ids from this file, at most MAX_WORDS long, and the edge function
 * refuses anything else. The browser imports the same file to draw the board
 * and to turn ids back into text, so the two can never disagree.
 *
 * Ids are stored in the database. Never rename or remove one; add new ones.
 * Pure on purpose: no imports, runs in Deno and in the browser.
 */

export interface Word {
  id: string;
  text: string;
  /** Punctuation sticks to the word before it. */
  glue?: boolean;
}

export interface Board {
  key: string;
  label: string;
  emoji: string;
  words: Word[];
}

export const MAX_WORDS = 12;

const w = (id: string, text: string, glue = false): Word => (glue ? { id, text, glue } : { id, text });

/** Whole sentences, one tap each. First tab, because most messages are one of these. */
const QUICK: Word[] = [
  w("q.hi", "Hi!"),
  w("q.hey_friend", "Hey friend!"),
  w("q.wanna_play", "Want to play?"),
  w("q.meet_city", "Meet me in Vibe City"),
  w("q.on_way", "On my way!"),
  w("q.be_right_back", "Be right back"),
  w("q.where_you", "Where are you?"),
  w("q.come_see", "Come see what I built!"),
  w("q.good_game", "Good game!"),
  w("q.one_more", "One more round?"),
  w("q.so_cool", "That is so cool!"),
  w("q.miss_you", "Miss you!"),
  w("q.thanks", "Thank you!"),
  w("q.good_morning", "Good morning!"),
  w("q.good_night", "Good night!"),
  w("q.see_ya", "See you later!"),
  w("q.you_online", "Are you online?"),
  w("q.lets_build", "Let's build something together"),
  w("q.check_new", "Check out what's new!"),
  w("q.happy_holidays", "Happy holidays!"),
  w("q.have_fun", "Have fun!"),
  w("q.youre_awesome", "You're awesome"),
];

const HELLO: Word[] = [
  w("hi", "hi"), w("hey", "hey"), w("hello", "hello"), w("yo", "yo"), w("bye", "bye"),
  w("yes", "yes"), w("no", "no"), w("maybe", "maybe"), w("ok", "ok"), w("sure", "sure"),
  w("thanks", "thanks"), w("please", "please"), w("sorry", "sorry"), w("lol", "lol"),
  w("wow", "wow"), w("nice", "nice"), w("gg", "gg"), w("lets_go", "let's go"),
  w("i", "I"), w("you", "you"), w("we", "we"), w("me", "me"), w("us", "us"),
  w("my", "my"), w("your", "your"), w("everyone", "everyone"), w("friend", "friend"),
  w("crew", "the crew"),
];

const DO: Word[] = [
  w("want_to", "want to"), w("can", "can"), w("lets", "let's"), w("am", "am"), w("are", "are"),
  w("is", "is"), w("love", "love"), w("like", "like"), w("play", "play"), w("build", "build"),
  w("race", "race"), w("explore", "explore"), w("fly", "fly"), w("drive", "drive"),
  w("meet", "meet"), w("join", "join"), w("come", "come"), w("go", "go"), w("see", "see"),
  w("watch", "watch"), w("dance", "dance"), w("ride", "ride"), w("swim", "swim"),
  w("win", "win"), w("made", "made"), w("found", "found"), w("help", "help"),
  w("wait", "wait"), w("hang_out", "hang out"), w("check_out", "check out"),
  w("at", "at"), w("in", "in"), w("to", "to"), w("with", "with"), w("and", "and"),
  w("the", "the"), w("a", "a"), w("this", "this"), w("that", "that"), w("not", "not"),
];

const PLACES: Word[] = [
  w("p.city", "Vibe City"), w("p.island", "Vibe Island"), w("p.arcade", "the Arcade"),
  w("p.hoops", "Vibe Hoops"), w("p.kart", "Vibe Kart"), w("p.ballpark", "the Ballpark"),
  w("p.park", "Vibe Park"), w("p.circus", "the Circus"), w("p.wilds", "the Wilds"),
  w("p.pyramid", "the Pyramid"), w("p.burj", "Burj Vibe"), w("p.pier", "the Pier"),
  w("p.marina", "the Marina"), w("p.chinatown", "Chinatown"), w("p.party_bus", "the Party Bus"),
  w("p.cinema", "the Cinema"), w("p.heights", "Vibe Heights"), w("p.loft", "my loft"),
  w("p.snowline", "Snowline"), w("p.magician", "the Magician"), w("p.zombies", "Zombie Tag"),
  w("p.pool", "8-Ball"), w("p.glowtide", "Glowtide"), w("p.flag_war", "Flag War"),
  w("p.life_star", "the Life Star"), w("p.jungle", "the Glass Jungle"),
  w("p.cruise", "the World ship"), w("p.moon", "the Moon"), w("p.mars", "Mars"),
  w("p.plaza", "the plaza"), w("p.roof", "the roof"), w("p.beach", "the beach"),
];

const FEEL: Word[] = [
  w("f.happy", "happy"), w("f.excited", "excited"), w("f.cool", "cool"), w("f.awesome", "awesome"),
  w("f.amazing", "amazing"), w("f.funny", "funny"), w("f.epic", "epic"), w("f.cute", "cute"),
  w("f.fast", "fast"), w("f.huge", "huge"), w("f.beautiful", "beautiful"), w("f.ready", "ready"),
  w("f.tired", "tired"), w("f.bored", "bored"), w("f.busy", "busy"), w("f.hungry", "hungry"),
  w("f.lost", "lost"), w("f.stuck", "stuck"), w("f.best", "the best"), w("f.so", "so"),
  w("f.very", "very"), w("f.too", "too"),
];

const WHEN: Word[] = [
  w("t.now", "now"), w("t.soon", "soon"), w("t.later", "later"), w("t.today", "today"),
  w("t.tonight", "tonight"), w("t.tomorrow", "tomorrow"), w("t.weekend", "this weekend"),
  w("t.5min", "in 5 minutes"), w("t.after_school", "after school"), w("t.after_dinner", "after dinner"),
  w("t.again", "again"), w("t.first", "first"), w("t.together", "together"),
];

const THINGS: Word[] = [
  w("x.game", "a game"), w("x.race", "a race"), w("x.build", "a build"), w("x.world", "a world"),
  w("x.coins", "coins"), w("x.secret", "a secret"), w("x.high_score", "a high score"),
  w("x.flying_car", "the flying car"), w("x.jetpack", "the jetpack"), w("x.rocket", "the rocket"),
  w("x.coaster", "the coaster"), w("x.boat", "a boat"), w("x.character", "my character"),
  w("x.outfit", "my outfit"), w("x.pet", "a pet"), w("x.party", "a party"), w("x.music", "music"),
  w("x.snowball_fight", "a snowball fight"), w("x.idea", "an idea"),
];

const ASK: Word[] = [
  w("what", "what"), w("where", "where"), w("when", "when"), w("who", "who"), w("how", "how"),
  w("why", "why"), w("which", "which"),
  w("qm", "?", true), w("ex", "!", true), w("dot", ".", true), w("comma", ",", true),
];

const EMOJI: Word[] = [
  "😀", "😂", "🥳", "😎", "🤩", "😮", "🥺", "😴", "🤔", "👋", "👍", "🙌", "👏", "🤝", "❤️",
  "💜", "💙", "🔥", "✨", "⭐", "🎉", "🎮", "🏀", "⚽", "🏎️", "🚀", "🛸", "🌴", "🏝️", "🌙",
  "☀️", "❄️", "⛄", "🎄", "🍕", "🌮", "🍦", "🐶", "🐱", "🦁", "🐬", "🦄", "👾", "🤖", "💰", "🏆",
].map((e, i) => w(`e.${i}`, e));

export const BOARDS: Board[] = [
  { key: "quick", label: "Quick", emoji: "⚡", words: QUICK },
  { key: "hello", label: "Hi & you", emoji: "👋", words: HELLO },
  { key: "do", label: "Do", emoji: "🏃", words: DO },
  { key: "places", label: "Places", emoji: "📍", words: PLACES },
  { key: "feel", label: "Feel", emoji: "💫", words: FEEL },
  { key: "when", label: "When", emoji: "⏰", words: WHEN },
  { key: "things", label: "Things", emoji: "🎁", words: THINGS },
  { key: "ask", label: "Ask", emoji: "❓", words: ASK },
  { key: "emoji", label: "Emoji", emoji: "😀", words: EMOJI },
];

const BY_ID = new Map<string, Word>();
for (const b of BOARDS) for (const word of b.words) BY_ID.set(word.id, word);

export const wordById = (id: string): Word | undefined => BY_ID.get(id);

/** Keep only known ids, at most MAX_WORDS. Null when nothing is left. */
export function cleanWords(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || !BY_ID.has(id)) return null;
    out.push(id);
    if (out.length > MAX_WORDS) return null;
  }
  // A message that is only punctuation says nothing.
  if (!out.some((id) => !BY_ID.get(id)!.glue)) return null;
  return out;
}

/** Ids back into a sentence. Unknown ids (a newer client's word) are skipped. */
export function render(ids: readonly string[]): string {
  let s = "";
  for (const id of ids) {
    const word = BY_ID.get(id);
    if (!word) continue;
    // A new sentence starts with a capital, the way a person would write it.
    const text = !s || /[.!?]$/.test(s) ? word.text[0].toUpperCase() + word.text.slice(1) : word.text;
    if (!s) s = text;
    else s += word.glue ? word.text : ` ${text}`;
  }
  return s;
}

/** The lobby, and a direct conversation between two account ids. */
export const LOBBY = "lobby";
export function dmRoom(a: string, b: string): string {
  return a < b ? `dm:${a}:${b}` : `dm:${b}:${a}`;
}
export function dmOther(room: string, me: string): string | null {
  const m = /^dm:([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(room);
  if (!m) return null;
  if (m[1] === me) return m[2];
  if (m[2] === me) return m[1];
  return null;
}
