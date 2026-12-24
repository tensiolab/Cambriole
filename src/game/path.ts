import { isWalkable, ParsedMap, Tile } from "./maps";

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** A* sur la grille, 4 directions. Renvoie les cases de `from` (exclue) à `to` (incluse), ou null. */
export function findPath(map: ParsedMap, from: Tile, to: Tile, blocked?: (x: number, y: number) => boolean): Tile[] | null {
  if (blocked?.(to.x, to.y)) return null;
  if (!isWalkable(map, to.x, to.y) || !isWalkable(map, from.x, from.y)) return null;
  if (from.x === to.x && from.y === to.y) return [];

  const key = (x: number, y: number) => y * map.w + x;
  const h = (x: number, y: number) => Math.abs(x - to.x) + Math.abs(y - to.y);
  const g = new Map<number, number>([[key(from.x, from.y), 0]]);
  const came = new Map<number, number>();
  const open: { k: number; x: number; y: number; f: number }[] = [
    { k: key(from.x, from.y), x: from.x, y: from.y, f: h(from.x, from.y) },
  ];
  const closed = new Set<number>();

  while (open.length) {
    // La grille est petite : une recherche linéaire du minimum suffit.
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[best].f) best = i;
    const cur = open.splice(best, 1)[0];
    if (closed.has(cur.k)) continue;
    closed.add(cur.k);

    if (cur.x === to.x && cur.y === to.y) {
      const path: Tile[] = [];
      let k = cur.k;
      while (k !== key(from.x, from.y)) {
        path.push({ x: k % map.w, y: Math.floor(k / map.w) });
        k = came.get(k)!;
      }
      return path.reverse();
    }

    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!isWalkable(map, nx, ny) || blocked?.(nx, ny)) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      const ng = g.get(cur.k)! + 1;
      if (ng < (g.get(nk) ?? Infinity)) {
        g.set(nk, ng);
        came.set(nk, cur.k);
        open.push({ k: nk, x: nx, y: ny, f: ng + h(nx, ny) });
      }
    }
  }
  return null;
}

/** Case praticable la plus proche (recherche en largeur), pour un toucher sur un mur. */
export function nearestWalkable(map: ParsedMap, t: Tile, maxDist = 2): Tile | null {
  for (let d = 0; d <= maxDist; d++) {
    for (let dy = -d; dy <= d; dy++) {
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        if (isWalkable(map, t.x + dx, t.y + dy)) return { x: t.x + dx, y: t.y + dy };
      }
    }
  }
  return null;
}

/** Ligne de vue entre deux positions (en coordonnées continues), bloquée par les murs. */
export function lineOfSight(map: ParsedMap, ax: number, ay: number, bx: number, by: number): boolean {
  const dist = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(1, Math.ceil(dist / 0.2));
  for (let i = 1; i < steps; i++) {
    const x = ax + ((bx - ax) * i) / steps;
    const y = ay + ((by - ay) * i) / steps;
    if (!isWalkable(map, Math.floor(x), Math.floor(y))) return false;
    // La tapisserie d'un passage secret cache ce qu'il y a derrière
    if (map.passages.some((p) => p.x === Math.floor(x) && p.y === Math.floor(y))) return false;
  }
  return true;
}

export interface Point {
  x: number;
  y: number;
}

/** Distance gardée avec les murs : un tracé qui les frôle glisse le long. */
const CLEARANCE = 0.25;

function free(map: ParsedMap, x: number, y: number): boolean {
  for (const dx of [-CLEARANCE, CLEARANCE])
    for (const dy of [-CLEARANCE, CLEARANCE]) if (!isWalkable(map, Math.floor(x + dx), Math.floor(y + dy))) return false;
  return true;
}

/** Point libre le plus proche, ou null si le point est trop loin dans un mur. */
function slide(map: ParsedMap, p: Point): Point | null {
  if (free(map, p.x, p.y)) return p;
  let best: Point | null = null;
  let bestD = 1.6;
  const cx = Math.floor(p.x);
  const cy = Math.floor(p.y);
  for (let ty = cy - 2; ty <= cy + 2; ty++)
    for (let tx = cx - 2; tx <= cx + 2; tx++) {
      if (!isWalkable(map, tx, ty)) continue;
      const x = Math.min(tx + 1 - CLEARANCE, Math.max(tx + CLEARANCE, p.x));
      const y = Math.min(ty + 1 - CLEARANCE, Math.max(ty + CLEARANCE, p.y));
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  return best;
}

type Blocked = (x: number, y: number) => boolean;

/** Peut-on aller tout droit de a à b sans toucher un mur ni une grille ? */
export function clearLine(map: ParsedMap, a: Point, b: Point, blocked?: Blocked): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1));
  const tx = Math.floor(a.x);
  const ty = Math.floor(a.y);
  for (let i = 1; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const y = a.y + ((b.y - a.y) * i) / steps;
    if (!free(map, x, y)) return false;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    // On a toujours le droit de quitter la case où l'on se tient.
    if (blocked?.(fx, fy) && (fx !== tx || fy !== ty)) return false;
  }
  return true;
}

/**
 * Transforme un trait dessiné au doigt en chemin praticable : il glisse le long des murs,
 * et contourne par une porte ce qu'il a traversé. S'arrête devant une grille sans détour possible.
 */
export function followLine(map: ParsedMap, from: Point, pts: Point[], blocked?: Blocked): Point[] {
  const out: Point[] = [];
  let cur = from;
  for (const raw of pts) {
    const p = slide(map, raw);
    if (!p) continue;
    if (clearLine(map, cur, p, blocked)) {
      out.push(p);
      cur = p;
      continue;
    }
    const a = { x: Math.floor(cur.x), y: Math.floor(cur.y) };
    const b = { x: Math.floor(p.x), y: Math.floor(p.y) };
    let tiles = findPath(map, a, b, blocked);
    const complete = !!tiles;
    if (!tiles) {
      tiles = findPath(map, a, b);
      if (!tiles) continue;
      tiles = tiles.slice(0, tiles.findIndex((t) => blocked!(t.x, t.y)));
    }
    const centers = [a, ...tiles].map((t) => ({ x: t.x + 0.5, y: t.y + 0.5 }));
    if (complete) centers.push(p);
    // On coupe les virages inutiles : on vise toujours le point visible le plus loin.
    for (let i = 0; i < centers.length; ) {
      let j = centers.length - 1;
      while (j > i && !clearLine(map, cur, centers[j], blocked)) j--;
      out.push(centers[j]);
      cur = centers[j];
      i = j + 1;
    }
    if (!complete) break;
  }
  return out;
}
