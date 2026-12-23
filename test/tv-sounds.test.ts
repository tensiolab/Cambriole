import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFIG, Game } from "../src/game/engine";
// @ts-expect-error module JavaScript de la page, sans types
import { createTvSounds } from "../public/tv-sounds.js";

function setup() {
  let r = 0;
  const g = new Game(() => (r = (r + 0.37) % 1)); // déterministe, mais chaque bruit tombe ailleurs
  g.join("thief-1", "Léa");
  g.join("guard-1", "Marc");
  assert.ok(g.start("thief-1"));
  const tv = createTvSounds();
  let now = 0;
  const heard: string[] = [];
  let mood: any;
  /** Avance la partie comme le serveur et note ce que la télé joue. */
  const run = (seconds: number) => {
    for (let t = 0; t < seconds && g.phase === "playing"; t += 0.1) {
      g.tick(0.1);
      if (g.phase !== "playing") break;
      now += 0.1;
      const r = tv.update(structuredClone(g.publicState()), now, g.map!.w);
      heard.push(...r.effects.map((e: any) => e.name));
      mood = r.mood;
    }
  };
  const nextToArt = (i: number) => {
    const thief = g.actors.get("thief-1")!;
    thief.x = g.arts[i].x + 0.5;
    thief.y = g.arts[i].y + 1.5;
    thief.path = [];
  };
  return { g, heard, run, nextToArt, mood: () => mood };
}

test("la télé reste muette pendant que le voleur marche ou est en train de voler", () => {
  const { g, heard, run, nextToArt, mood } = setup();
  run(0.3);
  const before = mood();
  g.command("thief-1", { t: "path", pts: [g.map!.thiefSpawns[0].x + 0.5, g.map!.thiefSpawns[0].y + 0.5] });
  run(1);
  nextToArt(0);
  g.command("thief-1", { t: "stealStart" });
  run(CONFIG.stealSeconds - 0.5);
  assert.equal(g.actors.get("thief-1")!.stealing, true);
  assert.deepEqual(heard, []);
  assert.deepEqual(mood(), before);
});

test("chaque œuvre volée s'entend une fois, la dernière ouvre la sortie", () => {
  const { g, heard, run, nextToArt, mood } = setup();
  run(0.3);
  for (let i = 0; i < g.artsNeeded(); i++) {
    nextToArt(i);
    g.command("thief-1", { t: "stealStart" });
    run(CONFIG.stealSeconds + 0.3);
  }
  const thefts = heard.filter((n) => n === "stolen" || n === "exitOpen");
  assert.deepEqual(thefts, [...Array(g.artsNeeded() - 1).fill("stolen"), "exitOpen"]);
  assert.equal(mood().stolen, g.artsNeeded());
});

test("la course s'entend, une fois par onde de bruit", () => {
  const { heard, run, g } = setup();
  run(0.3);
  const thief = g.actors.get("thief-1")!;
  thief.running = true;
  thief.path = [{ x: Math.floor(thief.x) + 100, y: Math.floor(thief.y) }];
  (g as any).moveActor = () => {};
  run(1.3);
  assert.equal(heard.filter((n) => n === "steps").length, 3);
});

test("la fin de la nuit accélère la musique et compte les dernières secondes", () => {
  const { g, heard, run, mood } = setup();
  run(0.3);
  assert.equal(mood().hurry, false);
  g.timeLeft = 20;
  run(1);
  assert.equal(mood().hurry, true);
  run(30);
  assert.equal(heard.filter((n) => n === "lastSeconds").length, 10);
});
