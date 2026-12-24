import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFIG, Game } from "../src/game/engine";
import { MAPS, openVault, parseMap, isWalkable } from "../src/game/maps";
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
  for (const a of g.actors.values()) a.stunned = 0;
  return g;
}

test("toutes les cases praticables de chaque carte sont reliées", () => {
  for (const def of MAPS) {
    const m = openVault(parseMap(def));
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        if (!isWalkable(m, x, y)) continue;
        assert.ok(findPath(m, m.thiefSpawns[0], { x, y }), `${def.id}: (${x},${y}) inaccessible`);
      }
    for (const e of m.exits)
      assert.ok(e.x === 0 || e.y === 0 || e.x === m.w - 1 || e.y === m.h - 1, `${def.id}: sortie pas sur un bord`);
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
  g.command("thief-1", { t: "path", pts: [art.x + 0.5, art.y + 0.5] });
  run(g, 15);
  g.command("thief-1", { t: "stealStart" });
  run(g, CONFIG.stealSeconds / 2);
  g.command("thief-1", { t: "path", pts: [art.x + 1 + 0.5, art.y + 0.5] });
  run(g, CONFIG.stealSeconds);
  assert.equal(art.stolen, false);
  g.command("thief-1", { t: "stealStart" });
  run(g, CONFIG.stealSeconds + 0.2);
  assert.equal(art.stolen, true);
});

test("courir fait du bruit, marcher non", () => {
  const g = setup();
  g.command("thief-1", { t: "path", pts: [3.5, 13.5] });
  run(g, 1);
  assert.equal(g.noises.length, 0);
  g.command("thief-1", { t: "run", on: true });
  g.command("thief-1", { t: "path", pts: [3.5, 3.5] });
  run(g, 0.5);
  assert.ok(g.noises.length > 0);
});

test("un garde qui touche le voleur le capture", () => {
  const g = setup();
  const t = g.actors.get("thief-1")!;
  g.command("guard-1", { t: "path", pts: [Math.floor(t.x) + 0.5, Math.floor(t.y) + 0.5] });
  run(g, 30);
  assert.equal(g.phase, "lobby");
  assert.equal(g.lastResult?.winner, "guards");
  assert.equal(g.lastResult?.reason, "caught");
  assert.ok(g.lastResult!.trail.length > 0);
});

test("le voleur gagne s'il vole assez d'œuvres et sort", () => {
  const g = setup();
  const guard = g.actors.get("guard-1")!;
  const park = () => { guard.x = 9.5; guard.y = 1.5; guard.path = []; };
  const go = (x: number, y: number) => {
    g.command("thief-1", { t: "path", pts: [x + 0.5, y + 0.5] });
    for (let i = 0; i < 300 && g.phase === "playing"; i++) { park(); g.tick(0.1); }
  };
  g.timeLeft = 1000;
  g.star = 3;
  for (const i of [0, 3, 4]) {
    assert.equal(g.alarm, false);
    go(g.arts[i].x, g.arts[i].y);
    g.command("thief-1", { t: "stealStart" });
    run(g, CONFIG.stealSeconds + 0.2);
  }
  assert.ok(g.alarm);
  assert.ok(g.timeLeft <= CONFIG.alarmSeconds);
  assert.equal(g.openExits.length, CONFIG.openExits);
  go(g.openExits[0].x, g.openExits[0].y);
  assert.equal(g.lastResult?.winner, "thief");
  assert.equal(g.lastResult?.reason, "escaped");
  // 3 œuvres, 1 de plus pour la vedette, 3 pour l'évasion
  assert.equal(g.lastResult?.star, true);
  assert.equal(g.lastResult?.points["thief-1"], 7);
});

test("la lampe révèle le voleur au loin, mais pas à travers un mur", () => {
  const g = setup();
  const t = g.actors.get("thief-1")!;
  const guard = g.actors.get("guard-1")!;
  // Couloir ouvert de la carte « musée », ligne 11
  t.x = 11.5; t.y = 10.5; t.path = [];
  guard.x = 5.5; guard.y = 10.5; guard.path = []; guard.fx = 1; guard.fy = 0;
  g.tick(0.05);
  assert.equal(g.publicState().thief, null, "trop loin sans lampe");
  g.command("guard-1", { t: "flash" });
  g.tick(0.05);
  assert.ok(g.publicState().thief, "visible avec la lampe");
  // Derrière un mur
  t.x = 5.5; t.y = 2.5;
  guard.x = 10.5; guard.y = 2.5; guard.fx = -1; guard.fy = 0;
  g.tick(CONFIG.revealLinger + 0.1);
  assert.equal(g.publicState().thief, null, "caché derrière le mur");
});

