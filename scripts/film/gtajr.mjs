/**
 * GTA Junior: a montage of Vibe City's mayhem, for a parody cut.
 *
 *   SF_PORT=5184 FILM_PLANS=scripts/film/gtajr.mjs node scripts/world-film.mjs <key...> --keep --out /tmp/gtajr/shots
 *
 * Same recorder and frozen clock as plans.mjs, 1280x720 at 24 fps. Each key
 * is one shot. `before` runs in real time before the clock stops, with
 * drawing switched off so the world steps quickly (`__cityCrash.render`).
 * Paths are function bodies of `t` run in the page; `window.__gta` holds
 * whatever `before` picked (a car id, a building).
 * `input(t, i)` runs once per film frame; i < 0 is the preroll.
 */
import { DEFAULTS } from "./plans.mjs";

export { DEFAULTS };

const FPS = Number(process.env.FILM_FPS ?? 24);
const W = Number(process.env.FILM_W ?? 1280);
const H = Number(process.env.FILM_H ?? 720);
const PRE = 12;

function shot({ route = "/city?fresh=1", sky = "day", seconds = 4, path, before, input, warp, storage, sim = 0, warmup = 30000, own = false }) {
  return {
    route,
    storage,
    warmup,
    fps: FPS,
    viewport: [W, H],
    width: W,
    outWidth: W,
    crf: 16,
    preroll: PRE,
    seconds,
    async setup(t) {
      await t.page.waitForFunction(() => typeof window.__cityShot === "function", null, { timeout: 240000, polling: 1000 });
      await t.eval(() => { window.__gta = {}; });
      if (sky) await t.eval((s) => window.__citySky?.(s), sky);
      if (warp) await t.eval((p) => window.__cityWarp?.(p[0], p[1], p[2]), warp);
      if (warp) await t.wait(4000);
      if (before) await before(t);
      if (sim) {
        await t.eval(() => window.__cityCrash.render(false));
        await t.wait(sim);
        await t.eval(() => window.__cityCrash.render(true));
      }
      if (!own) await t.eval((src) => {
        const f = new Function("t", src);
        let t0 = null;
        window.__shotReset = () => { t0 = null; };
        window.__cityShot((now) => {
          if (t0 === null) t0 = now;
          return { player: false, ...f(now - t0) };
        });
      }, path);
    },
    async input(t, i) {
      if (i === -PRE) await t.eval(() => window.__shotReset?.());
      if (input) await input(t, i);
    },
  };
}

const key = (code, down = true) => (t) =>
  t.eval(([code, down]) => window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, key: code.replace("Key", "").toLowerCase(), bubbles: true })), [code, down]);

/** Pick traffic cars near (x, z) on one lane and remember them in __gta.cars. */
const pickCars = (x, z, r, filter) => (t) => t.eval(([x, z, r, filter]) => {
  const ok = new Function("c", filter);
  const cars = window.__cityCrash.traffic.debugNear(x, z, r).filter((c) => !c.hit && !c.wreck && ok(c));
  window.__gta.cars = cars.map((c) => c.id);
  return cars;
}, [x, z, r, filter]);

