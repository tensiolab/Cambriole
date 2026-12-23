// Logique pure du Cambrioleur.
// Aucune dépendance au réseau ni à Cloudflare : on peut la tester, la réutiliser
// sur un autre serveur, ou la porter plus tard vers un autre moteur.

import { MAPS, parseMap, ParsedMap, Tile } from "./maps";
import { findPath, lineOfSight, nearestWalkable } from "./path";

export const CONFIG = {
  roundSeconds: 240,
  maxPlayers: 8,
  minPlayers: 2,
  thiefWalk: 2.2, // cases / seconde
  thiefRun: 4.2,
  guardSpeed: 3.0,
  stealSeconds: 3,
  stealRange: 1.2,
  catchRange: 0.75,
  noiseInterval: 0.45,
  noiseBlur: 1.5,
  noiseLife: 1.6,
  proximityRange: 1.3, // les gardes « sentent » le voleur tout près, dans toutes les directions
  passiveRange: 2.5,
  passiveHalfAngle: Math.PI / 3,
  flashRange: 7,
  flashHalfAngle: Math.PI / 7,
  flashDuration: 2.5,
  flashCooldown: 7,
  revealLinger: 0.6,
  trailInterval: 0.25,
};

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
  path: Tile[];
  running: boolean;
  fx: number; // orientation
  fy: number;
  flashLeft: number;
  flashCd: number;
  stealing: boolean;
  stealProgress: number;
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
  mapId: string;
  trail: [number, number][];
}

