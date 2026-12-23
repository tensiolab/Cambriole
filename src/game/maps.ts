// Cartes du jeu, dessinées en ASCII.
//   #  mur          .  sol
//   A  œuvre d'art  E  sortie (doit être sur un bord)
//   T  départ du voleur
//   G  départ possible d'un garde (réutilisés si plus de gardes que de G)

export interface MapDef {
  id: string;
  name: string;
  rows: string[];
}

export interface Tile {
  x: number;
  y: number;
}

export interface ParsedMap {
  id: string;
  name: string;
  w: number;
  h: number;
  rows: string[];
  arts: Tile[];
  exit: Tile;
  thiefSpawn: Tile;
  guardSpawns: Tile[];
}

export const MAPS: MapDef[] = [
  {
    id: "musee",
    name: "Musée des Beaux-Arts",
    rows: [
      "#########################",
      "#.....#.........#.......#",
      "#..A..#....A....#.......#",
      "#.....#.........#.......#",
      "#.................G.....#",
      "#.....#.........#.......#",
      "###.###.........###.#####",
      "#.......G...............#",
      "#.......................#",
      "#####.####.....####.#####",
      "#.....#.........#.......#",
      "#.....#....G....#...A...#",
      "#...............#.......#",
      "#.T...#.........G.......#",
      "#####E###################",
    ],
  },
  {
    id: "manoir",
    name: "Manoir Delacroix",
    rows: [
      "#########################",
      "#.........#.....#.......#",
      "#....A....#.....#...A...#",
      "#.........#..G..#.......#",
      "#####.#####.....#####.###",
      "#.......................#",
      "#.........G.#.......G...#",
      "#...........#...........#",
      "###.#####.#####.#####.###",
      "#.......#.......#.......#",
      "#...T...#...A...#.......E",
      "#.......#.......#.......#",
      "#.......................#",
      "#.......#.......#.......#",
      "#########################",
    ],
  },
];

export function parseMap(def: MapDef): ParsedMap {
  const h = def.rows.length;
  const w = def.rows[0].length;
  const arts: Tile[] = [];
  const guardSpawns: Tile[] = [];
  let exit: Tile | null = null;
  let thiefSpawn: Tile | null = null;

  def.rows.forEach((row, y) => {
    if (row.length !== w) throw new Error(`${def.id}: ligne ${y} de longueur ${row.length}, attendu ${w}`);
    [...row].forEach((c, x) => {
      if (c === "A") arts.push({ x, y });
      else if (c === "E") exit = { x, y };
      else if (c === "T") thiefSpawn = { x, y };
      else if (c === "G") guardSpawns.push({ x, y });
      else if (c !== "#" && c !== ".") throw new Error(`${def.id}: caractère inconnu '${c}'`);
    });
  });

  if (!exit) throw new Error(`${def.id}: pas de sortie`);
  if (!thiefSpawn) throw new Error(`${def.id}: pas de départ voleur`);
  if (guardSpawns.length === 0) throw new Error(`${def.id}: pas de départ garde`);
  if (arts.length === 0) throw new Error(`${def.id}: pas d'œuvre`);

  return { id: def.id, name: def.name, w, h, rows: def.rows, arts, exit, thiefSpawn, guardSpawns };
}

export function isWalkable(map: ParsedMap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= map.w || y >= map.h) return false;
  return map.rows[y][x] !== "#";
}