test("rester 2 secondes dans la lumière d'un garde, c'est être arrêté", () => {
  const g = setup();
  const t = g.actors.get("thief-1")!, guard = g.actors.get("guard-1")!;
  const lit = () => g.viewFor("thief-1").thief!.lit;
  put(g, "thief-1", 11.5, 10.5);
  put(g, "guard-1", 5.5, 10.5, 1, 0);
  guard.flashLeft = 99;
  run(g, 1.5);
  assert.ok(lit() > 0.7 && g.publicState().thief!.lit > 0.7);
  // Hors de la lumière, la jauge se vide, et la télé n'en sait rien.
  guard.fx = -1;
  run(g, 1);
  assert.ok(lit() > 0 && lit() < 0.4);
  assert.equal(g.publicState().thief, null);
  run(g, 1);
  assert.equal(lit(), 0);
  // Un fumigène sauve aussi de la lampe, même loin du garde.
  guard.fx = 1;
  t.smokesLeft = 1;
  run(g, 2.1);
  assert.equal(t.smokesLeft, 0);
  assert.ok(guard.stunned > 0 && lit() === 0);
  guard.stunned = 0;
  guard.flashLeft = 99;
  run(g, 2.5);
  assert.equal(g.phase, "playing", "la fumée arrête la lumière");
  run(g, 3);
  assert.equal(g.lastResult?.reason, "caught");
});

test("entrer dans la zone verte d'une sortie ouverte suffit pour s'enfuir", () => {
  for (const [ouverte, distance, fin] of [[true, 1.4, "escaped"], [true, 1.8, undefined], [false, 1.4, undefined]] as const) {
    const g = setup();
    const e = g.map!.exits.find((q) => q.x === 0)!;
    g.alarm = true;
    g.openExits = ouverte ? [e] : [];
    put(g, "guard-1", 30.5, 1.5);
    put(g, "thief-1", e.x + 0.5 + distance, e.y + 0.5);
    g.tick(0.1);
    assert.equal(g.lastResult?.reason, fin);
  }
});

test("appuyer de nouveau sur Voler ne remet pas le vol à zéro", () => {
  const g = setup();
  const t = g.actors.get("thief-1")!;
  put(g, "thief-1", g.arts[0].x + 0.5, g.arts[0].y + 0.5);
  g.command("thief-1", { t: "stealStart" });
  run(g, 1);
  g.command("thief-1", { t: "stealStart" });
  assert.ok(t.stealProgress > 0.9);
});

test("le voleur change à chaque manche", () => {
  const g = setup();
  g.timeLeft = 0.05;
  run(g, 1);
  assert.equal(g.lastResult?.reason, "dawn");
  assert.equal(g.nextThief()?.id, "guard-1");
});

/** Place les acteurs à la main, immobiles. */
function put(g: Game, pid: string, x: number, y: number, fx = 0, fy = 1) {
  const a = g.actors.get(pid)!;
  Object.assign(a, { x, y, fx, fy, path: [] });
  return a;
}

function party(names: string[], corrupt = false) {
  const g = new Game(() => 0.01);
  for (const n of names) g.join(`joueur-${n}`, n);
  if (corrupt) assert.ok(g.setCorrupt(`joueur-${names[0]}`, true));
  assert.ok(g.start(`joueur-${names[0]}`));
  for (const a of g.actors.values()) a.stunned = 0;
  return g;
}

test("un trait en courbe est suivi, et ne traverse jamais un mur", () => {
  const g = setup();
  const t = put(g, "thief-1", 3.5, 15.5);
  g.command("thief-1", { t: "path", pts: [5, 14, 7, 14] });
  g.command("thief-1", { t: "path", pts: [9, 14.5], more: true });
  assert.deepEqual(t.path.map((p) => [p.x, p.y]), [[5, 14], [7, 14], [9, 14.5]]);
  put(g, "guard-1", 30.5, 1.5);
  // Trait tout droit à travers le musée
  g.command("thief-1", { t: "path", pts: [5, 12.5, 6, 11, 8, 9.5, 9, 6.5, 12, 3] });
  for (let i = 0; i < 300; i++) {
    g.tick(0.1);
    assert.ok(isWalkable(g.map!, Math.floor(t.x), Math.floor(t.y)), `dans un mur en ${t.x},${t.y}`);
  }
  assert.ok(Math.hypot(t.x - 12, t.y - 3) < 0.1);
});

