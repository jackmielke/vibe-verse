/**
 * realtimeBudget — how often a player may broadcast their position.
 *
 * Supabase Realtime counts an *event* every time a message is sent by a
 * client AND every time one is delivered to a client. A broadcast on a
 * channel of N people therefore costs N events (1 out, N - 1 in), and N
 * people all sending at r Hz cost N * N * r events a second.
 *
 * The project is on Pro, whose ceiling is 500 events a second for the whole
 * project: every world, every channel, presence, chat, Postgres changes.
 * Crossing it does not drop the extra messages; Realtime disconnects the
 * clients (`tenant_events`) and they reconnect once the rate falls, so one
 * crowded street can cut every player in every world off at once. At the
 * old fixed 8 Hz, eight people walking together in Vibe City was already
 * 8 * 8 * 8 = 512 a second.
 *
 * Nobody here can see the whole room's traffic, but everybody can count the
 * room, so each client slows itself down by the same rule and the sum stays
 * under the budget. Pure, so it is tested without a socket
 * (`src/test/realtimeBudget.test.ts`).
 */

/** Pro plan's project-wide ceiling, events per second. */
export const PROJECT_EVENTS_PER_SEC = 500;

/**
 * The share one world plans to spend on positions. Leaves room for chat,
 * presence, emotes, game messages and the other worlds, and for the fact
 * that every client's count of the room is a little stale.
 */
export const WORLD_POSITION_BUDGET = 260;

/**
 * Hz each sender may use so that `movers` people sending to a room of
 * `room` people costs at most `budget` events a second.
 *
 * `movers` is how many are actually sending at the full rate (the rest only
 * send a slow heartbeat), counting yourself; it defaults to everybody.
 */
export function fanoutHz(
  room: number,
  opts: { movers?: number; budget?: number; min?: number; max?: number } = {},
): number {
  const n = Math.max(1, Math.floor(room));
  const m = Math.max(1, Math.min(n, Math.floor(opts.movers ?? n)));
  const budget = opts.budget ?? WORLD_POSITION_BUDGET;
  const max = opts.max ?? 8;
  const min = opts.min ?? 0.75;
  return Math.max(min, Math.min(max, budget / (n * m)));
}

/** Events a second a room costs, as Supabase counts them. */
export function roomEventsPerSec(room: number, hzPerSender: number[]): number {
  let sends = 0;
  for (const hz of hzPerSender) sends += hz;
  return sends * Math.max(1, room); // 1 sent + (room - 1) delivered, per message
}

/**
 * Seconds between heartbeats for somebody standing still. Presence already
 * says they are here, so the heartbeat only has to keep a ghost from looking
 * frozen to a newcomer: frequent in a small room, rare in a crowd.
 */
export function heartbeatSec(room: number): number {
  const n = Math.max(1, room);
  return Math.min(10, Math.max(1.5, (n * n) / 40));
}
