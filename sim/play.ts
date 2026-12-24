// Fait jouer une manche entière à des joueurs simulés, comme par le réseau.

import { CONFIG, Game } from "../src/game/engine";
import { MAPS } from "../src/game/maps";
import { GuardBot, Habits, ThiefBot, Bot } from "./bots";
import { perceive, readMap, Speech } from "./perception";

export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Setup { players: number; seed: number; map: number; thief: Habits; guards: Habits; corrupt?: boolean; trace?: boolean }

export const FULL: Habits = { coin: true, hide: true, baton: true, power: true, search: true, skill: 0.6 };

const STEP = 0.1;
const REACTION = 0.35; // entre l'image et la décision
const SPEECH = 1.0; // le temps de le dire

export function playRound(o: Setup) {
  const rng = seeded(o.seed);
  let first = true;
  const g = new Game(() => (first ? ((first = false), (o.map + 0.01) / MAPS.length) : rng()));
  // Identifiant = prénom affiché : c'est ainsi que les joueurs se reconnaissent à l'écran.
  for (let i = 0; i < o.players; i++) g.join(`joueur${i}`, `joueur${i}`);
  g.round = Math.floor(rng() * 3); // varie les talents distribués
  if (o.corrupt) g.setCorrupt("joueur0", true);
  g.start("joueur0");
  const map = readMap(JSON.parse(JSON.stringify(g.startInfo())));

  const bots = g.players.map((p) => {
    const r = seeded(Math.floor(rng() * 1e9));
    const bot: Bot = p.id === g.thiefId ? new ThiefBot(map, r, o.thief) : new GuardBot(map, p.id, r, o.guards);
    return { id: p.id, bot, inbox: [] as { at: number; raw: string }[] };
  });

  let speech: Speech[] = [];
  const stats = { byLight: 0, spotted: 0, sightings: 0, coins: 0, hides: 0, bonks: 0, searches: 0, powers: 0, closest: 99, firstSeen: -1, alarmAt: -1, foundInCloset: false };
  let was = false, now = 0, wasHidden = false;
  while (g.phase === "playing") {
    now += STEP;
    for (const b of bots) {
      b.inbox.push({ at: now, raw: JSON.stringify(g.viewFor(b.id)) });
      while (b.inbox.length > 1 && b.inbox[1].at <= now - REACTION) b.inbox.shift();
      if (b.inbox[0].at > now - REACTION) continue;
      const heard = speech.filter((s) => s.at <= now);
      b.bot.think(
        perceive(b.inbox[0].raw, now, heard),
        (cmd) => {
          if (cmd.t === "coin") stats.coins++;
          if (cmd.t === "searchStart") stats.searches++;
          if (cmd.t === "power") stats.powers++;
          if (cmd.t === "bonk" && g.viewFor(b.id).you?.bonkTarget) stats.bonks++;
          g.command(b.id, cmd);
        },
        (s) => speech.push({ ...s, from: b.id, at: now + SPEECH }),
      );
    }
    speech = speech.filter((s) => s.at > now - 10);
    // Mesures de l'arbitre, jamais transmises aux joueurs.
    const t = g.actors.get(g.thiefId!)!;
    const seen = g.thiefVisibleFor > 0;
    if (seen) stats.spotted += STEP;
    if (seen && !was) { stats.sightings++; if (stats.firstSeen < 0) stats.firstSeen = now; }
    was = seen;
    if (o.trace && Math.round(now * 10) % 10 === 0)
      console.log(now.toFixed(0), [...g.actors.values()].map((a) => `${a.role[0]}${a.x.toFixed(1)},${a.y.toFixed(1)}`).join(" "), seen ? "VU" : "", t.running ? "court" : "", t.stealing ? "vole" : "", t.hidden ? "caché" : "", `arts=${g.arts.filter((x) => x.stolen).length}`, g.noises.length ? "bruit" : "", t.path.length);
    if (t.hidden && !wasHidden) stats.hides++;
    wasHidden = t.hidden;
    if (g.alarm && stats.alarmAt < 0) stats.alarmAt = now;
    const smokes = t.smokesLeft, near = [...g.actors.values()].some((a) => a !== t && Math.hypot(a.x - t.x, a.y - t.y) <= CONFIG.catchRange + 0.4);
    g.tick(STEP);
    if ((t.smokesLeft < smokes || g.lastResult?.reason === "caught") && !near && !t.hidden) stats.byLight++;
  }
  stats.foundInCloset = wasHidden && g.lastResult!.reason === "caught";
  return { ...g.lastResult!, ...stats, vault: g.vaultOpened, seconds: now };
}

export { CONFIG };