export const PLANS = {
  /* 1. The skyline, sunset, high and slow. */
  "gta-01-skyline": shot({
    sky: "sunset", seconds: 5,
    path: `const a = 2.2 + t * 0.07, r = 240;
      return { eye: [Math.sin(a) * r, 110 + t * 2, Math.cos(a) * r], look: [Math.sin(a + 0.4) * 25, 28, Math.cos(a + 0.4) * 25], fov: 48, fog: 4 };`,
  }),

  /* 2. A car minding its own business. Then not. */
  "gta-02-boom": shot({
    sky: "day", seconds: 4.5, warp: [-6, 1, -10],
    before: async (t) => {
      // Northbound on the x = -22.64 lane, somewhere short of the camera.
      for (let k = 0; k < 20; k++) {
        const cars = await pickCars(-22, -5, 40, "return c.axis === 0 && c.dir === 1 && c.z < -12 && c.z > -40")(t);
        if (cars.length) break;
        await t.eval(() => window.__cityCrash.render(false));
        await t.wait(1500);
        await t.eval(() => window.__cityCrash.render(true));
      }
      await t.eval(() => { window.__gta.id = window.__gta.cars?.[0] ?? 0; });
    },
    path: `const p = window.__cityCrash.traffic.poseOf(window.__gta.id) || { x: -22, z: 0 };
      if (!window.__gta.lock) window.__gta.lock = [p.x, p.z];
      const k = Math.min(1, t / 4.5);
      return { eye: [-13.2, 1.5, p.z - 6], look: [p.x, 1.3, p.z + 1.5], fov: 50 - k * 6, fog: 1 };`,
    input: async (t, i) => {
      if (i === 30) await t.eval(() => window.__cityCrash.traffic.damage(window.__gta.id, 999));
    },
  }),

  /* 3. The rest of the street, one after another. */
  "gta-03-chain": shot({
    sky: "sunset", seconds: 5, warp: [-12, 1, -26],
    path: `return { eye: [-13.5 - t * 0.2, 1.7 + t * 0.1, -24 + t * 0.6], look: [-21, 2.2, 14], fov: 50, fog: 1 };`,
    input: async (t, i) => {
      if ([4, 18, 32, 46, 60, 74].includes(i)) await t.eval(() => {
        const T = window.__cityCrash.traffic;
        const c = T.debugNear(-20, 4, 26).filter((c) => !c.hit && !c.wreck && c.axis === 0 && c.z > -12 && c.z < 26)
          .sort((a, b) => Math.hypot(a.x + 18, a.z + 4) - Math.hypot(b.x + 18, b.z + 4))[0];
        if (c) T.damage(c.id, 999);
      });
    },
  }),

  /* 4. Paintball versus the police. */
  "gta-04-paint": shot({
    sky: "day", seconds: 5, warp: [-20, 1, -30],
    before: async (t) => {
      await t.eval(() => { const M = window.__cityMayhem; M.give("paint"); M.setHeat(3); window.__cityCam(7, 0.2, Math.PI); });
      await t.eval(() => window.__cityCrash.render(false));
      await t.wait(2500);
      await t.eval(() => window.__cityCrash.render(true));
    },
    path: `return { player: true, eye: [-18.4 + t * 0.15, 2.0, -35 + t * 0.2], look: [-21.5, 1.4, -18], fov: 50, fog: 1 };`,
    input: async (t, i) => {
      if (i === -PRE) await key("KeyR")(t);
      if (i % 12 === 0) await t.eval(() => window.__cityCam(7, 0.2, Math.PI));
    },
  }),

  /* 5. The Super Soaker. */
  "gta-05-soak": shot({
    sky: "day", seconds: 4.5, warp: [20, 1, 40],
    before: async (t) => {
      await t.eval(() => { const M = window.__cityMayhem; M.give("water"); M.setHeat(3); window.__cityCam(7, 0.2, 0); });
      await t.eval(() => window.__cityCrash.render(false));
      await t.wait(2500);
      await t.eval(() => window.__cityCrash.render(true));
    },
    path: `return { player: true, eye: [26 - t * 0.3, 1.8, 37.5 - t * 0.4], look: [18.5, 1.5, 28], fov: 52, fog: 1 };`,
    input: async (t, i) => {
      if (i === -PRE) await key("KeyR")(t);
      if (i % 12 === 0) await t.eval(() => window.__cityCam(7, 0.2, 0));
    },
  }),

  /* 6. Five stars: the chopper's searchlight at dusk. */
  "gta-06-chopper": shot({
    sky: "sunset", seconds: 5, warp: [-20, 1, -30],
    before: async (t) => {
      await t.eval(() => { const M = window.__cityMayhem; M.setHeat(5); M.spawnChopper(-14, -20); });
      await t.eval(() => window.__cityCrash.render(false));
      await t.wait(2000);
      await t.eval(() => window.__cityCrash.render(true));
    },
    path: `const c = window.__cityMayhem.debug().chopper; const p = c && c.x !== undefined ? c : { x: -10, y: 60, z: -30 };
      return { player: true, eye: [-24 + t * 0.3, 2.4, -42], look: [p.x, p.y - 6, p.z], fov: 58, fog: 1 };`,
  }),

  /* 7. A building, gently laid down across the avenue. */
  "gta-07-topple": shot({
    sky: "sunset", seconds: 6, warp: [-18, 1, -60],
    before: async (t) => {
      await t.eval(() => {
        const C = window.__cityCollapse;
        const ids = C.near(-40, -10, 45).map((id) => ({ id, ...C.info(id) }))
          .filter((b) => b.standing && b.height > 22 && b.height < 90 && b.maxX < -21 && b.maxX > -32)
          .sort((a, b) => b.height - a.height);
        window.__gta.b = ids[0] ?? null;
        if (window.__gta.b) { const b = window.__gta.b; window.__cityWarp(-18, 1, b.cz - 40); window.__cityMayhem.setHeat(5); window.__cityMayhem.spawnChopper(b.cx, b.cz); }
      });
      await t.wait(3000);
    },
    path: `const b = window.__gta.b || { cx: -40, cz: 0, height: 40 };
      return { eye: [-16 + t * 0.2, 2.2 + t * 0.3, b.cz - b.height * 1.15 - 8], look: [b.cx + 8, b.height * 0.42, b.cz], fov: 58, fog: 2 };`,
    input: async (t, i) => {
      if (i === 14) await t.eval(() => { const b = window.__gta.b; if (b) window.__cityCollapse.topple(b.id, 1, -0.15); });
    },
  }),

  /* 8. The bad guy, the cops, and his car's last day. */
  "gta-08-badguy": shot({
    sky: "day", seconds: 5, warp: [60, 13, 0],
    sim: 14000,
    before: async (t) => {
      await t.eval(() => window.__cityMayhem.summon());
    },
    path: `const b = window.__cityMayhem.bads()[0]; const s = b ? { x: b.x ?? b.pos?.[0], z: b.z ?? b.pos?.[2] } : (window.__gta.last || { x: 60, z: 0 });
      if (b) window.__gta.last = s;
      return { eye: [s.x + 9, 4.2, s.z + 9], look: [s.x, 1.2, s.z], fov: 52, fog: 1 };`,
    input: async (t, i) => {
      if (i === 70) await t.eval(() => { const b = window.__cityMayhem.debug().bads[0]; if (b) window.__cityMayhem.hurtBad(b.id, 999); });
    },
  }),

  /* 9. The Comet down the avenue, the law behind. */
  "gta-09-drive": shot({
    sky: "sunset", seconds: 5, warp: [-22.64, 1, -110],
    before: async (t) => {
      await t.eval(() => { window.__cityMayhem.setHeat(3); window.__cityCrash.drive(3, -22.64, -110, 0, 20, 1); });
    },
    path: `const s = window.__cityCrash.state();
      return { eye: [s.x + 2.5, 3.4, s.z - 10], look: [s.x, 1.2, s.z + 6], fov: 60, fog: 1 };`,
  }),

  /* 10. The speedboat. */
  "gta-10-boat": shot({
    sky: "day", seconds: 5,
    before: async (t) => {
      const m = await t.eval(() => window.__cityLandmarks.sites().find((s) => s.key === "marina"));
      await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.3, z), m.tHead);
      await t.wait(4000);
      await t.eval(() => window.__cityLandmarks.act());
      await key("KeyW")(t);
      await t.eval(() => window.__cityCrash.render(false));
      await t.wait(4000);
      await t.eval(() => window.__cityCrash.render(true));
    },
    path: `const b = window.__cityLandmarks.boat().boat || [0, 0, 0]; const fx = Math.sin(b[2]), fz = Math.cos(b[2]);
      return { player: true, eye: [b[0] - fx * 9 + fz * 4, 3.2, b[1] - fz * 9 - fx * 4], look: [b[0] + fx * 6, 0.8, b[1] + fz * 6], fov: 58, fog: 1 };`,
    input: async (t, i) => { if (i === -PRE) await key("KeyW")(t); },
  }),

  /* 11. The submarine. */
  "gta-11-sub": shot({
    route: "/city?fresh=1&spawn=atlantis", sky: "day", seconds: 5,
    before: async (t) => {
      await t.wait(6000);
      await key("KeyW")(t);
      await t.eval(() => window.__cityCrash.render(false));
      await t.wait(3000);
      await t.eval(() => window.__cityCrash.render(true));
    },
    path: `const s = window.__cityAbyss.sub(); const p = s.pos; const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
      return { eye: [p[0] + fz * 12 - fx * 4, p[1] + 2, p[2] - fx * 12 - fz * 4], look: [p[0] + fx * 3, p[1], p[2] + fz * 3], fov: 58, fog: 1 };`,
    input: async (t, i) => { if (i === -PRE) await key("KeyW")(t); },
  }),

  /* 12. Snow War: the Frostwing go over like bowling pins. */
  "gta-12-snowwar": shot({
    sky: "day", seconds: 5,
    before: async (t) => {
      await t.eval(() => { window.__citySnowWar.seek("wave2"); window.__citySnowWar.peace(true); });
      await t.wait(1500);
      await t.eval(() => {
        const u = window.__citySnowWar.debug().units.filter((u) => !u.down).sort((a, b) => a.x - b.x);
        const lead = u[0] ?? { x: 110, z: -20 };
        window.__gta.lead = lead;
        window.__cityWarp(lead.x - 9, 0.2, -19);
        window.__cityCam(4, 0.1, -Math.PI / 2 - 0.5);
      });
      await t.wait(3000);
    },
    path: `const l = window.__gta.lead;
      return { player: true, eye: [l.x - 14 + t * 0.3, 1.9, -21.2], look: [l.x - 1, 1.1, -19.5], fov: 50, fog: 1 };`,
    input: async (t, i) => {
      if (i >= -4 && i % 6 === 0) await t.eval(() => {
        const u = window.__citySnowWar.debug().units.filter((u) => !u.down).sort((a, b) => a.x - b.x)[0];
        if (u) window.__citySnowWar.throwAt(u.x, 1.1, u.z);
      });
    },
  }),

  /* 13. The Party Bus, after dark. */
  "gta-13-bus": shot({
    route: "/city?fresh=1&spawn=bus", sky: "sunset", seconds: 5,
    before: async (t) => {
      await t.wait(8000);
      await t.eval(() => { if (!window.__cityBus.riding()) window.__cityBus.join(); });
      await t.wait(3000);
    },
    path: `const s = window.__cityBus.state(); const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
      return { player: true, eye: [s.x - fx * 6 + fz * 4.5, 7.2, s.z - fz * 6 - fx * 4.5], look: [s.x + fx * 1.5, 3.8, s.z + fz * 1.5], fov: 55, fog: 1 };`,
  }),

  /* 14. The monster truck meets the traffic. */
  "gta-14-monster": shot({
    sky: "day", seconds: 5, warp: [-6, 1, -60],
    before: async (t) => {
      for (let k = 0; k < 20; k++) {
        const cars = await pickCars(-22, -20, 50, "return c.axis === 0 && c.dir === 1 && c.z > -40 && c.z < 0")(t);
        if (cars.length) break;
        await t.eval(() => window.__cityCrash.render(false));
        await t.wait(1500);
        await t.eval(() => window.__cityCrash.render(true));
      }
      await t.eval(() => {
        const id = window.__gta.cars[0];
        const p = window.__cityCrash.traffic.poseOf(id);
        window.__gta.id = id;
        window.__cityCrash.drive(2, p.x, p.z - 16, 0, 16, 1);
      });
    },
    path: `const s = window.__cityCrash.state();
      return { eye: [s.x + 10.5, 3.0, s.z - 3 + t * 0.5], look: [s.x, 1.6, s.z + 1.5], fov: 54, fog: 1 };`,
  }),
  /* 4b/5b. At the kerb, hosing the traffic: paint, then water. */
  "gta-04b-paint": kerb("paint", "sunset", -6),
  "gta-05b-soak": kerb("water", "day", -6),
  "gta-04c-paint": firstPerson("paint", "sunset", [-20, 1, -30], Math.PI, 3),
  "gta-05c-soak": firstPerson("water", "day", [-14.3, 1, -6], Math.PI / 2, 0),
};

