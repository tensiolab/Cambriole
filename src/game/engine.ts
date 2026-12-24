// Logique pure du Cambrioleur.
// Aucune dépendance au réseau ni à Cloudflare : on peut la tester, la réutiliser
// sur un autre serveur, ou la porter plus tard vers un autre moteur.

import { Film, FilmEvent, SEEN, THIEF, GUARD } from "./film";
import { MAPS, openVault, parseMap, ParsedMap, Tile } from "./maps";
import { clearLine, findPath, followLine, lineOfSight, nearestWalkable, Point } from "./path";
import { newRecord, podium, PodiumRow, POINTS, Record as ScoreRecord } from "./scores";

export const CONFIG = {
  roundSeconds: 240,
  maxPlayers: 8,
  maxPathPoints: 400,
  minPlayers: 2,
  thiefWalk: 2.2, // cases / seconde
  thiefRun: 4.2,
  guardSpeed: 3.4, // un garde seul ; chaque collègue en plus les ralentit tous
  guardSlowdown: 0.35,
  guardSpeedMin: 1.8,
  stealSeconds: 3,
  stealRange: 1.2,
  catchRange: 0.9,
  lightSeconds: 2, // temps passé dans la lumière d'un garde avant d'être arrêté ; la jauge redescend aussi vite
  noiseInterval: 0.45,
  noiseBlur: 1.5,
  noiseLife: 1.6,
  proximityRange: 1.3, // les gardes « sentent » le voleur tout près, dans toutes les directions
  passiveRange: 2.2,
  passiveHalfAngle: Math.PI / 3,
  flashRange: 7,
  flashHalfAngle: Math.PI / 7,
  flashDuration: 2.5,
  flashCooldown: 7,
  revealLinger: 0.6,
  trailInterval: 0.25,

  artsNeeded: 3, // œuvres à voler pour déclencher l'alarme (la carte en expose davantage)
  artsNeededCrowd: 2, // à partir de crowdPlayers joueurs
  crowdPlayers: 7,
  exitRange: 1.6, // il suffit d'approcher d'une sortie ouverte : zone verte au sol
  openExits: 2, // sorties déverrouillées par l'alarme, tirées au sort

  // Pièce lancée : mêmes ondes qu'une course, pour que les gardes hésitent
  coins: 2,
  coinRange: 10,
  coinDelay: 0.6,
  coinNoises: 4,

  // Placards
  closetRange: 1.2,
  hideMax: 15,
  hideCooldown: 6,
  searchSeconds: 1.5,
  searchEcho: 2.5, // durée d'affichage « placard vide »

  // Talents des gardes
  lockSeconds: 9,
  lockCooldown: 20,
  cameraSeconds: 3,
  cameraRange: 4.5,
  cameraCooldown: 15,
  dogSeconds: 4,
  dogRange: 5,
  dogOldest: 14, // le chien sent les traces âgées de dogFreshest à dogOldest secondes
  dogFreshest: 2,
  dogCooldown: 16,

  guardStartDistance: 9,
  readySeconds: 6, // les gardes découvrent leur talent pendant que le voleur prend de l'avance

  // Fumigène : évite une capture. Plus il y a de gardes, plus le voleur en a.
  smokesPerGuard: 1, // par garde au-delà du premier
  smokesMax: 9,
  smokeSeconds: 3,
  smokeRange: 3,

  // Matraque : assomme un garde de dos, mais le coup montre le voleur à tout le monde
  batonRange: 1.6,
  batonBackAngle: Math.PI, // demi-angle autour du dos du garde : PI = de tous les côtés
  batonSeconds: 5,
  batonCooldown: 25,
  batonReveal: 1.5,
  bonkLife: 1.5,

  // Coffre-fort : plusieurs verrous. Chacun fait du bruit en cédant, et reste ouvert si le voleur s'enfuit.
  vaultLocks: 3,
  vaultLockSeconds: 2,
  vaultRange: 1.8,

  alarmSeconds: 45, // temps restant au plus quand l'alarme sonne
  // Manche d'essai : courte, sans points ni capture, avec des actions qui se rechargent vite
  practiceSeconds: 30,
  practiceCoins: 5,
  practiceRecharge: 4,

  passageCatchRange: 1.2, // un garde ne passe pas dans un passage secret, mais il y tend le bras

  corruptMinPlayers: 5, // à 4, un seul complice fait gagner le voleur presque à coup sûr
};

export type Power = "locksmith" | "camera" | "dog";
const POWERS: Power[] = ["camera", "dog", "locksmith"];

export type Role = "thief" | "guard";
export type Phase = "lobby" | "playing";
export type Winner = "thief" | "guards";
export type EndReason = "escaped" | "caught" | "dawn" | "abandoned";

export interface Player {
  id: string;
  name: string;
  connected: boolean;
  color: number;
}

interface Actor {
  pid: string;
  role: Role;
  x: number; // centre d'une case = x + 0.5
  y: number;
  path: Point[];
  wantsRun: boolean; // bouton « Courir » enfoncé
  running: boolean;
  fx: number; // orientation
  fy: number;
  flashLeft: number;
  flashCd: number;
  stealing: boolean;
  stealProgress: number;
  coinsLeft: number;
  smokesLeft: number;
  stunned: number; // immobile : attente du départ, fumée ou matraque
  knocked: number; // assommé par la matraque
  batonCd: number;
  hidden: boolean;
  hideLeft: number;
  hideCd: number;
  power: Power | null;
  powerLeft: number;
  powerCd: number;
  searching: Tile | null;
  searchProgress: number;
}

interface Noise {
  x: number;
  y: number;
  age: number;
}