test("la pièce fait le même bruit qu'une course, là où elle tombe", () => {
  const g = setup();
  put(g, "thief-1", 3.5, 15.5);
  g.command("thief-1", { t: "coin", x: 30, y: 2 });
  assert.equal(g.viewFor("thief-1").you?.coins, CONFIG.coins, "trop loin");
  g.command("thief-1", { t: "coin", x: 5.5, y: 8.5 });
  run(g, 1);
  assert.ok(g.publicState().noises.length > 0);
  for (const n of g.noises) assert.ok(Math.hypot(n.x - 5.5, n.y - 8.5) <= CONFIG.noiseBlur + 0.01);
  assert.equal("coins" in g.publicState(), false, "les gardes ignorent que c'était une pièce");
});

test("dans un placard, le voleur est invisible jusqu'à ce qu'un garde fouille", () => {
  const g = setup();
  put(g, "thief-1", 1.5, 14.5);
  put(g, "guard-1", 2.5, 15.5, -1, 0);
  g.command("thief-1", { t: "hide" });
  put(g, "guard-1", 1.6, 14.4, 0, -1);
  run(g, 1);
  assert.equal(g.phase, "playing");
  assert.equal(g.publicState().thief, null);
  g.command("guard-1", { t: "searchStart" });
  run(g, CONFIG.searchSeconds + 0.2);
  assert.equal(g.lastResult?.reason, "caught");
});

test("on ne reste pas caché indéfiniment", () => {
  const g = setup();
  put(g, "thief-1", 1.5, 14.5);
  g.command("thief-1", { t: "hide" });
  assert.equal(g.viewFor("thief-1").you?.hidden, true);
  run(g, CONFIG.hideMax + 0.3);
  assert.equal(g.viewFor("thief-1").you?.hidden, false);
  g.command("thief-1", { t: "hide" });
  assert.equal(g.viewFor("thief-1").you?.hidden, false, "il faut attendre avant de se recacher");
});

test("la grille arrête le voleur mais pas les gardes", () => {
  const g = party(["Léa", "Marc", "Zoé", "Tom"]);
  const smith = [...g.actors.values()].find((a) => a.power === "locksmith")!;
  const thief = put(g, "joueur-Léa", 3.5, 15.5);
  for (const a of g.actors.values()) if (a.role === "guard") put(g, a.pid, 30.5, 2.5);
  g.command("joueur-Léa", { t: "path", pts: [4.5, 9.5] });
  g.command(smith.pid, { t: "power", x: 4.6, y: 12.4 });
  run(g, 5);
  assert.ok(thief.y > 13, "arrêté devant la grille");
  put(g, smith.pid, 4.5, 9.5);
  g.command(smith.pid, { t: "path", pts: [4.5, 13.5] });
  assert.ok(smith.path.length > 0);
});

test("la caméra montre le voleur, le chien montre ses vieilles traces seulement", () => {
  const g = party(["Léa", "Marc", "Zoé", "Tom"]);
  const by = (p: string) => [...g.actors.values()].find((a) => a.power === p)!;
  for (const a of g.actors.values()) if (a.role === "guard") put(g, a.pid, 30.5, 2.5);
  put(g, "joueur-Léa", 3.5, 15.5);
  g.command("joueur-Léa", { t: "path", pts: [4.5, 14.5, 4.5, 9.5, 12.5, 9.5, 12.5, 14.5] });
  run(g, 12);
  assert.equal(g.publicState().thief, null);
  g.command(by("camera").pid, { t: "power", x: 11, y: 13 });
  g.tick(0.05);
  assert.ok(g.publicState().thief);
  assert.equal(g.publicState().footprints.length, 0);
  put(g, by("dog").pid, 8.5, 10.5, -1, 0);
  g.command(by("dog").pid, { t: "power" });
  const feet = g.publicState().footprints;
  assert.ok(feet.length > 0 && feet.every((f) => f.age >= CONFIG.dogFreshest));
});

