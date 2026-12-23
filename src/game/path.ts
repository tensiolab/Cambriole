import { isWalkable, ParsedMap, Tile } from "./maps";

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** A* sur la grille, 4 directions. Renvoie les cases de `from` (exclue) à `to` (incluse), ou null. */
export function findPath(map: ParsedMap, from: Tile, to: Tile): Tile[] | null {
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
      if (!isWalkable(map, nx, ny)) continue;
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
  }
  return true;
}
