/**
 * Fortune cookies and dim sum: the words, and the rules for coins. Pure.
 *
 * Every fortune is original and written for Vibe City. A cookie from the
 * factory or with the dim sum bill pays a few Vibey Coins, up to a daily cap
 * per device, the way the circus does.
 */

export const FORTUNES: string[] = [
  "A jetpack is only as good as the landing you planned.",
  "Somebody in this city is about to make your day. Maybe it is you.",
  "The best view is from the roof you have not climbed yet.",
  "Your next idea will arrive while you are eating a bun.",
  "Wander down the alley. The good stuff is never on the main street.",
  "Patience is a dumpling: it takes a little steam.",
  "You will soon ride something with more legs than a car.",
  "A friend from far away is closer than you think. Send the invite.",
  "The dragon dances for whoever claps loudest.",
  "Today, take the long way past the water.",
  "Good fortune follows those who share their last egg tart.",
  "A small kindness at the plaza will echo across the bay.",
  "You are braver than the pigeons think you are.",
  "Something you build will make a stranger smile.",
  "Look up. The sky in this city is never the same twice.",
  "Your lucky colour today is lantern red.",
  "Fortune favours the player who reads the whole sign.",
  "A quiet bench is waiting for you. Sit a while.",
  "The tea is ready when the leaves stop dancing. So are you.",
  "Every great journey starts at a gate.",
  "Soon you will win at something you did not know was a game.",
  "The ocean remembers every boat. Be a good boat.",
  "Laughter is the best jetpack fuel.",
  "You will find a coin where you least expect it. Check the rooftops.",
  "Ask the wizard nicely and something wonderful may appear.",
  "A great meal is better shared. Pull up a chair.",
  "The person behind you in line has a great story. Ask.",
  "Your dance moves are about to be noticed.",
  "Slow down at the next corner. Something beautiful is there.",
  "Kindness costs nothing and buys everything.",
  "You will soon hear a drum and feel like joining in.",
  "The moon is closer than it looks from this city. Go see.",
  "Plant something today. Even an idea.",
  "A bold move at the right moment will pay off. Probably tonight.",
  "Your future holds noodles. Many noodles.",
  "The early bird gets the worm. The late bird gets the night market.",
  "Fold your worries like a fortune cookie, then crack them open and laugh.",
  "Somebody is proud of you. Today it is the dragon.",
  "When in doubt, take the scenic route over the bridge.",
  "A lantern lit for a friend lights your street too.",
];

export function luckyNumbers(seed: number): number[] {
  let s = (seed >>> 0) || 7;
  const out: number[] = [];
  while (out.length < 6) {
    s = (s * 1103515245 + 12345) >>> 0;
    const n = 1 + (s >>> 8) % 49;
    if (!out.includes(n)) out.push(n);
  }
  return out.sort((a, b) => a - b);
}

/** A fortune for this crack of the cookie: never the same one twice running. */
export function pickFortune(seed: number, last = -1): { index: number; text: string; numbers: number[] } {
  let i = Math.abs(Math.floor(seed)) % FORTUNES.length;
  if (i === last) i = (i + 1) % FORTUNES.length;
  return { index: i, text: FORTUNES[i], numbers: luckyNumbers(seed) };
}

/** Coins for one cookie, and how many a device may earn a day. */
export const COOKIE_COINS = 3;
export const COOKIE_DAILY_CAP = 15;

/** What a cookie pays given what this device has already earned today. */
export function cookiePay(earnedToday: number): number {
  return Math.max(0, Math.min(COOKIE_COINS, COOKIE_DAILY_CAP - earnedToday));
}

export interface Dish {
  id: string;
  name: string;
  zh: string;
  emoji: string;
  /** What Auntie Mei says when she brings it. */
  line: string;
}

export const DIM_SUM: Dish[] = [
  { id: "hargow", name: "Har gow", zh: "蝦餃", emoji: "🥟", line: "Har gow, shrimp dumplings. Count the pleats. Seven at least, or my mother would send it back." },
  { id: "siumai", name: "Siu mai", zh: "燒賣", emoji: "🥟", line: "Siu mai, pork and shrimp, open on top so you can see they are honest." },
  { id: "bao", name: "Char siu bao", zh: "叉燒包", emoji: "🍙", line: "Char siu bao, fluffy buns with barbecue pork. They split on top when they are smiling." },
  { id: "cheungfun", name: "Cheung fun", zh: "腸粉", emoji: "🍜", line: "Cheung fun, rice noodle rolls with sweet soy. Silky. Do not rush them." },
  { id: "turnip", name: "Turnip cake", zh: "蘿蔔糕", emoji: "🍘", line: "Turnip cake, crispy on the outside, soft inside. My uncle's favourite." },
  { id: "eggtart", name: "Egg tart", zh: "蛋撻", emoji: "🥧", line: "Egg tarts, still warm from the bakery next door. Careful, the custard wobbles." },
  { id: "tea", name: "Pot of jasmine tea", zh: "茉莉花茶", emoji: "🍵", line: "Jasmine tea. When you want more, leave the lid open, that is how we know." },
];

/** After this many dishes the bill comes, and with it a fortune cookie. */
export const DISHES_PER_BILL = 3;