test("le garde corrompu aide le voleur, et personne d'autre ne le sait", () => {
  const g = party(["Léa", "Marc", "Zoé", "Tom", "Lou"], true);
  const bad = g.corruptId!;
  const good = ["Marc", "Zoé", "Tom", "Lou"].map((n) => `joueur-${n}`).filter((p) => p !== bad);
  const t = put(g, "joueur-Léa", 3.5, 15.5);
  for (const p of good) put(g, p, 30.5, 2.5);
  put(g, bad, t.x, t.y);
  run(g, 1);
  assert.equal(g.phase, "playing", "il ne capture pas le voleur");
  assert.ok(g.viewFor(bad).thief);
  assert.equal(g.publicState().thief, null);
  for (const p of good) {
    assert.equal(g.viewFor(p).thief, null);
    assert.equal(g.viewFor(p).you?.corrupt, false);
    assert.ok(!JSON.stringify([g.viewFor(p), g.publicState(), g.startInfo()]).includes("accomplice\":\""));
  }
  assert.ok(g.viewFor("joueur-Léa").you?.accomplice);
});

test("la soirée finit quand chacun a joué le voleur, puis les scores repartent de zéro", () => {
  const g = party(["Léa", "Marc", "Zoé"]);
  const thieves: string[] = [];
  for (let i = 0; i < 3; i++) {
    if (i) assert.ok(g.start(g.hostId!));
    thieves.push(g.lastResult?.podium ? "trop tôt" : g.thiefId!);
    g.timeLeft = 0.05;
    run(g, 1);
  }
  assert.equal(new Set(thieves).size, 3);
  const podium = g.lastResult!.podium!;
  assert.equal(podium.length, 3);
  assert.equal(new Set(podium.map((r) => r.title)).size, 3);
  assert.deepEqual(podium.map((r) => r.score), [4, 4, 4]);
  assert.ok(g.start(g.hostId!));
  assert.equal(g.lobbyView("ABCD").players[0].score, 0);
});

test("un fumigène évite une capture et étourdit les gardes proches", () => {
  const g = party(["Léa", "Marc", "Zoé", "Tom"]);
  const t = put(g, "joueur-Léa", 6.5, 15.5);
  assert.equal(t.smokesLeft, g.smokesFor(3));
  t.smokesLeft = 1;
  put(g, "joueur-Zoé", 30.5, 2.5);
  put(g, "joueur-Tom", 28.5, 2.5);
  put(g, "joueur-Marc", 6.9, 15.5);
  g.tick(0.1);
  assert.equal(g.phase, "playing");
  assert.equal(g.publicState().thief, null);
  assert.equal(g.publicState().smokes.length, 1);
  run(g, CONFIG.smokeSeconds + 0.3);
  assert.equal(g.lastResult?.reason, "caught", "le second contact est le bon");
});

test("la matraque assomme un garde proche, montre le voleur, puis se recharge", () => {
  const g = party(["Léa", "Marc", "Zoé", "Tom"]);
  const you = () => g.viewFor("joueur-Léa").you!;
  put(g, "joueur-Léa", 6.5, 7.5);
  put(g, "joueur-Zoé", 30.5, 2.5);
  put(g, "joueur-Tom", 28.5, 2.5);
  const marc = put(g, "joueur-Marc", 10.5, 7.5, 1, 0);
  g.command("joueur-Léa", { t: "bonk" });
  assert.equal(you().batonCd, 0, "un coup dans le vide ne coûte rien");
  marc.x = 7.9;
  assert.equal(you().bonkTarget, "joueur-Marc");
  g.command("joueur-Léa", { t: "bonk" });
  g.tick(0.1);
  const pub = g.publicState();
  assert.ok(pub.guards.find((q) => q.id === "joueur-Marc")!.knocked);
  assert.equal(pub.bonks.length, 1);
  assert.ok(pub.thief, "le coup trahit le voleur");
  // Assommé, il ne peut ni bouger ni attraper
  marc.x = 6.8;
  g.command("joueur-Marc", { t: "flash" });
  run(g, CONFIG.batonReveal + 0.2);
  assert.equal(g.phase, "playing");
  assert.equal(marc.flashLeft, 0);
  assert.equal(g.publicState().thief, null);
  const before = g.actors.get("joueur-Léa")!.smokesLeft;
  run(g, CONFIG.batonSeconds);
  assert.equal(marc.knocked, 0);
  assert.ok(g.actors.get("joueur-Léa")!.smokesLeft < before, "réveillé, il attrape de nouveau");
  assert.ok(you().batonCd > 0);
});