export interface RoundResult {
  winner: Winner;
  reason: EndReason;
  thiefName: string;
  stolen: number;
  total: number;
  /** L'œuvre vedette a été volée. */
  star: boolean;
  /** Le butin du coffre-fort a été volé : il suffisait à lui seul. */
  jackpot: boolean;
  mapId: string;
  trail: [number, number][];
  /** Pièces lancées, avec l'indice du point de `trail` correspondant. */
  coins: { x: number; y: number; at: number }[];
  corruptName: string | null;
  /** Points gagnés pendant la manche, par identifiant de joueur. */
  points: { [pid: string]: number };
  /** Rempli quand chacun a joué le voleur : fin de la soirée. */
  podium: PodiumRow[] | null;
}

/** Messages envoyés par un téléphone. */
export type Command =
  /** Trait dessiné au doigt : [x1, y1, x2, y2…]. `more` prolonge le trait précédent. Un seul point = un toucher. */
  | { t: "path"; pts: number[]; more?: boolean }
  | { t: "run"; on: boolean }
  | { t: "stealStart" }
  | { t: "stealStop" }
  | { t: "flash" }
  | { t: "coin"; x: number; y: number }
  | { t: "hide" }
  | { t: "bonk" }
  | { t: "searchStart" }
  | { t: "searchStop" }
  /** Talent du garde. x, y : grille ou caméra visée (inutile pour le chien). */
  | { t: "power"; x?: number; y?: number };

export const COMMANDS: Command["t"][] = [
  "path", "run", "stealStart", "stealStop", "flash", "coin", "hide", "bonk", "searchStart", "searchStop", "power",
];

export class Game {
  phase: Phase = "lobby";
  players: Player[] = [];
  hostId: string | null = null;
  round = 0;
  lastResult: RoundResult | null = null;

  map: ParsedMap | null = null;
  actors = new Map<string, Actor>();
  arts: { x: number; y: number; stolen: boolean }[] = [];
  noises: Noise[] = [];
  timeLeft = 0;
  thiefId: string | null = null;
  thiefVisibleFor = 0;
  /** Secondes passées par le voleur dans la lumière des gardes. */
  litFor = 0;
  alarm = false;
  openExits: Tile[] = [];
  /** Numéro de l'œuvre vedette, qui rapporte le double. */
  star = 0;
  /** Verrous déjà ouverts sur la porte du coffre-fort. */
  vaultOpened = 0;
  /** Manche d'essai : on découvre les boutons, rien ne compte. */
  practice = false;
  /** Enregistrement de la dernière vraie manche, pour la reconstitution à la télé. */
  film: Film | null = null;
  private savedRecords: Map<string, ScoreRecord> | null = null;
  private needed = CONFIG.artsNeeded;
  /** Carte choisie par l'hôte, ou null pour la tirer au sort. */
  mapChoice: string | null = null;
  corruptEnabled = false;
  corruptId: string | null = null;
  records = new Map<string, ScoreRecord>();
  private eveningOver = false;
  private locks: { x: number; y: number; left: number }[] = [];
  private activeCams: { x: number; y: number; left: number }[] = [];
  private smokes: { x: number; y: number; left: number }[] = [];
  private bonks: Noise[] = [];
  private searched: { x: number; y: number; age: number }[] = [];
  private flying: { x: number; y: number; delay: number; rings: number }[] = [];
  private footprints: { x: number; y: number; age: number }[] = [];
  private thrown: RoundResult["coins"] = [];
  private noiseTimer = 0;
  private trailTimer = 0;
  private trail: [number, number][] = [];
  private nextColor = 0;

  constructor(private rng: () => number = Math.random) {}

  // ---------- Lobby ----------

  join(pid: string, rawName: string): Player | null {
    const name = (rawName || "").trim().slice(0, 16) || "Joueur";
    const existing = this.players.find((p) => p.id === pid);
    if (existing) {
      existing.connected = true;
      existing.name = name;
      if (!this.hostId || !this.isConnected(this.hostId)) this.hostId = pid;
      return existing;
    }
    if (this.players.length >= CONFIG.maxPlayers) return null;
    const p: Player = { id: pid, name, connected: true, color: this.nextColor++ % 8 };
    this.players.push(p);
    if (!this.hostId || !this.isConnected(this.hostId)) this.hostId = pid;
    return p;
  }

  disconnect(pid: string) {
    const p = this.players.find((q) => q.id === pid);
    if (!p) return;
    p.connected = false;
    // Dans le lobby, un joueur parti est retiré ; en partie, on garde sa place pour qu'il revienne.
    if (this.phase === "lobby") this.players = this.players.filter((q) => q.id !== pid);
    if (this.hostId === pid) this.hostId = this.players.find((q) => q.connected)?.id ?? null;
    if (this.phase === "playing" && !this.players.some((q) => q.connected)) {
      this.end("guards", "abandoned");
    }
  }

  private isConnected(pid: string) {
    return this.players.some((p) => p.id === pid && p.connected);
  }

  connectedPlayers() {
    return this.players.filter((p) => p.connected);
  }

  canStart() {
    return this.phase === "lobby" && this.connectedPlayers().length >= CONFIG.minPlayers;
  }

  /** Le prochain voleur, à tour de rôle. */
  nextThief(): Player | null {
    // Celui qui l'a le moins été, dans l'ordre d'arrivée ; une nouvelle soirée repart de zéro.
    const turns = (p: Player) => (this.eveningOver ? 0 : this.records.get(p.id)?.thiefTurns ?? 0);
    return this.connectedPlayers().reduce<Player | null>((b, p) => (!b || turns(p) < turns(b) ? p : b), null);
  }

  /** L'hôte choisit le prochain lieu ; tout autre identifiant veut dire « au hasard ». */
  setMap(byPid: string, id: string | null): boolean {
    if (byPid !== this.hostId || this.phase !== "lobby") return false;
    this.mapChoice = MAPS.find((m) => m.id === id)?.id ?? null;
    return true;
  }

