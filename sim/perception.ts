// Ce qu'un joueur a sous les yeux et dans les oreilles, et rien d'autre.
// Les joueurs simulés n'importent jamais le moteur : ils reçoivent un Percept, construit
// uniquement à partir des messages que le serveur envoie à LEUR téléphone et à la télé.

export interface Pt { x: number; y: number }

export interface Speech { from: string; at: number; kind: "je-vais" | "je-le-vois" | "sortie"; x: number; y: number }

export interface GameMapInfo {
  id: string; w: number; h: number; rows: string[];
  arts: Pt[]; exits: Pt[]; doors: Pt[]; closets: Pt[]; cameras: Pt[]; passages: Pt[];
  vault: (Pt & { h: number }) | null;
}

export interface Percept {
  now: number;
  timeLeft: number;
  alarm: boolean;
  openExits: Pt[];
  arts: { x: number; y: number; stolen: boolean }[];
  star: number;
  /** Affiché à la télé : œuvres à voler. */
  artsNeeded: number;
  /** Voyants de la porte du coffre-fort. */
  vault: { opened: number; locks: number } | null;
  noises: { x: number; y: number; age: number }[];
  footprints: { x: number; y: number; age: number }[];
  guards: { id: string; x: number; y: number; fx: number; fy: number; flash: boolean; power: string | null; stunned: boolean }[];
  /** lit : jauge rouge au-dessus du voleur, de 0 à 1. */
  thief: (Pt & { lit: number }) | null;
  locks: Pt[];
  searched: Pt[];
  smokes: Pt[];
  you: any;
  speech: Speech[];
}

/** Carte dessinée à l'écran. */
export function readMap(start: any): GameMapInfo {
  const m = start.map;
  const arts: Pt[] = [];
  const exits: Pt[] = [];
  m.rows.forEach((r: string, y: number) =>
    [...r].forEach((c, x) => {
      if (c === "A") arts.push({ x, y });
      if (c === "E") exits.push({ x, y });
    }));
  return { id: m.id, w: m.w, h: m.h, rows: m.rows.map((r: string) => r.replace(/[TG]/g, ".")), arts, exits, doors: m.doors, closets: m.closets, cameras: m.cameras, passages: m.passages, vault: m.vault };
}

/** Copie champ par champ de ce qui est dessiné : un champ envoyé mais non affiché n'arrive pas ici. */
export function perceive(raw: string, now: number, speech: Speech[]): Percept {
  const m = JSON.parse(raw);
  const y = m.you;
  return {
    now,
    timeLeft: m.timeLeft,
    alarm: m.alarm,
    openExits: m.openExits,
    arts: m.arts,
    star: m.star,
    artsNeeded: m.artsNeeded,
    vault: m.vault,
    noises: m.noises,
    footprints: m.footprints,
    guards: m.guards.map((g: any) => ({ id: g.id, x: g.x, y: g.y, fx: g.fx, fy: g.fy, flash: g.flash, power: g.power, stunned: g.stunned })),
    thief: m.thief,
    locks: m.locks.map((l: any) => ({ x: l.x, y: l.y })),
    searched: m.searched,
    smokes: m.smokes,
    you: {
      role: y.role, flashCd: y.flashCd, stealing: y.stealing, canSteal: y.canSteal, canCrack: y.canCrack, spotted: y.spotted,
      coins: y.coins, smokes: y.smokes, stunned: y.stunned, hidden: y.hidden, batonCd: y.batonCd, bonkTarget: y.bonkTarget, hideLeft: y.hideLeft, canHide: y.canHide, canSearch: y.canSearch,
      searchProgress: y.searchProgress, power: y.power, powerCd: y.powerCd, corrupt: y.corrupt,
      accomplice: y.accomplice, moving: y.path.length > 0,
    },
    speech,
  };
}