test("la matraque ne passe pas à travers un mur et ne sert ni caché ni avant le départ", () => {
  const g = party(["Léa", "Marc"]);
  const lea = put(g, "joueur-Léa", 6.5, 7.5);
  const marc = put(g, "joueur-Marc", 7.5, 7.5);
  marc.stunned = 1;
  assert.equal(g.viewFor("joueur-Léa").you!.bonkTarget, null);
  marc.stunned = 0;
  lea.hidden = true;
  assert.equal(g.viewFor("joueur-Léa").you!.bonkTarget, null);
  lea.hidden = false;
  assert.equal(g.viewFor("joueur-Léa").you!.bonkTarget, "joueur-Marc");
  const m = g.map!;
  for (let y = 1; y < m.h - 1; y++)
    for (let x = 1; x < m.w - 1; x++)
      if (m.rows[y][x] === "#" && m.rows[y - 1][x] !== "#" && m.rows[y + 1][x] !== "#") {
        put(g, "joueur-Léa", x + 0.5, y - 0.2);
        put(g, "joueur-Marc", x + 0.5, y + 1.2);
        assert.equal(g.viewFor("joueur-Léa").you!.bonkTarget, null);
        return;
      }
  assert.fail("aucun mur fin sur la carte");
});

test("l'hôte choisit la carte, ou laisse le hasard décider", () => {
  const g = new Game(() => 0.01);
  g.join("aaaaaa", "A");
  g.join("bbbbbb", "B");
  assert.equal(g.setMap("bbbbbb", "chateau"), false);
  assert.ok(g.setMap("aaaaaa", "chateau"));
  assert.equal(g.lobbyView("ABCD").mapChoice, "chateau");
  g.start("aaaaaa");
  assert.equal(g.map!.id, "chateau");
  assert.equal(g.setMap("aaaaaa", "musee"), false); // pas pendant une manche
  g.timeLeft = 0.05;
  run(g, 1);
  assert.ok(g.setMap(g.hostId!, "n'importe quoi"));
  g.start(g.hostId!);
  assert.equal(g.map!.id, MAPS[0].id);
});

test("un passage secret laisse passer le voleur, cache ce qu'il y a derrière et arrête les gardes", () => {
  const g = setup(MAPS.findIndex((m) => m.id === "chateau"));
  const [p] = g.map!.passages;
  const thief = g.actors.get("thief-1")!, guard = g.actors.get("guard-1")!;
  const above = { x: p.x + 0.5, y: p.y - 0.5 }, below = { x: p.x + 0.5, y: p.y + 1.5 };
  Object.assign(thief, above);
  Object.assign(guard, { x: below.x, y: below.y + 0.6, fx: 0, fy: -1, flashLeft: 9 });
  g.tick(0.1);
  assert.equal(g.publicState().thief, null); // la lampe ne traverse pas la tapisserie
  guard.x = 20.5;
  guard.y = 1.5;
  g.command("thief-1", { t: "path", pts: [below.x, below.y] });
  assert.ok(thief.path.length <= 3);
  run(g, 2);
  assert.ok(Math.hypot(thief.x - below.x, thief.y - below.y) < 0.6);
  // Le garde, lui, fait le tour ; et chaque salle lui reste accessible.
  Object.assign(guard, above);
  g.command("guard-1", { t: "path", pts: [below.x, below.y] });
  assert.ok(guard.path.length > 3);
  const blocked = (x: number, y: number) => g.map!.passages.some((q) => q.x === x && q.y === y);
  for (const t of [...g.map!.arts, ...g.map!.closets, ...g.map!.exits]) assert.ok(findPath(g.map!, g.map!.guardSpawns[0], t, blocked));
  // On ne campe pas dans un passage : le garde y tend le bras.
  Object.assign(guard, { ...above, path: [] });
  Object.assign(thief, { x: p.x + 0.5, y: p.y + 0.5, path: [] });
  g.tick(0.1);
  assert.equal(g.lastResult?.reason, "caught");
});