  /** L'hôte active ou non le garde corrompu. */
  setCorrupt(byPid: string, on: boolean): boolean {
    if (byPid !== this.hostId || this.phase !== "lobby") return false;
    this.corruptEnabled = on;
    return true;
  }

  private record(pid: string): ScoreRecord {
    let r = this.records.get(pid);
    const name = this.players.find((p) => p.id === pid)?.name;
    if (!r) this.records.set(pid, (r = newRecord(name ?? "?")));
    if (name) r.name = name;
    return r;
  }

  start(byPid: string, practice = false): boolean {
    if (byPid !== this.hostId || !this.canStart()) return false;
    const ps = this.connectedPlayers();
    const thief = this.nextThief()!;
    const def = MAPS.find((m) => m.id === this.mapChoice) ?? MAPS[Math.floor(this.rng() * MAPS.length)];
    const map = parseMap(def);

    this.practice = practice;
    this.savedRecords = practice ? structuredClone(this.records) : null;
    if (this.eveningOver && !practice) {
      this.records.clear();
      this.eveningOver = false;
    }
    for (const p of ps) this.record(p.id);

    this.map = map;
    this.vaultOpened = 0;
    this.thiefId = thief.id;
    this.alarm = false;
    this.openExits = [];
    this.needed = ps.length >= CONFIG.crowdPlayers ? CONFIG.artsNeededCrowd : CONFIG.artsNeeded;
    this.locks = [];
    this.activeCams = [];
    this.searched = [];
    this.smokes = [];
    this.bonks = [];
    this.flying = [];
    this.footprints = [];
    this.thrown = [];
    this.arts = map.arts.map((a) => ({ x: a.x, y: a.y, stolen: false }));
    this.noises = [];
    this.timeLeft = practice ? CONFIG.practiceSeconds : CONFIG.roundSeconds;
    this.thiefVisibleFor = 0;
    this.litFor = 0;
    this.noiseTimer = 0;
    this.trailTimer = 0;
    this.trail = [];
    this.actors.clear();

    // Le voleur part d'un endroit tiré au sort, et les gardes proches de lui partent d'ailleurs.
    const thiefSpawn = map.thiefSpawns[Math.floor(this.rng() * map.thiefSpawns.length)];
    const away = map.guardSpawns.filter((s) => Math.hypot(s.x - thiefSpawn.x, s.y - thiefSpawn.y) > CONFIG.guardStartDistance);
    let g = 0;
    for (const p of ps) {
      const role: Role = p.id === thief.id ? "thief" : "guard";
      const spawn = role === "thief" ? thiefSpawn : away[g % away.length];
      const power = role === "guard" ? POWERS[(this.round + g++) % POWERS.length] : null;
      this.actors.set(p.id, {
        pid: p.id,
        role,
        x: spawn.x + 0.5,
        y: spawn.y + 0.5,
        path: [],
        wantsRun: false,
        running: false,
        fx: 0,
        fy: 1,
        flashLeft: 0,
        flashCd: 0,
        stealing: false,
        stealProgress: 0,
        coinsLeft: role === "thief" ? (practice ? CONFIG.practiceCoins : CONFIG.coins) : 0,
        smokesLeft: role === "thief" ? this.smokesFor(ps.length - 1) : 0,
        stunned: role === "guard" && !practice ? CONFIG.readySeconds : 0,
        knocked: 0,
        batonCd: 0,
        hidden: false,
        hideLeft: 0,
        hideCd: 0,
        power,
        powerLeft: 0,
        powerCd: 0,
        searching: null,
        searchProgress: 0,
      });
    }
    const guards = ps.filter((p) => p.id !== thief.id);
    this.corruptId =
      !practice && this.corruptEnabled && ps.length >= CONFIG.corruptMinPlayers
        ? guards[Math.floor(this.rng() * guards.length)].id
        : null;
    // Avec un complice, le voleur affronte un garde de moins : il a moins de fumigènes.
    if (this.corruptId) this.actors.get(thief.id)!.smokesLeft = this.smokesFor(guards.length - 1);
    // L'œuvre vedette : celle du coffre-fort s'il y en a un, sinon au hasard
    const locked = map.vault ? map.arts.findIndex((a) => !findPath(map, thiefSpawn, a)) : -1;
    this.star = locked >= 0 ? locked : Math.floor(this.rng() * this.arts.length);
    this.film = {
      step: CONFIG.trailInterval,
      guards: guards.map((p) => ({ id: p.id, name: p.name, color: p.color, power: this.actors.get(p.id)!.power, ally: p.id === this.corruptId })),
      frames: [],
      events: [],
    };
    this.phase = "playing";
    return true;
  }

  // ---------- Commandes ----------