function firstPerson(gun, sky, at, yaw, heat) {
  return shot({
    route: "/city?fresh=1&cam=first", sky, seconds: 4.5, warp: at, own: true, path: "",
    before: async (t) => {
      await t.eval(([gun, yaw, heat]) => { const M = window.__cityMayhem; M.give(gun); M.setHeat(heat); window.__cityCam(5, 0.05, yaw); }, [gun, yaw, heat]);
      await t.eval(() => window.__cityCrash.render(false));
      await t.wait(2000);
      await t.eval(() => window.__cityCrash.render(true));
    },
    input: async (t, i) => {
      if (i === -PRE) await key("KeyR")(t);
      if (i % 6 === 0) await t.eval(([yaw, i]) => window.__cityCam(5, 0.05, yaw + Math.sin(i / 20) * 0.12), [yaw, i]);
    },
  });
}

function kerb(gun, sky, z) {
  return shot({
    sky, seconds: 4.5, warp: [-14.3, 1, z],
    before: async (t) => {
      await t.eval(([gun]) => { const M = window.__cityMayhem; M.give(gun); M.setHeat(0); window.__cityCam(5, 0.15, Math.PI / 2); }, [gun]);
      await t.eval(() => window.__cityCrash.render(false));
      await t.wait(2000);
      await t.eval(() => window.__cityCrash.render(true));
    },
    path: `return { player: true, eye: [-17.2 + t * 0.15, 1.35, ${z} + 6.2 - t * 0.2], look: [-17.6, 1.25, ${z} - 0.4], fov: 50, fog: 1 };`,
    input: async (t, i) => {
      if (i === -PRE) await key("KeyR")(t);
      if (i % 8 === 0) await t.eval(() => { window.__cityCam(5, 0.15, Math.PI / 2); window.__cityMayhem.setHeat(Math.min(2, window.__cityMayhem.debug().heat)); });
    },
  });
}
