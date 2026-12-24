// Joueurs simulés. Ils ne voient que des Percept (voir perception.ts).

import type { GameMapInfo, Percept, Pt, Speech } from "./perception";

export type Send = (cmd: any) => void;
export type Say = (s: Pick<Speech, "kind" | "x" | "y">) => void;
export interface Bot { think(p: Percept, send: Send, say: Say): void }

export interface Habits {
  coin: boolean; hide: boolean; baton: boolean; power: boolean; search: boolean;
  /** 0 = débutant distrait, 1 = joueur très attentif. */
  skill: number;
}

const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (t: Pt): Pt => ({ x: t.x + 0.5, y: t.y + 0.5 });

/** Ce qu'un humain déduit de la carte affichée : distances, lignes de vue. */
class Atlas {
  n: number;
  open: boolean[];
  /** Les passages secrets n'existent que pour le voleur. */
  constructor(public m: GameMapInfo, thief = false) {
    this.n = m.w * m.h;
    this.open = Array.from({ length: this.n }, (_, i) => m.rows[Math.floor(i / m.w)][i % m.w] !== "#");
    if (!thief) for (const p of m.passages) this.open[p.y * m.w + p.x] = false;
  }
  /** La porte du coffre s'est ouverte à l'écran. */
  follow(p: Percept) {
    const v = this.m.vault;
    if (v && p.vault && p.vault.opened >= p.vault.locks) for (let k = 0; k < v.h; k++) this.open[(v.y + k) * this.m.w + v.x] = true;
  }
  i(p: Pt) { return Math.floor(p.y) * this.m.w + Math.floor(p.x); }
  pt(i: number): Pt { return { x: (i % this.m.w) + 0.5, y: Math.floor(i / this.m.w) + 0.5 }; }
  near(i: number) {
    const out: number[] = [];
    const x = i % this.m.w, y = Math.floor(i / this.m.w);
    for (const [dx, dy] of D4) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < this.m.w && ny < this.m.h && this.open[ny * this.m.w + nx]) out.push(ny * this.m.w + nx);
    }
    return out;
  }
  los(a: Pt, b: Pt) {
    const k = Math.max(1, Math.ceil(dist(a, b) / 0.3));
    for (let i = 1; i < k; i++)
      if (!this.open[this.i({ x: a.x + ((b.x - a.x) * i) / k, y: a.y + ((b.y - a.y) * i) / k })]) return false;
    return true;
  }
  /** Coût du trajet depuis `from` vers toutes les cases. */
  flood(from: Pt, cost?: (i: number) => number) {
    const d = new Float64Array(this.n).fill(Infinity);
    const prev = new Int32Array(this.n).fill(-1);
    const s = this.i(from);
    d[s] = 0;
    const buckets: number[][] = [[s]];
    for (let b = 0; b < buckets.length; b++) {
      for (const u of buckets[b] ?? []) {
        if (Math.floor(d[u]) !== b) continue;
        for (const v of this.near(u)) {
          const nd = d[u] + (cost ? cost(v) : 1);
          if (nd < d[v] - 1e-9 && nd < 4000) {
            d[v] = nd;
            prev[v] = u;
            (buckets[Math.floor(nd)] ??= []).push(v);
          }
        }
      }
    }
    return { d, prev };
  }
  line(prev: Int32Array, to: number): Pt[] {
    const out: Pt[] = [];
    for (let k = to; k >= 0 && prev[k] >= 0; k = prev[k]) out.push(this.pt(k));
    return out.reverse();
  }
}

/** Un trait au doigt : un point sur deux, avec un tremblement. */
function finger(line: Pt[], rng: () => number): number[] {
  const pts: number[] = [];
  line.slice(0, 48).forEach((p, i, l) => {
    if (i % 2 && i !== l.length - 1) return;
    pts.push(Math.round((p.x + (rng() - 0.5) * 0.4) * 10) / 10, Math.round((p.y + (rng() - 0.5) * 0.4) * 10) / 10);
  });
  return pts;
}

export class ThiefBot implements Bot {
  private atlas: Atlas;
  private goal: Pt | null = null;
  private run = false;
  private next = 0;
  private coinAt = -99;
  private seenAt = -99;