  command(pid: string, cmd: Command) {
    if (this.phase !== "playing" || !this.map) return;
    const a = this.actors.get(pid);
    if (!a) return;

    // Assommé ou dans la fumée, un garde ne peut que préparer son trajet.
    if (a.stunned > 0 && cmd.t !== "path") return;

    switch (cmd.t) {
      case "path": {
        if (!Array.isArray(cmd.pts) || cmd.pts.length > 100 || !cmd.pts.every(Number.isFinite)) return;
        const pts: Point[] = [];
        for (let i = 0; i + 1 < cmd.pts.length; i += 2) pts.push({ x: cmd.pts[i], y: cmd.pts[i + 1] });
        if (!pts.length) return;
        const kept = cmd.more ? a.path : [];
        if (kept.length > CONFIG.maxPathPoints) return;
        const from = kept[kept.length - 1] ?? { x: a.x, y: a.y };
        a.path = [...kept, ...followLine(this.map, from, pts, this.gatesFor(a))];
        this.leaveCloset(a);
        a.searching = null;
        this.cancelSteal(a);
        break;
      }
      case "run":
        a.wantsRun = a.role === "thief" && !!cmd.on;
        break;
      case "stealStart": {
        if (a.role !== "thief" || a.hidden || a.stealing || !(this.artInReach(a) || this.vaultInReach(a))) return;
        a.path = [];
        a.stealing = true;
        a.stealProgress = 0;
        break;
      }
      case "stealStop":
        this.cancelSteal(a);
        break;
      case "flash": {
        if (a.role !== "guard" || a.flashCd > 0) return;
        a.flashLeft = CONFIG.flashDuration;
        a.flashCd = CONFIG.flashCooldown;
        break;
      }
      case "coin": {
        if (a.role !== "thief" || a.coinsLeft <= 0) return;
        if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return;
        const target = nearestWalkable(this.map, { x: Math.floor(cmd.x), y: Math.floor(cmd.y) });
        if (!target || Math.hypot(target.x + 0.5 - a.x, target.y + 0.5 - a.y) > CONFIG.coinRange) return;
        a.coinsLeft--;
        this.record(pid).coins++;
        this.flying.push({ x: target.x + 0.5, y: target.y + 0.5, delay: CONFIG.coinDelay, rings: CONFIG.coinNoises });
        this.thrown.push({ x: target.x + 0.5, y: target.y + 0.5, at: this.trail.length });
        this.shoot("coin", target.x + 0.5, target.y + 0.5);
        break;
      }
      case "hide": {
        if (a.role !== "thief") return;
        if (a.hidden) return this.leaveCloset(a);
        const c = this.closetInReach(a);
        if (!c || a.hideCd > 0) return;
        a.x = c.x + 0.5;
        a.y = c.y + 0.5;
        a.path = [];
        this.cancelSteal(a);
        a.hidden = true;
        a.hideLeft = CONFIG.hideMax;
        break;
      }
      case "bonk": {
        const g = this.bonkTarget(a);
        if (!g) return;
        this.cancelSteal(a);
        a.batonCd = CONFIG.batonCooldown;
        g.stunned = g.knocked = CONFIG.batonSeconds;
        g.path = [];
        g.searching = null;
        g.flashLeft = 0;
        g.powerLeft = 0;
        this.bonks.push({ x: g.x, y: g.y, age: 0 });
        this.shoot("bonk", g.x, g.y, g.pid);
        this.thiefVisibleFor = CONFIG.batonReveal;
        break;
      }
      case "searchStart": {
        const c = a.role === "guard" ? this.closetInReach(a) : undefined;
        if (!c) return;
        a.path = [];
        a.searching = c;
        a.searchProgress = 0;
        break;
      }
      case "searchStop":
        a.searching = null;
        break;
      case "power":
        this.usePower(a, cmd.x, cmd.y);
        break;
    }
  }

  private usePower(a: Actor, x?: number, y?: number) {
    if (!a.power || a.powerCd > 0) return;
    if (a.power === "dog") {
      a.powerLeft = CONFIG.dogSeconds;
      a.powerCd = CONFIG.dogCooldown;
      return;
    }
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return;
    // Le doigt est imprécis : on prend l'objet le plus proche du toucher.
    const among = a.power === "camera" ? this.map!.cameras : this.map!.doors;
    const near = among
      .map((o) => ({ o, d: Math.hypot(o.x + 0.5 - x, o.y + 0.5 - y) }))
      .sort((p, q) => p.d - q.d)[0];
    if (!near || near.d > 2.5) return;
    const spot = { x: near.o.x, y: near.o.y };
    if (a.power === "camera") {
      this.activeCams.push({ ...spot, left: CONFIG.cameraSeconds });
      a.powerCd = CONFIG.cameraCooldown;
      this.shoot("camera", spot.x, spot.y);
      return;
    }
    this.locks.push({ ...spot, left: CONFIG.lockSeconds });
    a.powerCd = CONFIG.lockCooldown;
    this.shoot("lock", spot.x, spot.y);
    // Le trait déjà dessiné par le voleur s'arrête devant la grille.
    const thief = this.thiefId ? this.actors.get(this.thiefId) : undefined;
    if (!thief) return;
    let from: Point = thief;
    const cut = thief.path.findIndex((p) => {
      const ok = clearLine(this.map!, from, p, this.gatesFor(thief));
      from = p;
      return !ok;
    });
    if (cut >= 0) thief.path = thief.path.slice(0, cut);
  }

  /** Cases interdites à cet acteur : les passages secrets pour un garde, les grilles fermées pour le voleur. */
  private gatesFor(a: Actor) {
    if (a.role === "guard") return (x: number, y: number) => this.inPassage(x, y);
    if (!this.locks.length) return undefined;
    return (x: number, y: number) => this.locks.some((l) => l.x === x && l.y === y);
  }

  private inPassage(x: number, y: number) {
    return this.map!.passages.some((p) => p.x === Math.floor(x) && p.y === Math.floor(y));
  }

  /** Note un moment fort pour la reconstitution. */
  private shoot(k: FilmEvent["k"], x: number, y: number, who?: string) {
    this.film?.events.push({ k, at: this.film.frames.length, x, y, ...(who ? { who } : {}) });
  }

  /** Une image de la reconstitution : où est chacun, et ce qu'il fait. */
  private frame(thief: Actor) {
    const r = (v: number) => Math.round(v * 100) / 100;
    const f = [r(thief.x), r(thief.y), (thief.hidden ? THIEF.hidden : 0) | (this.thiefVisibleFor > 0 ? SEEN : 0) | (thief.stealing ? THIEF.stealing : 0)];
    for (const g of this.film!.guards) {
      const a = this.actors.get(g.id)!;
      f.push(r(a.x), r(a.y), (a.stunned > 0 ? GUARD.stunned : 0) | (a.knocked > 0 ? GUARD.knocked : 0) | (a.flashLeft > 0 ? GUARD.flash : 0));
    }
    this.film!.frames.push(f);
  }

  smokesFor(guards: number) {
    return Math.min(CONFIG.smokesMax, Math.floor((guards - 1) * CONFIG.smokesPerGuard));
  }