/** Messages envoyés par un téléphone. */
export type Command =
  | { t: "move"; x: number; y: number; run?: boolean }
  | { t: "stealStart" }
  | { t: "stealStop" }
  | { t: "flash" };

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
    const ps = this.connectedPlayers();
    return ps.length ? ps[this.round % ps.length] : null;
  }

  start(byPid: string): boolean {
    if (byPid !== this.hostId || !this.canStart()) return false;
    const ps = this.connectedPlayers();
    const thief = this.nextThief()!;
    const def = MAPS[Math.floor(this.rng() * MAPS.length)];
    const map = parseMap(def);

    this.map = map;
    this.thiefId = thief.id;
    this.arts = map.arts.map((a) => ({ x: a.x, y: a.y, stolen: false }));
    this.noises = [];
    this.timeLeft = CONFIG.roundSeconds;
    this.thiefVisibleFor = 0;
    this.noiseTimer = 0;
    this.trailTimer = 0;
    this.trail = [];
    this.actors.clear();

    let g = 0;
    for (const p of ps) {
      const role: Role = p.id === thief.id ? "thief" : "guard";
      const spawn = role === "thief" ? map.thiefSpawn : map.guardSpawns[g++ % map.guardSpawns.length];
      this.actors.set(p.id, {
        pid: p.id,
        role,
        x: spawn.x + 0.5,
        y: spawn.y + 0.5,
        path: [],
        running: false,
        fx: 0,
        fy: 1,
        flashLeft: 0,
        flashCd: 0,
        stealing: false,
        stealProgress: 0,
      });
    }
    this.phase = "playing";
    return true;
  }

  // ---------- Commandes ----------

  command(pid: string, cmd: Command) {
    if (this.phase !== "playing" || !this.map) return;
    const a = this.actors.get(pid);
    if (!a) return;

    switch (cmd.t) {
      case "move": {
        if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return;
        const target = nearestWalkable(this.map, { x: Math.floor(cmd.x), y: Math.floor(cmd.y) });
        if (!target) return;
        const path = findPath(this.map, { x: Math.floor(a.x), y: Math.floor(a.y) }, target);
        if (!path) return;
        a.path = path;
        a.running = a.role === "thief" && !!cmd.run;
        this.cancelSteal(a);
        // Un garde à l'arrêt se tourne vers l'endroit touché.
        if (path.length === 0) this.face(a, target.x + 0.5 - a.x, target.y + 0.5 - a.y);
        break;
      }
      case "stealStart": {
        if (a.role !== "thief" || !this.artInReach(a)) return;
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
    }
  }

  private cancelSteal(a: Actor) {
    a.stealing = false;
    a.stealProgress = 0;
  }

  private artInReach(a: Actor) {
    return this.arts.find((art) => !art.stolen && Math.hypot(art.x + 0.5 - a.x, art.y + 0.5 - a.y) <= CONFIG.stealRange);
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

    for (const a of this.actors.values()) {
      this.moveActor(a, dt);
      a.flashLeft = Math.max(0, a.flashLeft - dt);
      a.flashCd = Math.max(0, a.flashCd - dt);
    }

    const thief = this.thiefId ? this.actors.get(this.thiefId) : undefined;
    if (!thief) return this.end("guards", "abandoned");

    // Vol en cours
    if (thief.stealing) {
      const art = this.artInReach(thief);
      if (!art) this.cancelSteal(thief);
      else {
        thief.stealProgress += dt;
        if (thief.stealProgress >= CONFIG.stealSeconds) {
          art.stolen = true;
          this.cancelSteal(thief);
        }
      }
    }

    // Bruit de course (flou, pour que les gardes devinent sans savoir)
    if (thief.running && thief.path.length > 0) {
      this.noiseTimer -= dt;
      if (this.noiseTimer <= 0) {
        this.noiseTimer = CONFIG.noiseInterval;
        const ang = this.rng() * Math.PI * 2;
        const r = Math.sqrt(this.rng()) * CONFIG.noiseBlur;
        this.noises.push({ x: thief.x + Math.cos(ang) * r, y: thief.y + Math.sin(ang) * r, age: 0 });
      }
    } else {
      this.noiseTimer = 0;
    }
    for (const n of this.noises) n.age += dt;
    this.noises = this.noises.filter((n) => n.age < CONFIG.noiseLife);

    // Trace pour le replay
    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer = CONFIG.trailInterval;
      this.trail.push([Math.round(thief.x * 100) / 100, Math.round(thief.y * 100) / 100]);
    }

    // Vision des gardes et capture
    let seen = false;
    for (const g of this.actors.values()) {
      if (g.role !== "guard") continue;
      const d = Math.hypot(thief.x - g.x, thief.y - g.y);
      if (d <= CONFIG.catchRange) return this.end("guards", "caught");
      if (this.sees(g, thief)) seen = true;
    }
    this.thiefVisibleFor = seen ? CONFIG.revealLinger : Math.max(0, this.thiefVisibleFor - dt);

    // Évasion
    const allStolen = this.arts.every((a) => a.stolen);
    if (allStolen && Math.floor(thief.x) === this.map.exit.x && Math.floor(thief.y) === this.map.exit.y) {
      return this.end("thief", "escaped");
    }

    if (this.timeLeft <= 0) return this.end("guards", "dawn");
  }

  private moveActor(a: Actor, dt: number) {
    let budget = dt * (a.role === "thief" ? (a.running ? CONFIG.thiefRun : CONFIG.thiefWalk) : CONFIG.guardSpeed);
    while (budget > 0 && a.path.length) {
      const next = a.path[0];
      const tx = next.x + 0.5;
      const ty = next.y + 0.5;
      const dx = tx - a.x;
      const dy = ty - a.y;
      const d = Math.hypot(dx, dy);
      this.face(a, dx, dy);
      if (d <= budget) {
        a.x = tx;
        a.y = ty;
        budget -= d;
        a.path.shift();
      } else {
        a.x += (dx / d) * budget;
        a.y += (dy / d) * budget;
        budget = 0;
      }
    }
    if (a.path.length === 0) a.running = false;
  }

  sees(g: Actor, t: Actor): boolean {
    if (!this.map) return false;
    const dx = t.x - g.x;
    const dy = t.y - g.y;
    const d = Math.hypot(dx, dy);
    if (!lineOfSight(this.map, g.x, g.y, t.x, t.y)) return false;
    if (d <= CONFIG.proximityRange) return true;
    const ang = Math.acos(Math.max(-1, Math.min(1, (dx * g.fx + dy * g.fy) / d)));
    if (d <= CONFIG.passiveRange && ang <= CONFIG.passiveHalfAngle) return true;
    if (g.flashLeft > 0 && d <= CONFIG.flashRange && ang <= CONFIG.flashHalfAngle) return true;
    return false;
  }

  private end(winner: Winner, reason: EndReason) {
    const thief = this.players.find((p) => p.id === this.thiefId);
    this.lastResult = {
      winner,
      reason,
      thiefName: thief?.name ?? "?",
      stolen: this.arts.filter((a) => a.stolen).length,
      total: this.arts.length,
      mapId: this.map?.id ?? "",
      trail: this.trail,
    };
    this.phase = "lobby";
    this.round++;
    this.actors.clear();
    // Les joueurs partis pendant la manche quittent la salle.
    this.players = this.players.filter((p) => p.connected);
    if (!this.hostId || !this.isConnected(this.hostId)) this.hostId = this.players[0]?.id ?? null;
  }

  // ---------- Vues (ce que chaque écran a le droit de voir) ----------

  mapInfo() {
    if (!this.map) return null;
    const { id, name, w, h, rows } = this.map;
    return { id, name, w, h, rows };
  }

  lobbyView(code: string) {
    return {
      t: "lobby" as const,
      code,
      hostId: this.hostId,
      canStart: this.canStart(),
      nextThief: this.nextThief()?.name ?? null,
      players: this.players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, color: p.color })),
      lastResult: this.lastResult,
    };
  }

  /** Vue publique : télé et gardes. Le voleur n'y figure que s'il est repéré. */
  publicState() {
    const thief = this.thiefId ? this.actors.get(this.thiefId) : undefined;
    const visible = !!thief && this.thiefVisibleFor > 0;
    return {
      t: "state" as const,
      timeLeft: Math.max(0, Math.ceil(this.timeLeft)),
      arts: this.arts,
      exitOpen: this.arts.every((a) => a.stolen),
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
        })),
      thief: visible && thief ? { x: thief.x, y: thief.y } : null,
      stealing: !!thief?.stealing,
    };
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
      stealProgress: a.stealProgress / CONFIG.stealSeconds,
      canSteal: a.role === "thief" && !!this.artInReach(a),
      running: a.running,
      spotted: a.role === "thief" && this.thiefVisibleFor > 0,
    };
    if (a.role === "thief") return { ...base, thief: { x: a.x, y: a.y }, you };
    return { ...base, you };
  }

  startInfo() {
    const thief = this.players.find((p) => p.id === this.thiefId);
    return {
      t: "start" as const,
      map: this.mapInfo(),
      thiefId: this.thiefId,
      thiefName: thief?.name ?? "?",
      config: {
        passiveRange: CONFIG.passiveRange,
        passiveHalfAngle: CONFIG.passiveHalfAngle,
        flashRange: CONFIG.flashRange,
        flashHalfAngle: CONFIG.flashHalfAngle,
        noiseLife: CONFIG.noiseLife,
      },
    };
  }
}
