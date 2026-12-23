import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFIG, Game } from "../src/game/engine";
import { MAPS, parseMap, isWalkable } from "../src/game/maps";
import { findPath } from "../src/game/path";

function run(g: Game, seconds: number, step = 0.1) {
  for (let t = 0; t < seconds && g.phase === "playing"; t += step) g.tick(step);
}

function setup(mapIndex = 0) {
  // rng fixe : choisit la carte demandée, bruit déterministe
  const g = new Game(() => (mapIndex + 0.01) / MAPS.length);
  g.join("thief-1", "Léa");
  g.join("guard-1", "Marc");
  assert.ok(g.start("thief-1"));
  return g;
}

test("toutes les cases praticables de chaque carte sont reliées", () => {
  for (const def of MAPS) {
    const m = parseMap(def);
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        if (!isWalkable(m, x, y)) continue;
        assert.ok(findPath(m, m.thiefSpawn, { x, y }), `${def.id}: (${x},${y}) inaccessible`);
      }
    assert.ok(m.exit.x === 0 || m.exit.y === 0 || m.exit.x === m.w - 1 || m.exit.y === m.h - 1, `${def.id}: sortie pas sur un bord`);
  }
});

test("le premier joueur est l'hôte et le voleur de la première manche", () => {
  const g = setup();
  assert.equal(g.hostId, "thief-1");
  assert.equal(g.thiefId, "thief-1");
});

test("seul l'hôte peut lancer, avec au moins 2 joueurs", () => {
  const g = new Game();
  g.join("aaaaaa", "A");
  assert.equal(g.start("aaaaaa"), false);
  g.join("bbbbbb", "B");
  assert.equal(g.start("bbbbbb"), false);
  assert.equal(g.start("aaaaaa"), true);
});

test("la télé ne voit pas le voleur caché, le voleur se voit toujours", () => {
  const g = setup();
  g.tick(0.1);
  assert.equal(g.publicState().thief, null);
  assert.equal(g.viewFor("guard-1").thief, null);
  assert.ok(g.viewFor("thief-1").thief);
});

test("voler une œuvre prend le temps prévu, et bouger annule le vol", () => {
  const g = setup();
  const art = g.arts[0];
  g.command("thief-1", { t: "move", x: art.x, y: art.y });
  run(g, 15);
  g.command("thief-1", { t: "stealStart" });
  run(g, CONFIG.stealSeconds / 2);
  g.command("thief-1", { t: "move", x: art.x + 1, y: art.y });
  run(g, CONFIG.stealSeconds);
  assert.equal(art.stolen, false);
  g.command("thief-1", { t: "stealStart" });
  run(g, CONFIG.stealSeconds + 0.2);
  assert.equal(art.stolen, true);
});

test("courir fait du bruit, marcher non", () => {
  const g = setup();
  g.command("thief-1", { t: "move", x: 3, y: 10 });
  run(g, 1);
  assert.equal(g.noises.length, 0);
  g.command("thief-1", { t: "move", x: 3, y: 3, run: true });
  run(g, 0.5);
  assert.ok(g.noises.length > 0);
});

test("un garde qui touche le voleur le capture", () => {
  const g = setup();
  const t = g.actors.get("thief-1")!;
  g.command("guard-1", { t: "move", x: Math.floor(t.x), y: Math.floor(t.y) });
  run(g, 30);
  assert.equal(g.phase, "lobby");
  assert.equal(g.lastResult?.winner, "guards");
  assert.equal(g.lastResult?.reason, "caught");
  assert.ok(g.lastResult!.trail.length > 0);
});

test("le voleur gagne s'il vole tout et sort", () => {
  const g = setup();
  // Garde éloigné pour le test
  const guard = g.actors.get("guard-1")!;
  guard.x = 20.5; guard.y = 1.5;
  for (const art of g.arts) {
    g.command("thief-1", { t: "move", x: art.x, y: art.y });
    run(g, 20);
    g.command("thief-1", { t: "stealStart" });
    run(g, CONFIG.stealSeconds + 0.2);
    guard.x = 20.5; guard.y = 1.5; guard.path = [];
  }
  assert.ok(g.arts.every((a) => a.stolen));
  g.command("thief-1", { t: "move", x: g.map!.exit.x, y: g.map!.exit.y });
  run(g, 20);
  assert.equal(g.lastResult?.winner, "thief");
  assert.equal(g.lastResult?.reason, "escaped");
});

test("la lampe révèle le voleur au loin, mais pas à travers un mur", () => {
  const g = setup();
  const t = g.actors.get("thief-1")!;
  const guard = g.actors.get("guard-1")!;
  // Couloir ouvert de la carte « musée », ligne 7
  t.x = 15.5; t.y = 7.5; t.path = [];
  guard.x = 9.5; guard.y = 7.5; guard.path = []; guard.fx = 1; guard.fy = 0;
  g.tick(0.05);
  assert.equal(g.publicState().thief, null, "trop loin sans lampe");
  g.command("guard-1", { t: "flash" });
  g.tick(0.05);
  assert.ok(g.publicState().thief, "visible avec la lampe");
  // Derrière un mur
  t.x = 3.5; t.y = 2.5;
  guard.x = 8.5; guard.y = 2.5; guard.fx = -1; guard.fy = 0;
  g.tick(CONFIG.revealLinger + 0.1);
  assert.equal(g.publicState().thief, null, "caché derrière le mur");
});

test("le voleur change à chaque manche", () => {
  const g = setup();
  g.timeLeft = 0.05;
  run(g, 1);
  assert.equal(g.lastResult?.reason, "dawn");
  assert.equal(g.nextThief()?.id, "guard-1");
});
