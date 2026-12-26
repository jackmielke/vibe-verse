/**
 * Vibe City's side quests: Granny Mabel's lost pets, fishing at the marina,
 * Vinnie's street races and the Sky Sprint up the Empire State.
 *
 * Each quest is its own module with its own scenery and state machine; this
 * file only runs them, picks the nearest E prompt, routes dialog answers back
 * to whoever asked, and hands the page one `QuestStep` a frame. City.tsx
 * calls `buildQuests` once, `update` after its physics step, `act` on E, and
 * mounts `QuestHud`.
 */
import * as THREE from "three";
import type { Dialog, Prompt, QuestCtx, QuestHost, QuestStep } from "./common";
import { buildGrannyQuest } from "./granny";
import { buildFishing, type FishingUi } from "./fishing";
import { buildRacing, type RaceUi } from "./racing";
import { buildSprint, type SprintUi } from "./parkour";
import { buildRivetQuest } from "./rivet";
import { buildRockBreak } from "./rockBreak";
import { buildRockMinds } from "./rockMinds";
import { buildHeist } from "./heist";
import { buildJobs } from "./jobs";
import type { GunKind } from "@/city/mayhem";
import { QUEST_HATS, earnedQuestHats, wornQuestHat } from "./hats";

export type { QuestCtx, QuestHost, QuestStep } from "./common";
export { QUEST_HATS, questHat, wornQuestHat, setWornQuestHat } from "./hats";

export interface QuestUi {
  prompt: { emoji: string; label: string } | null;
  dialog: Dialog | null;
  tracker: { emoji: string; text: string; sub?: string; arrow?: number } | null;
  fishing: FishingUi | null;
  race: RaceUi | null;
  sprint: SprintUi | null;
  /** A hold-to-act button is needed (the reel) on a phone. */
  hold: boolean;
}

export interface QuestLogEntry {
  title: string;
  status: string;
  /** Where "take me there" goes. */
  at: [number, number, number];
  extra?: string[];
}

export interface Quests {
  group: THREE.Group;
  update(ctx: QuestCtx): QuestStep | null;
  /** E pressed. True if a quest took it. */
  act(): boolean;
  /** A dialog option tapped. */
  choose(id: string): void;
  /** What a round can hit that belongs to a quest (The Rock's guards). */
  targets(): Array<{ x: number; y?: number; z: number; hit(kind: GunKind): void }>;
  /** Take the sticky shoes off (ends a Sky Sprint). */
  quitSprint(): void;
  /** The on-screen hold button (the reel on a phone). */
  setHold(on: boolean): void;
  holding(): boolean;
  /** Riding a quest's boat (the Rock Break getaway): not swimming. */
  aboard(): boolean;
  ui(): QuestUi;
  log(): { quests: QuestLogEntry[]; hats: Array<{ id: string; name: string; emoji: string; earned: boolean }>; worn: string | null };
  dev(): Record<string, unknown>;
  dispose(): void;
}