  constructor(map: GameMapInfo, private rng: () => number, private h: Habits) { this.atlas = new Atlas(map, true); }

  think(p: Percept, send: Send) {
    if (p.now < this.next || !p.thief) return;
    this.next = p.now + 0.35 + (1 - this.h.skill) * 0.4 * this.rng();
    const A = this.atlas, me = p.thief, you = p.you;
    A.follow(p);
    // Le complice n'est pas une menace.
    const foes = p.guards.filter((g) => !this.isFriend(g.id, p));
    const reach = A.flood(me);
    const gap = (g: Pt) => reach.d[A.i(g)];
    // Un garde assommé, enfumé ou pas encore parti ne bouge pas : inutile de le fuir.
    const awake = foes.filter((g) => !g.stunned);
    const nearest = awake.reduce((a, g) => Math.min(a, gap(g)), 99);
    const coming = awake.some((g) => gap(g) < 9 && g.fx * (me.x - g.x) + g.fy * (me.y - g.y) > 0.5 * dist(g, me));
    if (you.spotted) this.seenAt = p.now;
    // Repéré : il court jusqu'à avoir semé tout le monde.
    const hunted = p.now - this.seenAt < 1.5 || (p.now - this.seenAt < 5 && nearest < 7);

    if (this.h.baton && you.bonkTarget && !you.hidden) { send({ t: "bonk" }); return; }
    // Un garde isolé qui lui tourne le dos : il le rattrape, en courant s'il le faut.
    const prey = this.h.baton && you.batonCd === 0 && !hunted && !p.alarm
      ? awake.find((g) => gap(g) < 6 && this.back(g, me) > 0.3 && awake.every((o) => o === g || gap(o) > 7)) : undefined;

    if (you.hidden) {
      // Le garde passe devant le placard en lui tournant le dos : l'occasion de sortir.
      if (prey && gap(prey) < 2) return send({ t: "hide" });
      // Il voit sa jauge d'air et les gardes : il sort quand la voie est libre.
      if (nearest > 6 || (you.hideLeft <= 2 && nearest > 3)) send({ t: "hide" });
      return;
    }
    if (this.h.hide && you.canHide && !you.spotted && p.now - this.seenAt > 0.6 && nearest < 7 && (coming || hunted) && !prey && nearest > 1.5) { send({ t: "hide" }); return; }

    if (you.stealing) {
      if (nearest > 3.2 && !hunted) return; // il finit son vol
      send({ t: "stealStop" });
    } else if ((you.canSteal || (you.canCrack && this.wantsVault(p))) && !hunted && nearest > 5) { send({ t: "stealStart" }); return; }

    // Danger d'une case : proximité des gardes, surtout devant eux ; ce qu'ils annoncent à voix haute compte.
    const lock = new Set(p.locks.map((l) => A.i(mid(l))));
    const plans = p.speech.filter((s) => s.kind !== "je-le-vois" && p.now - s.at < 4 && !this.isFriend(s.from, p));
    const danger = (i: number) => {
      if (lock.has(i)) return 200;
      const q = A.pt(i);
      let c = 1;
      for (const g of awake) {
        const d = dist(q, g);
        if (d < 6.5) {
          const ahead = (g.fx * (q.x - g.x) + g.fy * (q.y - g.y)) / (d + 0.01) > 0.3;
          if (d < 1.6) c += 60;
          else if (A.los(g, q)) c += (6.5 - d) * (ahead ? 2.5 : 1);
          else c += (6.5 - d) * 0.3;
        }
      }
      for (const s of plans) if (dist(q, s) < 3) c += 1.5;
      return c;
    };
    const f = A.flood(me, danger);

    if (this.h.coin && you.coins > 0 && !hunted && !p.alarm && p.now - this.coinAt > 12 && coming && nearest < 8) {
      const g = foes.reduce((a, b) => (gap(a) < gap(b) ? a : b));
      const spots = [];
      for (let i = 0; i < A.n; i++) {
        if (!A.open[i]) continue;
        const q = A.pt(i);
        if (dist(q, me) < 9.5 && dist(q, me) > 6 && dist(q, g) < 9 && gap(q) > 8) spots.push(q);
      }
      if (spots.length) {
        const s = spots[Math.floor(this.rng() * spots.length)];
        send({ t: "coin", x: s.x, y: s.y });
        this.coinAt = p.now;
        return;
      }
    }

    let goals: { p: Pt; c: number }[];
    let flee: typeof f | null = null;
    if (prey) {
      const line = A.line(reach.prev, A.i(prey));
      this.setRun(gap(prey) > 1.5, send);
      if (line.length) return send({ t: "path", pts: finger(line, this.rng) });
    }
    if (hunted || (nearest < 4 && coming)) {
      // Fuite : une case loin des gardes, hors de vue, un placard si possible.
      goals = [];
      const away = this.goal;
      const theirs = new Float64Array(A.n).fill(99);
      for (const g of awake) { const d = A.flood(g).d; for (let i = 0; i < A.n; i++) theirs[i] = Math.min(theirs[i], d[i]); }
      // Les cases où il arrive avant eux, sans croiser personne en route.
      const pace = hunted ? 0.7 : 1.35;
      const safe = A.flood(me, (i) => (lock.has(i) || theirs[i] <= reach.d[i] * pace + 0.5 ? 5000 : 1));
      let room = 0;
      for (let i = 0; i < A.n; i++) if (safe.d[i] < 99) room++;
      const use = room > 12 ? safe : f; // coincé : il tente de passer
      for (let i = 0; i < A.n; i++) {
        if (!A.open[i] || use.d[i] > 300) continue;
        const q = A.pt(i);
        const covered = foes.every((g) => !A.los(g, q));
        const closet = this.h.hide && A.m.closets.some((c) => A.i(mid(c)) === i);
        const ways = A.near(i).length;
        goals.push({ p: q, c: use.d[i] * 0.3 - (theirs[i] - reach.d[i] * pace) - Math.min(theirs[i], 14) - ways - (covered ? 5 + 9 * me.lit : 0)
          - (closet && covered ? 9 : 0) - (away && dist(away, q) < 2.5 ? 3 : 0) });
      }
      flee = use;
      if (p.alarm) for (const e of p.openExits) goals.push({ p: mid(e), c: f.d[A.i(mid(e))] * 0.5 - 25 });
      this.setRun(hunted || nearest < 3, send);
    } else if (p.alarm) {
      goals = p.openExits.map((e) => ({ p: mid(e), c: f.d[A.i(mid(e))] + (awake.some((g) => dist(g, mid(e)) < 3) ? 40 : 0) }));
      this.setRun(true, send);
    } else {
      const todo = p.artsNeeded - p.arts.filter((a) => a.stolen).length;
      goals = p.arts.filter((a) => !a.stolen).map((a) => ({
        p: mid(a),
        // L'œuvre vedette vaut un détour ; le diamant du coffre, bien plus : il épargne les vols suivants
        c: (a === p.arts[p.star] ? (A.m.vault ? -8 * todo : -8) : 0) + f.d[A.i(mid(a))] + foes.reduce((c, g) => c + Math.max(0, 7 - dist(g, mid(a))) * 3, 0) - (this.goal && dist(this.goal, mid(a)) < 1 ? 5 : 0),
      }));
      // Un butin enfermé : il faut d'abord ouvrir la porte, et le détour coûte du temps
      const v = A.m.vault, shut = v && p.vault && p.vault.opened < p.vault.locks;
      goals = goals.filter((g) => Number.isFinite(g.c));
      if (v && shut && this.wantsVault(p)) {
        const door = { x: v.x + 0.5, y: v.y + v.h + 0.5 };
        goals.push({ p: door, c: f.d[A.i(door)] + 6 * (p.vault!.locks - p.vault!.opened) - 8 * todo + foes.reduce((c, g) => c + Math.max(0, 7 - dist(g, door)) * 3, 0) - (this.goal && dist(this.goal, door) < 1 ? 5 : 0) });
      }
      // Il ne court, donc ne fait de bruit, que pressé par le temps ou très loin de tous.
      const left = p.arts.filter((a) => a.stolen).length;
      this.setRun(nearest > 20 || p.timeLeft < (3 - left) * 28, send);
    }
    goals.sort((a, b) => a.c - b.c);
    const best = goals[0];
    if (!best) return;
    this.goal = best.p;
    const line = A.line((flee ?? f).prev, A.i(best.p));
    if (line.length) send({ t: "path", pts: finger(line, this.rng) });
  }