test("la manche d'essai dure 30 s, montre le voleur, et ne laisse aucune trace", () => {
  const g = party(["Léa", "Marc", "Zoé"]);
  g.timeLeft = 0.05;
  run(g, 1);
  const before = JSON.stringify([g.round, [...g.records], g.lastResult, g.nextThief()?.id]);
  assert.ok(g.start(g.hostId!, true));
  assert.ok(g.publicState().practice);
  assert.ok(g.publicState().thief);
  const thief = [...g.actors.values()].find((a) => a.role === "thief")!, guard = [...g.actors.values()].find((a) => a.role === "guard")!;
  Object.assign(guard, { x: thief.x, y: thief.y });
  g.tick(0.1);
  assert.equal(g.phase, "playing"); // attrapé, il continue
  assert.ok(guard.stunned > 0);
  run(g, CONFIG.practiceSeconds - 1);
  assert.equal(g.phase, "playing");
  run(g, 2);
  assert.equal(g.phase, "lobby");
  assert.equal(JSON.stringify([g.round, [...g.records], g.lastResult, g.nextThief()?.id]), before);
});

test("le coffre-fort s'ouvre verrou par verrou, garde les verrous ouverts, et enferme la vedette", () => {
  const g = setup(MAPS.findIndex((m) => m.id === "banque"));
  const v = g.map!.vault!, thief = g.actors.get("thief-1")!, guard = g.actors.get("guard-1")!;
  const front = { x: v.x + 0.5, y: v.y + v.h + 0.5 }, inside = { x: v.x + 0.5, y: v.y - 0.5 };
  const away = () => Object.assign(guard, { x: 2.5, y: 1.5, path: [] });
  const star = g.arts[g.star];
  assert.equal(findPath(g.map!, g.map!.thiefSpawns[0], star), null);
  // Personne ne voit ni ne vole à travers la porte
  Object.assign(guard, { ...inside, fx: 0, fy: 1, flashLeft: 9 });
  Object.assign(thief, front);
  g.tick(0.1);
  assert.equal(g.publicState().thief, null);
  away();
  assert.ok(g.viewFor("thief-1").you!.canCrack);
  assert.equal(g.viewFor("guard-1").you!.canCrack, false);
  g.command("thief-1", { t: "stealStart" });
  run(g, CONFIG.vaultLockSeconds + 0.3);
  assert.equal(g.publicState().vault!.opened, 1);
  // Il s'enfuit : le verrou reste ouvert, le suivant repart de zéro
  g.command("thief-1", { t: "path", pts: [front.x + 3, front.y + 1] });
  run(g, 5);
  assert.equal(g.publicState().vault!.opened, 1);
  Object.assign(thief, { ...front, path: [] });
  g.command("thief-1", { t: "stealStart" });
  run(g, (CONFIG.vaultLocks - 1) * CONFIG.vaultLockSeconds - 0.5);
  assert.equal(g.publicState().vault!.opened, CONFIG.vaultLocks - 1);
  run(g, 1);
  assert.equal(g.publicState().vault!.opened, CONFIG.vaultLocks);
  assert.equal(thief.stealing, false);
  assert.ok(!g.viewFor("thief-1").you!.canCrack);
  assert.ok(findPath(g.map!, { x: v.x, y: v.y + v.h }, star));
  assert.equal(g.film!.events.filter((e) => e.k === "vault").length, CONFIG.vaultLocks);
  // Le diamant suffit à lui seul : l'alarme sonne, il ne reste qu'à fuir
  Object.assign(thief, { x: star.x + 0.5, y: star.y + 0.5, path: [] });
  g.command("thief-1", { t: "stealStart" });
  run(g, CONFIG.stealSeconds + 0.2);
  assert.equal(g.arts.filter((a) => a.stolen).length, 1);
  assert.ok(g.alarm && g.openExits.length > 0);
  assert.equal(g.phase, "playing"); // il doit encore s'échapper
  const exit = g.openExits[0];
  const clear = Object.assign(thief, { x: exit.x + 0.5, y: exit.y + 0.5, path: [] });
  away();
  run(g, 0.3);
  assert.equal(clear.role, "thief");
  assert.equal(g.lastResult!.winner, "thief");
  assert.equal(g.lastResult!.jackpot, true);
  assert.equal(g.phase, "lobby");
  g.setMap(g.hostId!, "banque");
  g.start(g.hostId!);
  // La manche suivante, la porte est refermée
  g.timeLeft = 0.05;
  run(g, 1);
  g.setMap(g.hostId!, "banque");
  g.start(g.hostId!);
  assert.equal(g.publicState().vault!.opened, 0);
  assert.equal(findPath(g.map!, g.map!.thiefSpawns[0], g.arts[g.star]), null);
});