  /** Un garde met la main sur le voleur : capture, ou fumigène s'il en reste. Renvoie vrai si la manche est finie. */
  private grab(thief: Actor, by: Actor): boolean {
    if (thief.smokesLeft <= 0 && !this.practice) {
      this.end("guards", "caught", by.pid);
      return true;
    }
    thief.smokesLeft = Math.max(0, thief.smokesLeft - 1);
    this.shoot("smoke", thief.x, thief.y, by.pid);
    this.smokes.push({ x: thief.x, y: thief.y, left: CONFIG.smokeSeconds });
    this.thiefVisibleFor = 0;
    this.litFor = 0;
    this.cancelSteal(thief);
    if (thief.hidden) this.leaveCloset(thief);
    for (const g of this.actors.values()) {
      if (g.role !== "guard" || (g !== by && Math.hypot(g.x - thief.x, g.y - thief.y) > CONFIG.smokeRange)) continue;
      g.stunned = CONFIG.smokeSeconds;
      g.searching = null;
      g.flashLeft = 0;
    }
    return false;
  }

  /** Le garde le plus proche à portée de matraque, s'il tourne le dos au voleur. */
  private bonkTarget(a: Actor): Actor | undefined {
    if (a.role !== "thief" || a.hidden || a.batonCd > 0) return undefined;
    let best: Actor | undefined;
    let bestD = CONFIG.batonRange;
    for (const g of this.actors.values()) {
      if (g.role !== "guard" || g.stunned > 0) continue;
      const dx = a.x - g.x;
      const dy = a.y - g.y;
      const d = Math.hypot(dx, dy);
      const fromBehind = -(dx * g.fx + dy * g.fy) >= d * Math.cos(CONFIG.batonBackAngle) - 1e-9;
      if (d > bestD || !fromBehind || !lineOfSight(this.map!, a.x, a.y, g.x, g.y)) continue;
      best = g;
      bestD = d;
    }
    return best;
  }

  private leaveCloset(a: Actor) {
    if (!a.hidden) return;
    a.hidden = false;
    a.hideCd = CONFIG.hideCooldown;
  }

  private closetInReach(a: Actor) {
    return this.map!.closets.find((c) => Math.hypot(c.x + 0.5 - a.x, c.y + 0.5 - a.y) <= CONFIG.closetRange);
  }

  private cancelSteal(a: Actor) {
    a.stealing = false;
    a.stealProgress = 0;
  }

  private artInReach(a: Actor) {
    if (this.alarm) return undefined;
    return this.arts.find((art) => !art.stolen && Math.hypot(art.x + 0.5 - a.x, art.y + 0.5 - a.y) <= CONFIG.stealRange);
  }

  /** La porte du coffre est à portée de main, et il reste des verrous. */
  private vaultInReach(a: Actor) {
    const v = this.map!.vault;
    if (!v || this.alarm || this.vaultOpened >= CONFIG.vaultLocks) return false;
    const below = a.y - (v.y + v.h);
    return below > 0 && Math.hypot(v.x + 0.5 - a.x, below) <= CONFIG.vaultRange;
  }

  /** Le voleur garde le doigt appuyé devant la porte : un verrou après l'autre. */
  private crackVault(thief: Actor, dt: number) {
    thief.stealProgress += dt;
    if (thief.stealProgress < CONFIG.vaultLockSeconds) return;
    const v = this.map!.vault!;
    thief.stealProgress = 0;
    this.vaultOpened++;
    this.shoot("vault", v.x + 0.5, v.y + v.h);
    if (this.vaultOpened < CONFIG.vaultLocks) return;
    this.cancelSteal(thief);
    this.map = openVault(this.map!);
  }