  /** Le gros coup, s'il reste du temps. */
  private wantsVault(p: Percept) { return p.timeLeft > 70 && !p.arts[p.star].stolen; }
  /** 1 quand le garde tourne le dos à ce point, -1 quand il le regarde. */
  private back(g: Percept["guards"][0], q: Pt) { return -(g.fx * (q.x - g.x) + g.fy * (q.y - g.y)) / (dist(g, q) || 1); }
  private isFriend(id: string, p: Percept) { return p.you.accomplice === id; }
  private setRun(on: boolean, send: Send) { if (on !== this.run) { this.run = on; send({ t: "run", on }); } }
}

export class GuardBot implements Bot {
  private atlas: Atlas;
  /** Où ce garde croit que le voleur se trouve, d'après la télé et les annonces. */
  private belief: Float64Array;
  private next = 0;
  private last = 0;
  private stolen = 0;
  private lastSight: { p: Pt; at: number } | null = null;
  private lastSaid = -99;
  private heard = 0;
  private searchedAt = new Map<number, number>();
  private noiseSeen = -99;

  constructor(map: GameMapInfo, private id: string, private rng: () => number, private h: Habits) {
    this.atlas = new Atlas(map);
    this.belief = new Float64Array(this.atlas.n);
    for (let i = 0; i < this.atlas.n; i++) if (this.atlas.open[i]) this.belief[i] = 1;
  }