export function buildQuests(host: QuestHost, opts: { pitch: number; lowDetail?: boolean }): Quests {
  const group = new THREE.Group();
  group.name = "quests";

  // East edge of the plaza, just north of the rink, out of the arrival view.
  const GRANNY = new THREE.Vector3(12.6, 0, 4.2);
  const granny = buildGrannyQuest(host, { at: GRANNY, face: Math.atan2(-GRANNY.x, -GRANNY.z) });
  const fishing = buildFishing(host, {
    // The Grand Pier's south edge at Vibe Marina, casting south into the basin.
    spot: new THREE.Vector3(200, 1.5, -335.6),
    salAt: new THREE.Vector3(203.4, 1.5, -335.5),
    face: 0,
  });
  const racing = buildRacing(host);
  // The Empire State stands on cell (3, 2) of the 9x9 district.
  const sprint = buildSprint(host, { cx: (3 - 4) * opts.pitch, cz: (2 - 4) * opts.pitch });
  // Rivet and the saucer at Atomic Acres, cell (3, 4), west of the plaza.
  const rivet = buildRivetQuest(host, { lowDetail: opts.lowDetail });
  // Lucky Lou and the guards on The Rock, out in the bay.
  const rock = buildRockBreak(host);
  // Everybody on The Rock thinks out loud (thought bubbles) and the yard can be stirred into a riot.
  const minds = buildRockMinds(host, rock);
  // The Great Un-Filing: the vault heist at the Building Department, cell (5,3).
  const heist = buildHeist(host, { lowDetail: opts.lowDetail });
  // Odd Jobs: Gigi's kiosk in the plaza's north-east corner (dog walks, pizza, cabs).
  const jobs = buildJobs(host);
  group.add(granny.group, fishing.group, racing.group, sprint.group, rivet.group, rock.group, minds.group, heist.group, jobs.group);

  type Owner = { dialog(): Dialog | null; choose(id: string): void; closeDialog(): void };
  const owners: Owner[] = [granny, fishing, racing, sprint, rivet, rock, heist, jobs];

  let prompt: Prompt | null = null;
  let tracker: QuestUi["tracker"] = null;
  let holdButton = false;
  let lastCtx: QuestCtx | null = null;

  return {
    group,
    update(ctx) {
      const c = { ...ctx, input: { ...ctx.input, hold: ctx.input.hold || holdButton } };
      lastCtx = c;
      granny.update(c);
      const step = fishing.update(c);
      racing.update(c);
      const climb = sprint.update(c);
      const beam = rivet.update(c);
      const jail = rock.update(c);
      minds.update(c);
      const job = heist.update(c);
      const gig = jobs.update(c);
      // The nearest prompt wins; an active quest's own prompt (strike!) is at distance 0.
      const ps = [granny.prompt(c), fishing.prompt(c), racing.prompt(c), sprint.prompt(c), rivet.prompt(c), rock.prompt(c), minds.prompt(c), heist.prompt(c), jobs.prompt(c)].filter((p): p is Prompt => !!p);
      ps.sort((a, b) => a.dist - b.dist);
      prompt = ps[0] ?? null;
      const tr = rock.tracker(c) ?? minds.tracker(c) ?? heist.tracker(c) ?? granny.tracker(c) ?? rivet.tracker(c) ?? jobs.tracker(c);
      if (tr) {
        let arrow: number | undefined;
        if (tr.target) {
          // Screen-space bearing: 0 is straight ahead of the camera.
          const bearing = Math.atan2(tr.target.x - c.player.x, tr.target.z - c.player.z);
          const camFwd = c.camYaw + Math.PI;
          arrow = bearing - camFwd;
        }
        tracker = { emoji: tr.emoji, text: tr.text, sub: tr.sub, arrow };
      } else tracker = null;
      return jail ?? job ?? beam ?? step ?? climb ?? gig;
    },
    act() {
      // An open dialog takes E as its first option.
      for (const o of owners) {
        const d = o.dialog();
        if (d) {
          const first = d.options.find((x) => !x.disabled);
          if (first) o.choose(first.id);
          else o.closeDialog();
          return true;
        }
      }
      if (prompt) {
        prompt.act();
        return true;
      }
      return false;
    },
    choose(id) {
      for (const o of owners) if (o.dialog()) return o.choose(id);
    },
    targets: () => rock.targets(),
    quitSprint() {
      sprint.quit();
    },
    setHold(on) {
      holdButton = on;
    },
    holding: () => fishing.active(),
    aboard: () => rock.aboard() || heist.aboard(),
    ui() {
      let dialog: Dialog | null = null;
      for (const o of owners) dialog ??= o.dialog();
      const f = fishing.ui();
      return {
        prompt: dialog || f?.phase === "reel" ? null : prompt ? { emoji: prompt.emoji, label: prompt.label } : null,
        dialog,
        tracker,
        fishing: f,
        race: racing.ui(),
        sprint: sprint.ui(),
        hold: f?.phase === "reel",
      };
    },
    log() {
      const g = granny.log();
      const f = fishing.log();
      const r = racing.log();
      const sp = sprint.log();
      const rv = rivet.log();
      const rk = rock.log();
      const hs = heist.log();
      const jb = jobs.log();
      const earned = earnedQuestHats();
      return {
        quests: [
          { title: g.title, status: g.status, at: [GRANNY.x + 2, 0.2, GRANNY.z + 2] },
          {
            title: f.title,
            status: f.status,
            at: [-214, 1.8, 60],
            extra: f.journal.map((j) => `${j.emoji} ${j.name} ×${j.count} (best ${j.best} kg)`),
          },
          { title: r.title, status: r.status, at: [racing.at.x + 3, 0.3, racing.at.z - 2] },
          { title: sp.title, status: sp.status, at: [sprint.at.x, 0.3, sprint.at.z + 2.5] },
          { title: rv.title, status: rv.status, at: [rivet.at.x + 2.5, 0.3, rivet.at.z], extra: rv.extra },
          { title: rk.title, status: rk.status, at: [rock.at.x, rock.at.y + 0.3, rock.at.z + 5] },
          { title: hs.title, status: hs.status, at: [heist.at.x, heist.at.y, heist.at.z] },
          { title: jb.title, status: jb.status, at: [jobs.at.x - 1.5, 0.2, jobs.at.z + 2.5], extra: jb.extra },
        ],
        hats: QUEST_HATS.map((h) => ({ id: h.id, name: h.name, emoji: h.emoji, earned: earned.includes(h.id) })),
        worn: wornQuestHat(),
      };
    },
    dev: () => ({ granny: granny.dev(), fishing: (op?: string) => fishing.dev(op), racing: (op?: string) => racing.dev(op), sprint: (op?: string) => sprint.dev(op), rivet: (op?: string) => rivet.dev(op), rock: (op?: string, arg?: number) => rock.dev(op, arg), minds: (op?: string, arg?: string) => minds.dev(op, arg), heist: (op?: string, arg?: number) => heist.dev(op, arg), jobs: (op?: string, arg?: string) => jobs.dev(op, arg), last: lastCtx?.player.toArray() }),
    dispose() {
      granny.dispose();
      fishing.dispose();
      racing.dispose();
      sprint.dispose();
      rivet.dispose();
      rock.dispose();
      minds.dispose();
      heist.dispose();
      jobs.dispose();
    },
  };
}
