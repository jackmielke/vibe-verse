/**
 * Prizes: win a game in the Vibe Arcade and it pays Vibey Coins, on top of
 * the tickets every run pays.
 *
 * Only a win pays. Haymaker Boxing is a pro career: each opponent on the
 * card pays a bigger purse, a knockout pays a bonus, and the record (wins,
 * losses, knockouts, the belt) is kept on this device. Everything here is
 * pure apart from the two small localStorage helpers at the bottom, so
 * `src/test/arcadePrizes.test.ts` can hold the numbers.
 *
 * Coins go into the one wallet through the city jar, so the server's
 * `city_earn` ceiling applies as well as the daily cap here.
 */

/** Coins a device can win from arcade prizes in one UTC day. */
export const PRIZE_DAILY_CAP = 200;

/** Purses on the Haymaker card, in the order of `ROSTER` in src/boxing/fight.ts. */
export const BOXING_PURSES = [15, 25, 40, 75];
export const KO_BONUS = 10;

/** What a plain win pays in the other arcade games. */
export const WIN_PRIZES: Record<string, number> = {
  hoops: 20,
  pool: 15,
  vibecup: 20,
  solitaire: 10,
  "2048": 25,
};

export const PRO_RANKS = ["Rookie", "Prospect", "Contender", "Main Eventer", "Champion"];

export interface Career {
  w: number;
  l: number;
  ko: number;
  /** Highest opponent beaten, as a count: 0 none, 4 the champ. */
  best: number;
  belt: boolean;
}

export const NEW_CAREER: Career = { w: 0, l: 0, ko: 0, best: 0, belt: false };

export function proRank(c: Career): string {
  return PRO_RANKS[Math.max(0, Math.min(PRO_RANKS.length - 1, c.best))];
}

export function boxingPurse(tier: number, ko: boolean): number {
  const t = Math.max(0, Math.min(BOXING_PURSES.length - 1, Math.floor(tier)));
  return BOXING_PURSES[t] + (ko ? KO_BONUS : 0);
}

/** The prize a finished run earns before the daily cap: 0 for a loss or a game with no prize. */
export function prizeFor(game: string, won: boolean, detail?: { tier?: number; ko?: boolean }): number {
  if (!won) return 0;
  if (game === "boxing") return boxingPurse(detail?.tier ?? 0, !!detail?.ko);
  return WIN_PRIZES[game] ?? 0;
}

/** A fight's result folded into a career. */
export function recordFight(c: Career, won: boolean, tier: number, ko: boolean): Career {
  const next = { ...c };
  if (won) {
    next.w++;
    if (ko) next.ko++;
    next.best = Math.max(next.best, Math.floor(tier) + 1);
    if (tier >= BOXING_PURSES.length - 1) next.belt = true;
  } else next.l++;
  return next;
}

export function capPrize(n: number, paidToday: number): number {
  return Math.max(0, Math.min(n, PRIZE_DAILY_CAP - paidToday));
}

// ---- This device ----------------------------------------------------------

const CAREER_KEY = "vibe.arcade.career";
const PAID_KEY = "vibe.arcade.prizes";

export function loadCareer(): Career {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    return raw ? { ...NEW_CAREER, ...JSON.parse(raw) } : { ...NEW_CAREER };
  } catch {
    return { ...NEW_CAREER };
  }
}

export function saveCareer(c: Career) {
  try {
    localStorage.setItem(CAREER_KEY, JSON.stringify(c));
  } catch {
    /* quota */
  }
}

/** Take up to `n` from today's prize allowance and return what was granted. */
export function takePrize(n: number): number {
  const day = new Date().toISOString().slice(0, 10);
  let paid = 0;
  try {
    const raw = JSON.parse(localStorage.getItem(PAID_KEY) || "{}");
    if (raw.day === day) paid = Number(raw.paid) || 0;
  } catch {
    /* fresh */
  }
  const got = capPrize(n, paid);
  try {
    localStorage.setItem(PAID_KEY, JSON.stringify({ day, paid: paid + got }));
  } catch {
    /* quota */
  }
  return got;
}