  think(p: Percept, send: Send, say: Say) {
    if (p.now < this.next) return;
    this.next = p.now + 0.45 + (1 - this.h.skill) * 0.5 * this.rng();
    const A = this.atlas;
    A.follow(p);
    this.watchVault(p);
    const me = p.guards.find((g) => g.id === this.id)!;
    if (p.you.corrupt) return this.betray(p, me, send, say);
    this.update(p);
    if (p.you.stunned > 0) return;

    // Fouille en cours : on ne lâche pas le bouton.
    if (p.you.searchProgress > 0) return;

    const f = A.flood(me);
    const mates = p.guards.filter((g) => g.id !== this.id);
    const claims = p.speech.filter((s) => s.from !== this.id && s.kind !== "je-le-vois" && p.now - s.at < 5);

    if (p.thief) {
      if (!this.lastSight || p.now - this.lastSight.at > 3) say({ kind: "je-le-vois", ...p.thief });
      this.lastSight = { p: p.thief, at: p.now };
      if (this.h.power && p.you.power === "locksmith" && p.you.powerCd === 0) this.lockNear(p.thief, mates.concat(me), send);
      // Le plus proche fonce, les autres coupent la route (portes et sorties voisines).
      const rank = mates.filter((g) => A.flood(g).d[A.i(p.thief!)] < f.d[A.i(p.thief!)]).length;
      const target = rank === 0 ? p.thief : this.cutOff(p, rank);
      if (f.d[A.i(p.thief)] < 8 && p.you.flashCd === 0) send({ t: "flash" });
      return this.go(f, target, send);
    }

    if (this.h.search && p.you.canSearch) {
      const c = A.m.closets.map(mid).sort((a, b) => dist(a, me) - dist(b, me))[0];
      const i = A.i(c);
      const recent = p.now - (this.searchedAt.get(i) ?? -99) < 20;
      const trail = p.footprints.some((q) => dist(q, c) < 1.2);
      const lost = this.lastSight && p.now - this.lastSight.at < 12 && dist(this.lastSight.p, c) < 7;
      if (!recent && (trail || lost || this.rng() < 0.12)) {
        this.searchedAt.set(i, p.now);
        return send({ t: "searchStart" });
      }
    }

    if (p.alarm) {
      // L'alarme sonne : on se répartit les sorties à voix haute.
      const exits = p.openExits.map(mid)
        .map((e) => ({ e, c: f.d[A.i(e)] + claims.filter((s) => s.kind === "sortie" && dist(s, e) < 1.5 && !this.closerThan(s.from, me, e, p)).length * 60 }))
        .sort((a, b) => a.c - b.c);
      const e = exits[0].e;
      if (p.now - this.lastSaid > 4) { say({ kind: "sortie", ...e }); this.lastSaid = p.now; }
      if (this.h.power) this.usePower(p, me, send);
      return this.go(f, e, send, 1.5);
    }

    // Patrouille : l'endroit le plus probable, pas trop loin, pas déjà pris par un collègue.
    let best = -1, score = -Infinity;
    for (let k = 0; k < 40; k++) {
      const i = Math.floor(this.rng() * A.n);
      if (!A.open[i]) continue;
      const q = A.pt(i);
      let mass = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const j = i + dy * A.m.w + dx;
        if (j >= 0 && j < A.n) mass += this.belief[j];
      }
      if (A.m.arts.some((a, n) => !p.arts[n].stolen && dist(mid(a), q) < 3)) mass *= A.m.arts.some((a, n) => n === p.star && dist(mid(a), q) < 3) ? 2 : 1.5;
      const crowd = claims.filter((s) => dist(s, q) < 6).length + mates.filter((g) => dist(g, q) < 5).length * 0.5;
      const s = (mass / (6 + f.d[i])) / (1 + crowd);
      if (s > score) { score = s; best = i; }
    }
    if (this.h.power) this.usePower(p, me, send);
    if (p.you.flashCd === 0 && (p.now - this.noiseSeen < 3 || this.rng() < 0.15)) send({ t: "flash" });
    if (best >= 0 && (!p.you.moving || p.now - this.noiseSeen < 1.2 || this.rng() < 0.1)) {
      if (p.now - this.lastSaid > 5 && this.rng() < 0.6) { say({ kind: "je-vais", ...A.pt(best) }); this.lastSaid = p.now; }
      this.go(f, A.pt(best), send);
    }
  }

  private update(p: Percept) {
    const A = this.atlas, b = this.belief;
    const dt = Math.min(2, p.now - this.last);
    this.last = p.now;
    // Le voleur a pu bouger d'environ dt × 2,5 cases.
    for (let s = 0; s < Math.max(1, Math.round(dt * 2.5)); s++) {
      const c = b.slice();
      for (let i = 0; i < A.n; i++) {
        if (!A.open[i]) continue;
        const ns = A.near(i);
        let v = c[i];
        for (const n of ns) v += (c[n] - c[i]) * 0.2;
        b[i] = v;
      }
    }
    const boost = (at: Pt, r: number, w: number, reset: number) => {
      for (let i = 0; i < A.n; i++) {
        b[i] *= reset;
        if (A.open[i]) { const d = dist(A.pt(i), at); if (d < r) b[i] += w * (1 - d / r); }
      }
    };
    const attentive = this.rng() < 0.5 + 0.5 * this.h.skill;
    if (p.thief) boost(p.thief, 1.5, 200, 0);
    else if (attentive) {
      if (p.smokes.length) boost(p.smokes[0], 7, 30, 0.7);
      const fresh = p.noises.filter((n) => n.age < dt + 0.1);
      if (fresh.length) { this.noiseSeen = p.now; boost(fresh[0], 4, 25, 0.5); }
      const step = p.footprints.reduce<Percept["footprints"][0] | null>((a, q) => (!a || q.age < a.age ? q : a), null);
      if (step) boost(step, 3 + step.age, 15, 0.6);
    }
    const stolen = p.arts.filter((a) => a.stolen).length;
    if (stolen > this.stolen) {
      const w = p.arts.find((a) => a.stolen && !this.known.has(a.x * 100 + a.y));
      if (w) boost(mid(w), 5, 60, 0.05);
      this.stolen = stolen;
    }
    for (const a of p.arts) if (a.stolen) this.known.add(a.x * 100 + a.y);
    for (const s of p.speech) if (s.at > this.heard && s.kind === "je-le-vois" && s.from !== this.id && !p.thief) boost(s, 4, 12, 0.8);
    this.heard = Math.max(this.heard, ...p.speech.map((s) => s.at));
    // Personne à l'écran dans les cônes de lumière : il n'y est pas (sauf dans un placard).
    if (!p.thief) for (let i = 0; i < A.n; i++) {
      if (!A.open[i] || !b[i]) continue;
      const q = A.pt(i);
      for (const g of p.guards) {
        const d = dist(g, q);
        if (d > (g.flash ? 7 : 2.5)) continue;
        const cos = (g.fx * (q.x - g.x) + g.fy * (q.y - g.y)) / (d || 1);
        if ((d < 1.3 || (d < 2.5 && cos > 0.5) || (g.flash && cos > 0.9)) && A.los(g, q)) { b[i] *= A.m.closets.some((c) => A.i(mid(c)) === i) ? 0.7 : 0.05; break; }
      }
    }
    let sum = 0;
    for (const v of b) sum += v;
    for (let i = 0; i < A.n; i++) if (A.open[i]) b[i] = (b[i] / (sum || 1)) * 300 + 0.02;
  }
  private known = new Set<number>();

  /** Un verrou du coffre claque : le voleur est devant la porte. */
  private locksSeen = 0;
  private watchVault(p: Percept) {
    const v = this.atlas.m.vault;
    if (!v || !p.vault || p.vault.opened <= this.locksSeen) return;
    this.locksSeen = p.vault.opened;
    this.noiseSeen = p.now;
    const door = { x: v.x + 0.5, y: v.y + v.h + 0.5 };
    for (let i = 0; i < this.atlas.n; i++) {
      this.belief[i] *= 0.2;
      if (this.atlas.open[i] && dist(this.atlas.pt(i), door) < 3) this.belief[i] += 60;
    }
  }

  private cutOff(p: Percept, rank: number): Pt {
    const A = this.atlas;
    const spots = (p.alarm ? p.openExits : A.m.doors).map(mid).sort((a, b) => dist(a, p.thief!) - dist(b, p.thief!));
    return spots[Math.min(rank - 1, spots.length - 1)] ?? p.thief!;
  }

  /** Deux gardes annoncent la même sortie : le plus proche la garde, l'autre change. */
  private closerThan(other: string, me: Pt, e: Pt, p: Percept) {
    const o = p.guards.find((g) => g.id === other);
    return !o || dist(me, e) < dist(o, e) || (dist(me, e) === dist(o, e) && this.id < other);
  }

  private lockNear(t: Pt, guards: Pt[], send: Send) {
    // Fermer la porte la plus proche du voleur qui n'est pas du côté des gardes.
    const d = this.atlas.m.doors.map(mid).filter((q) => dist(q, t) < 7 && guards.every((g) => dist(g, q) > dist(t, q)))
      .sort((a, b) => dist(a, t) - dist(b, t))[0];
    if (d) send({ t: "power", x: d.x, y: d.y });
  }

  private usePower(p: Percept, me: Pt, send: Send) {
    if (p.you.powerCd > 0) return;
    const A = this.atlas;
    const mass = (at: Pt, r: number) => { let s = 0; for (let i = 0; i < A.n; i++) if (this.belief[i] > 0.03 && dist(A.pt(i), at) < r) s += this.belief[i]; return s; };
    if (p.you.power === "camera") {
      const c = A.m.cameras.map(mid).map((q) => ({ q, s: mass(q, 4.5) })).sort((a, b) => b.s - a.s)[0];
      if (c && c.s > 40) send({ t: "power", x: c.q.x, y: c.q.y });
    } else if (p.you.power === "dog") {
      if (mass(me, 6) > 45) send({ t: "power" });
    }
  }

  /** Garde corrompu : s'éloigne du voleur, qu'il voit, et ment de temps en temps. */
  private betray(p: Percept, me: Percept["guards"][0], send: Send, say: Say) {
    if (!p.thief || p.you.moving) return;
    const A = this.atlas;
    const spots = A.m.doors.concat(A.m.arts).map(mid).filter((q) => dist(q, p.thief!) > 9);
    if (!spots.length) return;
    const q = spots[Math.floor(this.rng() * spots.length)];
    if (p.now - this.lastSaid > 12) { say({ kind: "je-le-vois", ...q }); this.lastSaid = p.now; }
    this.go(A.flood(me), q, send);
  }

  private go(f: { d: Float64Array; prev: Int32Array }, to: Pt, send: Send, stop = 0) {
    const line = this.atlas.line(f.prev, this.atlas.i(to));
    if (line.length <= stop) return;
    send({ t: "path", pts: finger(line, this.rng) });
  }
}
