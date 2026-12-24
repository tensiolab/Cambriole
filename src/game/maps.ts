// Cartes du jeu, dessinées en ASCII.
//   #  mur          .  sol
//   A  œuvre d'art  E  sortie (sur un bord ; plusieurs possibles)
//   T  départ possible du voleur (tiré au sort)
//   G  départ possible d'un garde (réutilisés si plus de gardes que de G)
//   D  passage muni d'une grille, que le serrurier peut fermer
//   C  placard où le voleur peut se cacher
//   V  caméra de surveillance
//      (C et V s'adossent à un mur : la case au-dessus est toujours un #)
// D, C et V se traversent comme du sol. Les écrans les reçoivent dans des listes à part.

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
  exits: Tile[];
  thiefSpawns: Tile[];
  guardSpawns: Tile[];
  doors: Tile[];
  closets: Tile[];
  cameras: Tile[];
}

export const MAPS: MapDef[] = [
  {
    id: "musee",
    name: "Musée des Beaux-Arts",
    rows: [
      "#################################",
      "#.....CV#......C#...V..C#V.....C#",
      "#...##..#...A...#.......#..##...#",
      "#..A....D...........#...D....A..#",
      "#.....T.#...#.G.....G...#.......#",
      "#.......#...............#.......#",
      "##D####D#####D#####D#####D####D##",
      "#.........C.....G.....C.........#",
      "#.........................G.....E",
      "E.....###.....#####.....###.....#",
      "#........................G......#",
      "#...............G...............#",
      "####D###D####D#####D#####D####D##",
      "#C........#V...C.....C#V...C....#",
      "#.........#.....A.....#....G....#",
      "#..T..##..D..#.....#..D...#..A..#",
      "#.........#.....#.....#...#....T#",
      "#.........#.....#.....#.........#",
      "#####E###########################",
    ],
  },
  {
    id: "manoir",
    name: "Manoir Delacroix",
    rows: [
      "##############E##################",
      "#C........V#C......V#C....V....C#",
      "#..A.....T.#........D...........#",
      "#....##....#...#.A..#...G##.A...#",
      "#..........D..G.....#...........#",
      "#..........#........#...........#",
      "###D#####D###D###D#####D#####D###",
      "#......C#..C....G.........C.....#",
      "E.......#..............D..G.....#",
      "#...##..#.....####.....#...##...#",
      "#.......D...........G..#........E",
      "#...............G......#........#",
      "##D####D####D#######D######D###D#",
      "#.......C#C......C#.....V#V...C.#",
      "#........#........D...#..#....G.#",
      "#...T.#..#...##...#..A...#..#A..#",
      "#.....#..D........#......D..#.T.#",
      "#........#........#......#......#",
      "#################################",
    ],
  },
];

export function parseMap(def: MapDef): ParsedMap {
  const h = def.rows.length;
  const w = def.rows[0].length;
  const arts: Tile[] = [];
  const guardSpawns: Tile[] = [];
  const exits: Tile[] = [];
  const doors: Tile[] = [];
  const closets: Tile[] = [];
  const cameras: Tile[] = [];
  const thiefSpawns: Tile[] = [];

  def.rows.forEach((row, y) => {
    if (row.length !== w) throw new Error(`${def.id}: ligne ${y} de longueur ${row.length}, attendu ${w}`);
    [...row].forEach((c, x) => {
      if (c === "A") arts.push({ x, y });
      else if (c === "E") exits.push({ x, y });
      else if (c === "T") thiefSpawns.push({ x, y });
      else if (c === "G") guardSpawns.push({ x, y });
      else if (c === "D") doors.push({ x, y });
      else if (c === "C") closets.push({ x, y });
      else if (c === "V") cameras.push({ x, y });
      else if (c !== "#" && c !== ".") throw new Error(`${def.id}: caractère inconnu '${c}'`);
    });
  });

  for (const { x, y } of [...closets, ...cameras])
    if (def.rows[y - 1]?.[x] !== "#") throw new Error(`${def.id}: placard ou caméra sans mur derrière (${x}, ${y})`);
  if (exits.length === 0) throw new Error(`${def.id}: pas de sortie`);
  if (thiefSpawns.length === 0) throw new Error(`${def.id}: pas de départ voleur`);
  if (guardSpawns.length === 0) throw new Error(`${def.id}: pas de départ garde`);
  if (arts.length === 0) throw new Error(`${def.id}: pas d'œuvre`);

  const rows = def.rows.map((r) => r.replace(/[DCV]/g, "."));
  return { id: def.id, name: def.name, w, h, rows, arts, exits, thiefSpawns, guardSpawns, doors, closets, cameras };
}

export function isWalkable(map: ParsedMap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= map.w || y >= map.h) return false;
  return map.rows[y][x] !== "#";
}