  private face(a: Actor, dx: number, dy: number) {
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
      a.fx = dx / d;
      a.fy = dy / d;
    }
  }

  // ---------- Simulation ----------

  tick(dt: number) {
    if (this.phase !== "playing" || !this.map) return;
    this.timeLeft -= dt;
    const recharge = dt * (this.practice ? CONFIG.practiceRecharge : 1);

    for (const a of this.actors.values()) {
      a.stunned = Math.max(0, a.stunned - dt);
      a.knocked = Math.max(0, a.knocked - dt);
      a.batonCd = Math.max(0, a.batonCd - recharge);
      const walked = a.stunned > 0 ? 0 : this.moveActor(a, dt);
      if (a.role === "guard") this.record(a.pid).walked += walked;
      a.powerLeft = Math.max(0, a.powerLeft - dt);
      a.powerCd = Math.max(0, a.powerCd - recharge);
      a.hideCd = Math.max(0, a.hideCd - recharge);
      if (a.hidden && (a.hideLeft -= dt) <= 0) this.leaveCloset(a);
      a.flashLeft = Math.max(0, a.flashLeft - dt);
      a.flashCd = Math.max(0, a.flashCd - recharge);
    }

    const thief = this.thiefId ? this.actors.get(this.thiefId) : undefined;
    if (!thief) return this.end("guards", "abandoned");

    // Vol en cours
    if (thief.stealing) {
      const art = this.artInReach(thief);
      if (!art && this.vaultInReach(thief)) this.crackVault(thief, dt);
      else if (!art) this.cancelSteal(thief);
      else {
        thief.stealProgress += dt;
        if (thief.stealProgress >= CONFIG.stealSeconds) {
          art.stolen = true;
          this.shoot("steal", art.x + 0.5, art.y + 0.5);
          this.record(thief.pid).stolen++;
          this.cancelSteal(thief);
          if (this.jackpot() || this.arts.filter((x) => x.stolen).length >= this.artsNeeded()) {
            this.alarm = true;
            this.shoot("alarm", thief.x, thief.y);
            const exits = [...this.map.exits];
            while (exits.length > CONFIG.openExits) exits.splice(Math.floor(this.rng() * exits.length), 1);
            this.openExits = exits;
            this.timeLeft = Math.min(this.timeLeft, CONFIG.alarmSeconds);
          }
        }
      }
    }

    // Bruit de course (flou, pour que les gardes devinent sans savoir). L'alarme couvre les pas.
    if (thief.running && thief.path.length > 0) {
      this.record(thief.pid).noisy += dt;
      this.noiseTimer -= dt;
      if (this.noiseTimer <= 0) {
        this.noiseTimer = CONFIG.noiseInterval;
        if (!this.alarm) this.makeNoise(thief.x, thief.y);
      }
    } else {
      this.noiseTimer = 0;
    }
    for (const c of this.flying) {
      c.delay -= dt;
      if (c.delay <= 0) {
        c.delay += CONFIG.noiseInterval;
        c.rings--;
        if (!this.alarm) this.makeNoise(c.x, c.y);
      }
    }
    this.flying = this.flying.filter((c) => c.rings > 0);
    this.locks = this.locks.filter((l) => (l.left -= dt) > 0);
    this.activeCams = this.activeCams.filter((c) => (c.left -= dt) > 0);
    this.smokes = this.smokes.filter((c) => (c.left -= dt) > 0);
    this.searched = this.searched.filter((c) => (c.age += dt) < CONFIG.searchEcho);
    this.bonks = this.bonks.filter((b) => (b.age += dt) < CONFIG.bonkLife);
    for (const n of this.noises) n.age += dt;
    this.noises = this.noises.filter((n) => n.age < CONFIG.noiseLife);

    // Trace pour le replay
    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer = CONFIG.trailInterval;
      this.trail.push([Math.round(thief.x * 100) / 100, Math.round(thief.y * 100) / 100]);
      this.frame(thief);
    }
    const lastStep = this.footprints[this.footprints.length - 1];
    if (!lastStep || Math.hypot(lastStep.x - thief.x, lastStep.y - thief.y) >= 0.7) {
      this.footprints.push({ x: thief.x, y: thief.y, age: 0 });
    }
    this.footprints = this.footprints.filter((f) => (f.age += dt) <= CONFIG.dogOldest);

    // Vision des gardes et capture
    let seen = false;
    let lighter: Actor | undefined; // le garde qui éclaire le voleur, le plus proche s'ils sont plusieurs
    let lighterD = Infinity;
    const reach = this.inPassage(thief.x, thief.y) ? CONFIG.passageCatchRange : CONFIG.catchRange;
    for (const g of this.actors.values()) {
      if (g.role !== "guard") continue;
      const d = Math.hypot(thief.x - g.x, thief.y - g.y);
      const rec = this.record(g.pid);
      rec.guardTime += dt;
      rec.farSum += d * dt;
      const honest = g.pid !== this.corruptId;
      if (g.searching) {
        g.searchProgress += dt;
        if (g.searchProgress >= CONFIG.searchSeconds) {
          const c = g.searching;
          g.searching = null;
          // Un garde corrompu qui trouve le voleur annonce un placard vide.
          if (honest && thief.hidden && Math.floor(thief.x) === c.x && Math.floor(thief.y) === c.y) {
            if (this.grab(thief, g)) return;
            seen = false;
            lighter = undefined;
            break;
          }
          rec.emptySearches++;
          this.searched.push({ ...c, age: 0 });
          this.shoot("empty", c.x + 0.5, c.y + 0.5, g.pid);
        }
      }
      if (thief.hidden || !honest || g.stunned > 0) continue;
      if (d <= reach) {
        if (this.grab(thief, g)) return;
        seen = false;
        lighter = undefined;
        break;
      }
      if (this.sees(g, thief)) seen = true;
      if (d < lighterD && this.lights(g, thief)) {
        lighter = g;
        lighterD = d;
      }
    }
    const inSmoke = this.smokes.some((c) => Math.hypot(c.x - thief.x, c.y - thief.y) < 1.5);
    if (lighter && !inSmoke) {
      this.litFor += dt;
      if (this.litFor >= CONFIG.lightSeconds - 1e-9) {
        if (this.grab(thief, lighter)) return;
        seen = false;
      }
    } else this.litFor = Math.max(0, this.litFor - dt);
    if (!thief.hidden && !inSmoke && this.activeCams.some((c) => this.cameraSees(c, thief))) seen = true;
    this.thiefVisibleFor = Math.max(seen ? CONFIG.revealLinger : 0, this.thiefVisibleFor - dt);

    // Évasion
    if (this.alarm && this.openExits.some((e) => this.atExit(e, thief))) {
      return this.end("thief", "escaped");
    }

    if (this.timeLeft <= 0) return this.end("guards", "dawn");
  }

  private atExit(e: Tile, t: Actor) {
    const x = e.x + 0.5;
    const y = e.y + 0.5;
    return Math.hypot(x - t.x, y - t.y) <= CONFIG.exitRange && lineOfSight(this.map!, t.x, t.y, x, y);
  }

  /** Équilibre : plus les gardes sont nombreux, plus ils marchent lentement. */
  guardSpeed() {
    return Math.max(CONFIG.guardSpeedMin, CONFIG.guardSpeed - CONFIG.guardSlowdown * (this.actors.size - 2));
  }

  artsNeeded() {
    return Math.min(this.needed, this.arts.length);
  }

  /** Le gros coup : ce que garde le coffre-fort remplit à lui seul l'objectif du voleur. */
  private jackpot() {
    return !!this.map?.vault && !!this.arts[this.star]?.stolen;
  }

  private makeNoise(x: number, y: number) {
    const ang = this.rng() * Math.PI * 2;
    const r = Math.sqrt(this.rng()) * CONFIG.noiseBlur;
    this.noises.push({ x: x + Math.cos(ang) * r, y: y + Math.sin(ang) * r, age: 0 });
  }

  private cameraSees(c: Tile, t: Actor) {
    const x = c.x + 0.5;
    const y = c.y + 0.5;
    return Math.hypot(t.x - x, t.y - y) <= CONFIG.cameraRange && lineOfSight(this.map!, x, y, t.x, t.y);
  }

  /** Avance un acteur et renvoie la distance parcourue. */
  private moveActor(a: Actor, dt: number): number {
    a.running = a.wantsRun && a.path.length > 0;
    const total = dt * (a.role === "thief" ? (a.running ? CONFIG.thiefRun : CONFIG.thiefWalk) : this.guardSpeed());
    let budget = total;
    while (budget > 0 && a.path.length) {
      const next = a.path[0];
      const dx = next.x - a.x;
      const dy = next.y - a.y;
      const d = Math.hypot(dx, dy);
      this.face(a, dx, dy);
      if (d <= budget) {
        a.x = next.x;
        a.y = next.y;
        budget -= d;
        a.path.shift();
      } else {
        a.x += (dx / d) * budget;
        a.y += (dy / d) * budget;
        budget = 0;
      }
    }
    if (a.path.length === 0) a.running = false;
    return total - budget;
  }

  sees(g: Actor, t: Actor): boolean {
    if (!this.map) return false;
    if (Math.hypot(t.x - g.x, t.y - g.y) <= CONFIG.proximityRange && lineOfSight(this.map, g.x, g.y, t.x, t.y)) return true;
    return this.lights(g, t);
  }

  /** Le voleur est dans la lumière de ce garde : son halo, ou sa lampe allumée. */
  private lights(g: Actor, t: Actor): boolean {
    const dx = t.x - g.x;
    const dy = t.y - g.y;
    const d = Math.hypot(dx, dy);
    if (d > CONFIG.flashRange || !lineOfSight(this.map!, g.x, g.y, t.x, t.y)) return false;
    const ang = Math.acos(Math.max(-1, Math.min(1, (dx * g.fx + dy * g.fy) / (d || 1))));
    if (d <= CONFIG.passiveRange && ang <= CONFIG.passiveHalfAngle) return true;
    if (g.flashLeft > 0 && d <= CONFIG.flashRange && ang <= CONFIG.flashHalfAngle) return true;
    return false;
  }

  private award(winner: Winner, reason: EndReason, catcher?: string) {
    const points: { [pid: string]: number } = {};
    if (reason === "abandoned" || this.practice) return points;
    for (const a of this.actors.values()) {
      let n = 0;
      if (a.role === "thief") {
        n = this.arts.filter((x) => x.stolen).length * POINTS.art + (this.arts[this.star].stolen ? POINTS.star : 0) + (winner === "thief" ? POINTS.escape : 0);
        const r = this.record(a.pid);
        r.thiefTurns++;
        if (winner === "thief") r.escapes++;
      } else if (a.pid === this.corruptId) {
        n = winner === "thief" ? POINTS.corrupt : 0;
      } else if (winner === "guards") {
        n = reason === "dawn" ? POINTS.dawn : POINTS.caught + (a.pid === catcher ? POINTS.catcher : 0);
        if (a.pid === catcher) this.record(a.pid).catches++;
      }
      points[a.pid] = n;
      this.record(a.pid).score += n;
    }
    return points;
  }

  private end(winner: Winner, reason: EndReason, catcher?: string) {
    if (this.practice) {
      // L'essai ne laisse aucune trace : ni score, ni tour de voleur, ni reconstitution.
      this.records = this.savedRecords!;
      this.film = null;
      return this.backToLobby();
    }
    const last = this.thiefId ? this.actors.get(this.thiefId) : undefined;
    if (last) this.frame(last);
    const thief = this.players.find((p) => p.id === this.thiefId);
    const points = this.award(winner, reason, catcher);
    const present = this.connectedPlayers();
    this.eveningOver = present.length > 0 && present.every((p) => (this.records.get(p.id)?.thiefTurns ?? 0) > 0);
    this.lastResult = {
      winner,
      reason,
      thiefName: thief?.name ?? "?",
      stolen: this.arts.filter((a) => a.stolen).length,
      total: this.artsNeeded(),
      star: !!this.arts[this.star]?.stolen,
      jackpot: this.jackpot(),
      mapId: this.map?.id ?? "",
      trail: this.trail,
      coins: this.thrown,
      corruptName: this.players.find((p) => p.id === this.corruptId)?.name ?? null,
      points,
      podium: this.eveningOver ? podium(this.records) : null,
    };
    this.round++;
    this.backToLobby();
  }

  private backToLobby() {
    this.phase = "lobby";
    this.actors.clear();
    // Les joueurs partis pendant la manche quittent la salle.
    this.players = this.players.filter((p) => p.connected);
    if (!this.hostId || !this.isConnected(this.hostId)) this.hostId = this.players[0]?.id ?? null;
  }

  // ---------- Vues (ce que chaque écran a le droit de voir) ----------

  mapInfo() {
    if (!this.map) return null;
    const { id, name, w, h, rows, doors, closets, cameras, passages, vault, note } = this.map;
    return { id, name, note, w, h, rows, doors, closets, cameras, passages, vault: vault && { ...vault, locks: CONFIG.vaultLocks } };
  }

  lobbyView(code: string) {
    return {
      t: "lobby" as const,
      code,
      hostId: this.hostId,
      canStart: this.canStart(),
      nextThief: this.nextThief()?.name ?? null,
      players: this.players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, color: p.color, score: this.records.get(p.id)?.score ?? 0 })),
      maps: MAPS.map((m) => ({ id: m.id, name: m.name })),
      mapChoice: this.mapChoice,
      corrupt: { on: this.corruptEnabled, minPlayers: CONFIG.corruptMinPlayers },
      lastResult: this.lastResult,
    };
  }

  /** Vue publique : télé et gardes. Le voleur n'y figure que s'il est repéré. */
  publicState() {
    const thief = this.thiefId ? this.actors.get(this.thiefId) : undefined;
    // À l'essai, tout le monde voit le voleur : on apprend ensemble.
    const visible = !!thief && (this.practice || this.thiefVisibleFor > 0);
    return {
      t: "state" as const,
      timeLeft: Math.max(0, Math.ceil(this.timeLeft)),
      arts: this.arts,
      star: this.star,
      vault: this.map?.vault ? { opened: this.vaultOpened, locks: CONFIG.vaultLocks } : null,
      practice: this.practice,
      artsNeeded: this.artsNeeded(),
      exitOpen: this.alarm,
      alarm: this.alarm,
      openExits: this.openExits,
      locks: this.locks.map((l) => ({ x: l.x, y: l.y, left: l.left })),
      cams: this.activeCams.map((c) => ({ x: c.x, y: c.y })),
      searched: this.searched.map((c) => ({ x: c.x, y: c.y })),
      footprints: this.scentedFootprints(),
      smokes: this.smokes.map((c) => ({ x: c.x, y: c.y, left: c.left })),
      bonks: this.bonks.map((b) => ({ x: b.x, y: b.y, age: b.age })),
      noises: this.noises.map((n) => ({ x: n.x, y: n.y, age: n.age })),
      guards: [...this.actors.values()]
        .filter((a) => a.role === "guard")
        .map((a) => ({
          id: a.pid,
          color: this.players.find((p) => p.id === a.pid)?.color ?? 0,
          name: this.players.find((p) => p.id === a.pid)?.name ?? "",
          x: a.x,
          y: a.y,
          fx: a.fx,
          fy: a.fy,
          flash: a.flashLeft > 0,
          power: a.power,
          stunned: a.stunned > 0,
          knocked: a.knocked > 0,
          sniffing: a.power === "dog" && a.powerLeft > 0,
          searching: a.searching ? { ...a.searching, progress: a.searchProgress / CONFIG.searchSeconds } : null,
        })),
      thief: visible && thief ? { x: thief.x, y: thief.y, ...this.thiefGauges(thief) } : null,
    };
  }

  /** Vol ou verrou en cours, de 0 à 1. */
  private holdProgress(a: Actor) {
    return a.stealProgress / (this.artInReach(a) ? CONFIG.stealSeconds : CONFIG.vaultLockSeconds);
  }

  /** Minuteurs au-dessus du voleur, de 0 à 1 : envoyés seulement à qui le voit déjà. */
  private thiefGauges(thief: Actor) {
    return { lit: Math.min(1, this.litFor / CONFIG.lightSeconds), steal: this.holdProgress(thief) };
  }

  /** Traces que les chiens flairent en ce moment : un peu anciennes, jamais la position actuelle. */
  private scentedFootprints() {
    const dogs = [...this.actors.values()].filter((a) => a.power === "dog" && a.powerLeft > 0);
    return this.footprints
      .filter((f) => f.age >= CONFIG.dogFreshest && dogs.some((d) => Math.hypot(d.x - f.x, d.y - f.y) <= CONFIG.dogRange))
      .map((f) => ({ x: f.x, y: f.y, age: f.age }));
  }

  /** Vue d'un téléphone. Le voleur voit tout ; un garde voit la vue publique. */
  viewFor(pid: string) {
    const base = this.publicState();
    const a = this.actors.get(pid);
    if (!a) return { ...base, you: null };
    const you = {
      role: a.role,
      flashCd: Math.ceil(a.flashCd),
      flashLeft: a.flashLeft,
      stealing: a.stealing,
      stealProgress: this.holdProgress(a),
      canSteal: a.role === "thief" && !!this.artInReach(a),
      canCrack: a.role === "thief" && !a.hidden && !this.artInReach(a) && this.vaultInReach(a),
      running: a.wantsRun,
      path: a.path.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]),
      spotted: a.role === "thief" && this.thiefVisibleFor > 0,
      coins: a.coinsLeft,
      smokes: a.smokesLeft,
      stunned: Math.ceil(a.stunned),
      knocked: a.knocked > 0,
      batonCd: Math.ceil(a.batonCd),
      bonkTarget: this.bonkTarget(a)?.pid ?? null,
      hidden: a.hidden,
      hideLeft: Math.ceil(a.hideLeft),
      canHide: a.role === "thief" && !a.hidden && a.hideCd <= 0 && !!this.closetInReach(a),
      canSearch: a.role === "guard" && !!this.closetInReach(a),
      searchProgress: a.searching ? a.searchProgress / CONFIG.searchSeconds : 0,
      power: a.power,
      powerCd: Math.ceil(a.powerCd),
      corrupt: pid === this.corruptId,
      // Le voleur connaît son complice, et le complice voit le voleur.
      accomplice: a.role === "thief" ? this.players.find((p) => p.id === this.corruptId)?.name ?? null : null,
    };
    const thief = this.thiefId ? this.actors.get(this.thiefId) : undefined;
    if (thief && (a.role === "thief" || pid === this.corruptId)) return { ...base, thief: { x: thief.x, y: thief.y, ...this.thiefGauges(thief) }, you };
    return { ...base, you };
  }

  startInfo() {
    const thief = this.players.find((p) => p.id === this.thiefId);
    return {
      t: "start" as const,
      practice: this.practice,
      map: this.mapInfo(),
      thiefId: this.thiefId,
      thiefName: thief?.name ?? "?",
      config: {
        passiveRange: CONFIG.passiveRange,
        passiveHalfAngle: CONFIG.passiveHalfAngle,
        flashRange: CONFIG.flashRange,
        flashHalfAngle: CONFIG.flashHalfAngle,
        noiseLife: CONFIG.noiseLife,
        cameraRange: CONFIG.cameraRange,
        coinRange: CONFIG.coinRange,
        exitRange: CONFIG.exitRange,
      },
    };
  }
}
