import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFIG, Game } from "../src/game/engine";
// @ts-expect-error module JavaScript de la page, sans types
import { createFilm } from "../public/film.js";

test("la reconstitution rejoue la manche jusqu'au bout et raconte les moments forts", () => {
  const g = new Game(() => 0.01);
  g.join("thief-1", "Léa");
  g.join("guard-1", "Marc");
  g.start("thief-1");
  const thief = g.actors.get("thief-1")!, guard = g.actors.get("guard-1")!;
  guard.stunned = 0;
  const run = (s: number) => { for (let t = 0; t < s && g.phase === "playing"; t += 0.1) g.tick(0.1); };
  const art = g.arts[g.star];
  Object.assign(thief, { x: art.x + 0.5, y: art.y + 0.5, path: [] });
  Object.assign(guard, { x: 27.5, y: 13.5 });
  g.command("thief-1", { t: "stealStart" });
  run(CONFIG.stealSeconds + 3);
  // Marc passe à deux pas en regardant ailleurs
  Object.assign(guard, { x: thief.x + 2, y: thief.y, fx: 1, fy: 0 });
  run(1);
  Object.assign(guard, { x: 27.5, y: 13.5 });
  run(4);
  Object.assign(guard, { x: thief.x, y: thief.y + 1.2 });
  g.command("thief-1", { t: "bonk" });
  run(4);
  const state = g.publicState(), map = g.mapInfo();
  g.timeLeft = 0.05;
  run(1);

  const film = createFilm(JSON.parse(JSON.stringify(g.film)), { map, ...state });
  assert.deepEqual(film.moments.map((m: any) => m.text), ["Il vole l'œuvre vedette !", "Marc passe à deux pas du voleur !", "BONK ! Bonne nuit, Marc."]);
  assert.ok(film.duration > 3 && film.duration < 25);
  assert.equal(film.at(0).state.arts[g.star].stolen, false);
  const end = film.at(film.duration + 1);
  assert.equal(end.state.arts[g.star].stolen, true);
  assert.ok(Math.hypot(end.thief.x - thief.x, end.thief.y - thief.y) < 0.02);
  assert.equal(end.sounds.length, 2);
});
