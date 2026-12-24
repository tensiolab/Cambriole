// Scores d'une soirée : chacun joue le voleur une fois, puis podium et titres.

export interface Record {
  name: string;
  score: number;
  thiefTurns: number;
  stolen: number;
  escapes: number;
  catches: number;
  noisy: number; // secondes de course en voleur
  coins: number;
  walked: number; // cases parcourues en garde
  emptySearches: number;
  guardTime: number;
  farSum: number; // distance au voleur, cumulée dans le temps
}

export interface PodiumRow {
  id: string;
  name: string;
  score: number;
  title: string;
}

export const POINTS = { art: 1, star: 1 /* en plus : l'œuvre vedette compte double */, escape: 3, caught: 2, catcher: 1, dawn: 2, corrupt: 3 };

export function newRecord(name: string): Record {
  return {
    name, score: 0, thiefTurns: 0, stolen: 0, escapes: 0, catches: 0, noisy: 0, coins: 0,
    walked: 0, emptySearches: 0, guardTime: 0, farSum: 0,
  };
}

const TITLES: { label: string; value: (r: Record) => number }[] = [
  { label: "Le garde le plus perdu", value: (r) => (r.guardTime > 0 ? r.farSum / r.guardTime : 0) },
  { label: "Inspecteur des placards vides", value: (r) => r.emptySearches },
  { label: "La fine gâchette du menottage", value: (r) => r.catches },
  { label: "L'éléphant en chaussettes", value: (r) => r.noisy },
  { label: "Main de velours", value: (r) => r.stolen },
  { label: "Le jeteur de monnaie", value: (r) => r.coins },
  { label: "Le marathonien des couloirs", value: (r) => r.walked },
];

const LEFTOVERS = [
  "Le mystère de la soirée", "L'ombre du couloir", "Le touriste du musée", "Le flegme incarné",
  "La statue vivante", "Le visiteur gratuit", "Le gardien de rien", "L'invité surprise",
];

/** Classement, avec un titre différent par joueur : chaque titre va à celui qui le mérite le plus. */
export function podium(records: Map<string, Record>): PodiumRow[] {
  const titles = new Map<string, string>();
  for (const t of TITLES) {
    const best = [...records]
      .filter(([id, r]) => !titles.has(id) && t.value(r) > 0)
      .sort((a, b) => t.value(b[1]) - t.value(a[1]))[0];
    if (best) titles.set(best[0], t.label);
  }
  let spare = 0;
  return [...records]
    .map(([id, r]) => ({ id, name: r.name, score: r.score, title: titles.get(id) ?? LEFTOVERS[spare++ % LEFTOVERS.length] }))
    .sort((a, b) => b.score - a.score);
}
