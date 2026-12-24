// Dessin de la carte sur un <canvas>, partagé par la télé et la manette.
// Le décor (murs, parquets) est peint une seule fois, en version éclairée et en version nuit.
// À chaque image, la scène est composée deux fois : dans la pénombre, et en pleine lumière sur un canvas à part.
// La lune et les lampes découpent la version éclairée par-dessus, personnages et œuvres compris.

import { COLORS, garde, image, prete } from "./images.js";

const ENCRE = "#0d0d14";

const MARGE = 0.12; // en cases, pour que le contour d'encre ne soit pas coupé
const FACE = 0.78; // hauteur visible de la face des murs
const BRUITS = ["TAP !", "TOC !", "CRAC !", "POC !", "CRIII !"];
const TITRE = "Rakkas, Georgia, serif";
const LETTRES = "'Patrick Hand', 'Comic Sans MS', sans-serif";
// Emplacement de la toile dans chaque cadre : [x, y, largeur, hauteur], en fraction de l'image
const TOILES = [
  [0.202, 0.174, 0.587, 0.647],
  [0.186, 0.159, 0.613, 0.687],
  [0.203, 0.205, 0.613, 0.604],
  [0.206, 0.302, 0.57, 0.527],
  [0.16, 0.16, 0.683, 0.694],
  [0.208, 0.244, 0.578, 0.53],
];
const NB_TABLEAUX = TOILES.length;
const NUIT = "rgba(16,14,44,0.34)"; // pénombre posée sur les personnages et les œuvres
const PARQUET = 4; // cases couvertes par la texture du parquet et par celle du marbre


/** Talents des gardes. */
export const POWERS = {
  camera: { image: "objet-camera", name: "Vidéo", tip: "Touche une caméra : elle montre sa zone 3 s." },
  dog: { image: "chien", name: "Flair", tip: "Ton chien flaire les traces autour de toi." },
  locksmith: { image: "objet-cle", name: "Grille", tip: "Touche un passage : sa grille bloque le voleur 9 s." },
};

// ---------- Images ----------

/** Habillage d'un lieu : ses sols, ses murs, ses portes et ses objets précieux. */
const MUSEE = {
  sol: "parquet", chaleur: "#f0c8a4", // teinte posée sur le sol des petites salles
  hall: "marbre", // sol de la plus grande salle
  mur: "mur", panneau: 432 / 232, // proportions de la texture de mur
  salles: ["#ffffff", "#f3cfc4", "#dcecc8", "#f7dba6"], // teintes des murs, salle après salle
  portes: ["porte-fermee", "porte-ouverte"], bois: ["#3f8a63", "#34705a", "#2f6a4c", "#28564a"], // clair et de nuit, puis leurs panneaux
  objets: ["buste", "vase", "couronne", "chat", "oeuf", "horloge"],
};
const THEMES = {
  chateau: {
    sol: "tomettes", chaleur: "#ddc6b8", hall: "dalles", mur: "pierre", panneau: 850 / 232,
    salles: ["#ffffff", "#f1e6d2", "#dfe6ee"],
    portes: ["chateau-fermee", "chateau-ouverte"], bois: ["#7a5236", "#5c4238", "#5e3d28", "#46322d"],
    objets: ["calice", "heaume", "epee", "coffre", "sceptre", "bouclier"],
  },
  banque: {
    sol: "banque-moquette", chaleur: "#ffffff", hall: "banque-marbre", mur: "banque-mur", panneau: 311 / 232,
    salles: ["#ffffff"],
    portes: ["banque-fermee", "banque-ouverte"], bois: ["#6b2f28", "#4e2a33", "#c79a4a", "#8d7048"],
    objets: ["sac", "mallette", "diamant", "lingots", "coffret", "pieces"], // dans l'ordre du plan : le diamant est au coffre-fort
    butin: true, colonnes: true, guichets: true,
  },
};
const theme = (map) => THEMES[map?.id] ?? MUSEE;
const LIEUX = [MUSEE, ...Object.values(THEMES)];
/** Un objet se pose sur un socle, un tableau sur un chevalet. */
const estObjet = (i, map) => theme(map).butin || i % 2 === 1;
/** Image de l'œuvre numéro i : un objet précieux ou un tableau, en alternance ; à la banque, seulement du butin. */
export const imageOeuvre = (i, map) => (theme(map).butin ? `objet-${theme(map).objets[i % theme(map).objets.length]}` : i % 2 ? `objet-${theme(map).objets[(i >> 1) % theme(map).objets.length]}` : `oeuvre-${1 + ((i >> 1) % NB_TABLEAUX)}`);
const VUES = ["", "-face", "-dos"];
const DECOR = [...LIEUX.flatMap((l) => [l.sol, l.hall, l.mur]), ...Array.from({ length: NB_TABLEAUX }, (_, i) => `oeuvre-${i + 1}`)];
const ACCESSOIRES = ["coffre-porte", "coffre-volant", "objet-armoire", ...LIEUX.flatMap((l) => l.portes), "objet-grille", "objet-camera", "objet-piece", "objet-cle", "objet-matraque", "objet-etoile", "garde-assomme", "chien"];
for (const n of [...DECOR, ...ACCESSOIRES, ...LIEUX.flatMap((l) => l.objets.map((o) => `objet-${o}`)), ...VUES.flatMap((v) => [`garde${v}`, `voleur${v}`])]) image(n);

/** Réduit une image par étapes et la garde, avec un liseré clair pour la détacher du décor. */
const reduites = new Map();
function reduite(cle, src, ph, lisere) {
  const k = `${cle}@${ph}`;
  let c = reduites.get(k);
  if (c) return c;
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  const pw = Math.max(1, Math.round((w * ph) / h));
  let cur = src, cw = w, ch = h;
  while (ch > ph * 2) {
    const n = document.createElement("canvas");
    n.width = cw = Math.ceil(cw / 2);
    n.height = ch = Math.ceil(ch / 2);
    n.getContext("2d").drawImage(cur, 0, 0, cw, ch);
    cur = n;
  }
  const m = Math.ceil(lisere) + 1;
  c = document.createElement("canvas");
  c.width = pw + 2 * m;
  c.height = ph + 2 * m;
  c.marge = m;
  const g = c.getContext("2d");
  if (lisere) {
    for (let i = 0; i < 16; i++) g.drawImage(cur, m + Math.cos((i * Math.PI) / 8) * lisere, m + Math.sin((i * Math.PI) / 8) * lisere, pw, ph);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = "#f4e6c4";
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "source-over";
  }
  g.drawImage(cur, m, m, pw, ph);
  if (reduites.size > 160) reduites.clear();
  reduites.set(k, c);
  return c;
}

/** La même image réduite, dans la pénombre. */
function assombrie(cle, src, ph, lisere) {
  const k = `${cle}@${ph}@nuit`;
  let c = reduites.get(k);
  if (c) return c;
  const claire = reduite(cle, src, ph, lisere);
  c = document.createElement("canvas");
  c.width = claire.width;
  c.height = claire.height;
  c.marge = claire.marge;
  const g = c.getContext("2d");
  g.drawImage(claire, 0, 0);
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = NUIT;
  g.fillRect(0, 0, c.width, c.height);
  reduites.set(k, c);
  return c;
}

// ---------- Décor ----------

// Vu de la salle, un passage secret est un mur : on ne voit que sa tapisserie.
const estMur = (map, x, y) =>
  x < 0 || y < 0 || x >= map.w || y >= map.h || map.rows[y][x] === "#" || !!map.passages?.some((p) => p.x === x && p.y === y);

/** Repère les salles : les portes (passages d'une case entre deux murs) les séparent. */
function reperer(map) {
  const porte = (x, y) =>
    !estMur(map, x, y) && ((estMur(map, x - 1, y) && estMur(map, x + 1, y)) || (estMur(map, x, y - 1) && estMur(map, x, y + 1)));
  const id = Array.from({ length: map.h }, () => Array(map.w).fill(-1));
  const tailles = [];
  for (let y0 = 0; y0 < map.h; y0++) {
    for (let x0 = 0; x0 < map.w; x0++) {
      if (estMur(map, x0, y0) || porte(x0, y0) || id[y0][x0] >= 0) continue;
      const n = tailles.push(0) - 1;
      const pile = [[x0, y0]];
      id[y0][x0] = n;
      while (pile.length) {
        const [x, y] = pile.pop();
        tailles[n]++;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const X = x + dx, Y = y + dy;
          if (!estMur(map, X, Y) && !porte(X, Y) && id[Y][X] < 0) {
            id[Y][X] = n;
            pile.push([X, Y]);
          }
        }
      }
    }
  }
  return { id, hall: tailles.indexOf(Math.max(...tailles)) };
}

/** La carte telle qu'elle est en ce moment : porte du coffre-fort fermée, ou ouverte. */
const versions = new WeakMap();
function carteActuelle(map, state) {
  if (!map?.vault) return map;
  if (!versions.has(map)) {
    const { x, y, h } = map.vault;
    versions.set(map, ["#", "."].map((c) => ({ ...map, rows: map.rows.map((r, v) => (v >= y && v < y + h ? r.slice(0, x) + c + r.slice(x + 1) : r)) })));
  }
  return versions.get(map)[coffreOuvert(state) ? 1 : 0];
}
const coffreOuvert = (state) => !!state?.vault && state.vault.opened >= state.vault.locks;

/** Colonne du grand hall : un mur d'une seule case, là où le lieu en a. */
const estColonne = (map, x, y) =>
  !!theme(map).colonnes && x > 0 && y > 0 && estMur(map, x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => !estMur(map, x + dx, y + dy));

/** Guichets : pans de mur verticaux qui ne touchent rien d'autre, { x, y, h }. */
function guichets(map) {
  const liste = [];
  for (let x = 1; x < map.w - 1; x++) for (let y = 1; y < map.h - 1; y++) {
    if (!estMur(map, x, y)) continue;
    const y0 = y;
    let seul = !estMur(map, x, y0 - 1);
    for (; y < map.h && estMur(map, x, y); y++) seul &&= !estMur(map, x - 1, y) && !estMur(map, x + 1, y);
    if (seul && y < map.h && y - y0 > 1) liste.push({ x, y: y0, h: y - y0 });
  }
  return liste;
}

function peindre(map, s, trait, nuit, vitres) {
  const c = document.createElement("canvas");
  c.width = Math.ceil((map.w + 2 * MARGE) * s);
  c.height = Math.ceil((map.h + 2 * MARGE) * s);
  const g = c.getContext("2d");
  g.setTransform(s, 0, 0, s, MARGE * s, MARGE * s);
  g.imageSmoothingQuality = "high";
  g.lineCap = g.lineJoin = "round";
  const { id, hall } = reperer(map);
  const lieu = theme(map);
  const coffre = map.vault ? id[map.vault.y - 1][map.vault.x] : -2; // la salle des coffres, blindée
  // Le marbre passe aussi sous les colonnes et entre les guichets
  const cote = (x, y) => id[y]?.[x] === hall || estColonne(map, x, y);
  const marbre = (x, y) => id[y][x] === hall || id[y][x] === coffre || (id[y][x] < 0 && !!lieu.guichets && ((cote(x - 1, y) && cote(x + 1, y)) || (cote(x, y - 1) && cote(x, y + 1))));
  const salle = (x, y) => lieu.salles[Math.max(0, id[y]?.[x] ?? 0) % lieu.salles.length];
  const mur = (x, y) => estMur(map, x, y);
  const face = (x, y) => mur(x, y) && !estColonne(map, x, y) && y >= 0 && y + 1 < map.h && !mur(x, y + 1);
  const rect = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
  const ligne = (pts, l = trait, col = ENCRE) => {
    g.strokeStyle = col;
    g.lineWidth = l;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  const cases = (f) => { for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) f(x, y); };

  // Sol
  g.save();
  g.beginPath();
  g.rect(0, 0, map.w, map.h);
  g.clip();
  rect(0, 0, map.w, map.h, "#c98a4b");
  if (prete(image(lieu.sol))) {
    const t = reduite(lieu.sol, image(lieu.sol), Math.round(PARQUET * s), 0);
    const m = t.marge;
    for (let y = 0; y < map.h; y += PARQUET)
      for (let x = 0; x < map.w; x += PARQUET) g.drawImage(t, m, m, t.width - 2 * m, t.height - 2 * m, x, y, PARQUET + 0.02, PARQUET + 0.02);
  }
  g.restore();
  // Teinte plus chaude, comme sous une lampe
  g.globalCompositeOperation = "multiply";
  rect(0, 0, map.w, map.h, lieu.chaleur);
  g.globalCompositeOperation = "source-over";

  // Autre sol dans la plus grande salle, et dans la salle des coffres
  if (prete(image(lieu.hall))) {
    const t = reduite(lieu.hall, image(lieu.hall), Math.round(PARQUET * s), 0), m = t.marge;
    g.save();
    g.beginPath();
    cases((x, y) => marbre(x, y) && g.rect(x, y, 1, 1));
    g.clip();
    for (let y = 0; y < map.h; y += PARQUET) for (let x = 0; x < map.w; x += PARQUET) g.drawImage(t, m, m, t.width - 2 * m, t.height - 2 * m, x, y, PARQUET + 0.02, PARQUET + 0.02);
    g.restore();
  }

  // Tapis rouge devant chaque sortie, à plat sur le sol
  cases((x, y) => {
    if (map.rows[y][x] !== "E") return;
    const [dx, dy] = x === 0 ? [1, 0] : x === map.w - 1 ? [-1, 0] : y === 0 ? [0, 1] : [0, -1];
    const l = mur(x + 2 * dx, y + 2 * dy) ? 0.9 : 1.7;
    const tapis = (bord, f) => {
      const w = 0.84 - 2 * bord, h = l - 2 * bord, d = 0.04 + bord; // largeur, longueur, distance au mur
      if (dx) rect(dx > 0 ? x + 1 + d : x - d - h, y + 0.5 - w / 2, h, w, f);
      else rect(x + 0.5 - w / 2, dy > 0 ? y + 1 + d : y - d - h, w, h, f);
    };
    tapis(0, ENCRE);
    tapis(trait, "#e0b04a");
    tapis(trait + 0.08, "#a8322c");
    tapis(trait + 0.17, "#c4453a");
  });

  // Ombres franches portées par les murs, vers la droite et vers le bas
  g.fillStyle = "rgba(14,10,24,0.5)";
  g.beginPath();
  cases((x, y) => {
    if (mur(x, y)) return;
    if (mur(x - 1, y)) {
      const haut = mur(x, y - 1) || mur(x - 1, y - 1) ? 0 : 0.42;
      g.moveTo(x, y); g.lineTo(x + 0.42, y + haut); g.lineTo(x + 0.42, y + 1); g.lineTo(x, y + 1); g.closePath();
    }
    if (mur(x, y - 1)) g.rect(x + (mur(x - 1, y) ? 0.42 : 0), y, 1 - (mur(x - 1, y) ? 0.42 : 0), 0.2);
  });
  g.fill();

  // Ombre des armoires, comme celle des murs
  for (const { x, y } of map.closets ?? []) {
    if (mur(x + 1, y)) continue;
    g.fillStyle = "rgba(14,10,24,0.5)";
    g.beginPath();
    g.moveTo(x + 1, y); g.lineTo(x + 1.3, y + 0.2); g.lineTo(x + 1.3, y + 0.5); g.lineTo(x + 1, y + 0.42);
    g.fill();
  }

  // Dessus des murs, presque noir
  cases((x, y) => mur(x, y) && !estColonne(map, x, y) && rect(x, y, 1.02, 1.02, "#1b1c2a"));
  // Guichets : un comptoir d'acajou bordé de laiton
  if (lieu.guichets) for (const { x, y, h } of guichets(map)) {
    rect(x, y, 1, h, nuit ? "#3d2a38" : "#6b2f28");
    g.strokeStyle = nuit ? "#8d7048" : "#d9a648";
    g.lineWidth = 0.07;
    g.strokeRect(x + 0.16, y + 0.18, 0.68, h - FACE - 0.32);
  }

  // Faces des murs : boiseries à moulures, d'un seul tenant sur chaque pan
  const boiserie = image(lieu.mur);
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      if (!face(x, y)) continue;
      const x0 = x;
      while (x + 1 < map.w && face(x + 1, y)) x++;
      const l = x - x0 + 1, h = y + 1 - FACE;
      g.save();
      g.beginPath();
      g.rect(x0, h, l, FACE);
      g.clip();
      rect(x0, h, l, FACE, "#7d95a5");
      if (prete(boiserie)) {
        const t = reduite(lieu.mur, boiserie, Math.round(FACE * s), 0), m = t.marge;
        const n = Math.max(1, Math.round(l / (FACE * lieu.panneau))), w = l / n;
        for (let k = 0; k < n; k++) g.drawImage(t, m, m, t.width - 2 * m, t.height - 2 * m, x0 + k * w, h, w, FACE);
      }
      g.globalCompositeOperation = "multiply";
      for (let k = x0; k <= x; k++) rect(k, h, 1.02, FACE, salle(k, y + 1));
      g.globalCompositeOperation = "source-over";
      // Salle des coffres : des casiers d'acier, chacun avec sa petite serrure
      for (let k = x0; k <= x; k++) if (id[y + 1][k] === coffre) for (let i = 0; i < 6; i++) {
        const X = k + (i % 2) / 2, Y = h + (i >> 1) * (FACE / 3);
        rect(X, Y, 0.52, FACE / 3, ENCRE);
        rect(X + 0.03, Y + 0.03, 0.44, FACE / 3 - 0.05, (k * 5 + i * 3) % 7 ? "#8fa9ad" : "#7a959b");
        rect(X + 0.22, Y + 0.1, 0.08, 0.08, "#e0b04a");
      }
      g.restore();
    }
  }
  // Tableaux décoratifs, puis ombre sur la boiserie à droite des angles
  cases((x, y) => {
    if (!face(x, y)) return;
    const h = y + 1 - FACE;
    const vitre = vitres.some((f) => f.cote === "haut" && f.y === y + 1 && x >= f.x && x < f.x + 2);
    if ((x * 7 + y * 5) % 8 === 0 && !vitre && map.rows[y + 1][x] !== "E" && id[y + 1][x] !== coffre) {
      const i = image(`oeuvre-${1 + (((x >> 2) * 5 + y * 3) % NB_TABLEAUX)}`);
      if (prete(i)) {
        const ph = FACE * 0.72, r = reduite(i.src, i, Math.round(ph * s), 0);
        const w = r.width / s, k = r.height / s;
        g.fillStyle = "rgba(10,8,18,0.5)";
        g.fillRect(x + 0.5 - w / 2 + 0.06, h + 0.12, w - 0.02, k);
        g.drawImage(r, x + 0.5 - w / 2, h + 0.08, w, k);
      }
    }
    if (mur(x - 1, y) && !face(x - 1, y)) {
      g.fillStyle = "rgba(14,10,24,0.5)";
      g.beginPath();
      g.moveTo(x, h); g.lineTo(x + 0.18, h); g.lineTo(x + 0.42, y + 1); g.lineTo(x, y + 1);
      g.fill();
    }
  });

  // Contours
  const plein = (x, y) => mur(x, y) && !estColonne(map, x, y);
  cases((x, y) => {
    if (estColonne(map, x, y)) return;
    if (!plein(x, y)) {
      if (y > 0 && plein(x, y - 1)) ligne([[x, y], [x + 1, y]]);
      if (y + 1 < map.h && plein(x, y + 1)) ligne([[x, y + 1], [x + 1, y + 1]]);
      if (x > 0 && plein(x - 1, y)) ligne([[x, y], [x, y + 1]]);
      if (x + 1 < map.w && plein(x + 1, y)) ligne([[x + 1, y], [x + 1, y + 1]]);
    } else {
      if (face(x, y)) {
        ligne([[x, y + 1 - FACE], [x + 1, y + 1 - FACE]]);
        for (const [vx, cote] of [[x - 1, 0], [x + 1, 1]])
          if (plein(vx, y) && !face(vx, y)) ligne([[x + cote, y + 1 - FACE], [x + cote, y + 1]]);
      }
      // Arête éclairée du dessus des murs
      const bas = face(x, y) ? y + 1 - FACE : y + 1;
      if (y > 0 && !plein(x, y - 1)) ligne([[x, y + 0.07], [x + 1, y + 0.07]], trait * 0.8, "#474a66");
      if (x > 0 && !plein(x - 1, y)) ligne([[x + 0.07, y], [x + 0.07, bas]], trait * 0.8, "#474a66");
    }
  });
  g.strokeStyle = ENCRE;
  g.lineWidth = trait * 2;
  g.strokeRect(0, 0, map.w, map.h);

  if (nuit) {
    g.globalCompositeOperation = "multiply";
    // Un seul tracé par teinte, pour ne pas marquer les joints entre les cases
    for (const [teinte, garder] of [["#6d668f", (x, y) => !mur(x, y) || estColonne(map, x, y)], ["#8781ab", face]]) {
      g.beginPath();
      cases((x, y) => garder(x, y) && g.rect(x, y, 1, 1));
      g.fillStyle = teinte;
      g.fill();
    }
    g.globalCompositeOperation = "source-over";
  }
  peindreFenetres(g, vitres, trait);
  return c;
}

// Fenêtre : deux battants de deux carreaux, sur trois rangs. La lune dessine la même grille au sol.
const FENETRE = 1.84;
const CARREAUX = [0, 0.45, 0.98, 1.43].map((x) => [x, 0.41]); // [décalage, largeur]
const PENTE = 0.5; // la lune entre de biais, vers la droite

/**
 * Fenêtres de la carte : { x, y, h, cote }, avec (x, y) la première case de sol éclairée et h la longueur de la tache de lune.
 * Seuls les murs extérieurs en ont : celui du haut (cote "haut") et celui de gauche ("gauche"), car la lune vient de là.
 * Une fenêtre n'existe que si sa lune tombe en entier sur le sol de la même salle, donc jamais l'une sans l'autre.
 */
function fenetres(map) {
  const { id } = reperer(map);
  const occupe = [...(map.closets ?? []), ...(map.cameras ?? [])];
  /** Longueur de la tache qui tient dans la salle, ou 0. (u, v) : le long du mur, puis en s'en éloignant. */
  const libre = (u, n, cote) => {
    const salle = (U, V) => (cote === "haut" ? id[V]?.[U] : id[U]?.[V]);
    const oeuvre = (U, V) => (cote === "haut" ? map.rows[V]?.[U] : map.rows[U]?.[V]) === "A";
    // Pas de fenêtre cachée derrière une œuvre, une armoire ou une caméra
    for (let V = 1; V < 3; V++) for (let U = u - 1; U < u + 3; U++) if (oeuvre(U, V)) return 0;
    if (occupe.some((o) => (cote === "haut" ? o.y === 1 && o.x >= u && o.x < u + 2 : o.x === 1 && o.y >= u && o.y < u + 3))) return 0;
    for (const h of [4.4, 3.4, 2.4, 2]) {
      let ok = true;
      for (let V = 1; V < 1 + h; V++) for (let U = u; U < u + 0.08 + FENETRE + Math.min(h, V) * PENTE; U++) ok &&= salle(U, V) === n;
      if (ok) return h;
    }
    return 0;
  };
  const liste = [];
  for (const [cote, bout] of [["haut", map.w], ["gauche", map.h]]) {
    const pan = (u) => {
      const [x, y, X, Y] = cote === "haut" ? [u, 1, u, 0] : [1, u, 0, u];
      return u < bout && map.rows[Y][X] === "#" && id[y][x] >= 0 ? id[y][x] : -1;
    };
    for (let u = 0; u < bout; u++) {
      const n = pan(u);
      if (n < 0) continue;
      const u0 = u;
      while (pan(u + 1) === n) u++;
      const l = u - u0 + 1, combien = Math.max(1, Math.floor(l / 5));
      for (let k = 0; k < combien; k++) {
        // La place la plus proche du premier tiers de chaque travée, dans la travée
        const a = u0 + Math.round((l * k) / combien), b = u0 + Math.round((l * (k + 1)) / combien) - 2;
        const ideal = a + (b - a) * 0.3;
        const places = Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i)
          .map((U) => ({ u: U, h: libre(U, n, cote) }))
          .filter((f) => f.h)
          // Deux taches de lune ne se croisent pas
          .filter((f) => cote === "haut" || !liste.some((o) => o.cote === "haut" && id[1][o.x] === n && o.x < f.h + 2))
          .sort((f, g) => g.h - f.h || Math.abs(f.u - ideal) - Math.abs(g.u - ideal));
        if (places[0]) liste.push({ cote, h: places[0].h, x: cote === "haut" ? places[0].u : 1, y: cote === "haut" ? 1 : places[0].u });
      }
    }
  }
  return liste;
}

/** Fenêtres peintes par-dessus la boiserie, carreaux éclairés par la lune. */
function peindreFenetres(g, liste, trait) {
  for (const { x, y, cote } of liste) {
    g.strokeStyle = ENCRE;
    g.lineWidth = trait;
    if (cote === "gauche") {
      // Vue de profil, dans l'épaisseur du mur
      const a = y + 0.08;
      g.fillStyle = "#2a3550";
      g.fillRect(x - 0.34, a, 0.3, FENETRE);
      g.strokeRect(x - 0.34, a, 0.3, FENETRE);
      g.fillStyle = "#c4d8ec";
      for (const [dy, w] of CARREAUX) g.fillRect(x - 0.27, a + dy + 0.03, 0.16, w - 0.04);
      continue;
    }
    const a = x + 0.08, haut = y - FACE + 0.03, h = FACE - 0.13;
    g.fillStyle = "#2a3550";
    g.fillRect(a, haut, FENETRE, h);
    g.strokeRect(a, haut, FENETRE, h);
    for (const [dx, w] of CARREAUX)
      for (let j = 0; j < 3; j++) {
        g.fillStyle = ["#a9c6e6", "#c4d8ec", "#e6e9dc"][j];
        g.fillRect(a + dx + 0.03, haut + 0.03 + (j * h) / 3, w - 0.04, h / 3 - 0.05);
      }
  }
}

/** Taches de lune : chaque carreau, projeté au sol depuis le pied de sa fenêtre. */
function lune(liste) {
  const t = new Path2D();
  for (const { x, y, h, cote } of liste) {
    // (u, v) : le long du mur, puis en s'en éloignant
    const point = (u, v) => (cote === "haut" ? [x + u, y + v] : [x + v, y + u]);
    for (const [du, w] of CARREAUX)
      for (let j = 0; j < 3; j++) {
        const a = 0.08 + du, d = (j * h) / 3, f = d + h / 3 - 0.09;
        t.moveTo(...point(a + d * PENTE, d));
        t.lineTo(...point(a + w + d * PENTE, d));
        t.lineTo(...point(a + w + f * PENTE, f));
        t.lineTo(...point(a + f * PENTE, f));
        t.closePath();
      }
  }
  return t;
}

// ---------- Lumière ----------

/** Distance parcourue par un rayon avant un mur ; monte un peu sur la face des murs du fond. */
function rayon(map, x, y, dx, dy, max) {
  let cx = Math.floor(x), cy = Math.floor(y);
  const px = dx > 0 ? 1 : -1, py = dy > 0 ? 1 : -1;
  const ix = dx ? Math.abs(1 / dx) : Infinity, iy = dy ? Math.abs(1 / dy) : Infinity;
  let tx = dx ? (dx > 0 ? cx + 1 - x : x - cx) * ix : Infinity;
  let ty = dy ? (dy > 0 ? cy + 1 - y : y - cy) * iy : Infinity;
  for (;;) {
    const vertical = ty < tx;
    const t = vertical ? ty : tx;
    if (t >= max) return max;
    if (vertical) { cy += py; ty += iy; } else { cx += px; tx += ix; }
    if (estMur(map, cx, cy)) return vertical && py < 0 && iy < 1.4 ? Math.min(max, t + FACE * iy) : t;
  }
}

export function createRenderer(canvas) {
  const ecran = canvas.getContext("2d");
  const plein = document.createElement("canvas").getContext("2d"); // la scène en pleine lumière
  let ctx = ecran; // là où l'on dessine en ce moment
  const shown = new Map(); // positions lissées par entité
  let last = performance.now();
  let layout = { s: 1, ox: 0, oy: 0 };
  const decors = new Map(); // un décor peint par taille de case : plan entier, vue rapprochée, visée
  let decor = null; // { map, s, chargees, jour, nuit, lune }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
  }

  let clac = null; // dernier verrou du coffre ouvert sous nos yeux : { opened, at }

  let net = false; // au replay, les positions sont déjà fluides
  function smooth(id, x, y, dt) {
    let p = shown.get(id);
    if (!p || Math.hypot(p.x - x, p.y - y) > 3) {
      p = { x, y, marche: 0 };
      shown.set(id, p);
    }
    const k = net ? 1 : Math.min(1, dt * 12);
    const dx = (x - p.x) * k, dy = (y - p.y) * k;
    p.x += dx;
    p.y += dy;
    // Avance l'animation des pas selon la distance parcourue
    const v = Math.hypot(dx, dy);
    p.bouge = v > dt * 0.4;
    p.marche = p.bouge ? p.marche + v : 0;
    if (p.bouge) { p.dx = dx; p.dy = dy; }
    return p;
  }

  /** Convertit un point de l'écran (clientX/Y) en case de la carte. */
  function toTile(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const dpr = canvas.width / r.width;
    const px = (clientX - r.left) * dpr;
    const py = (clientY - r.top) * dpr;
    return { x: (px - layout.ox) / layout.s, y: (py - layout.oy) / layout.s };
  }

  function faisceau(map, g, p, range, half) {
    const a = Math.atan2(g.fy, g.fx);
    const n = Math.ceil(half * 40);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    for (let i = 0; i <= n; i++) {
      const b = a - half + (2 * half * i) / n;
      const dx = Math.cos(b), dy = Math.sin(b);
      const d = rayon(map, p.x, p.y, dx, dy, range);
      ctx.lineTo(p.x + dx * d, p.y + dy * d);
    }
    ctx.closePath();
  }

  function contourTexte(txt, x, y, taille, remplir, police = TITRE) {
    ctx.font = `${taille}px ${police}`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.strokeStyle = ENCRE;
    ctx.lineWidth = taille * 0.22;
    ctx.strokeText(txt, x, y);
    ctx.fillStyle = remplir;
    ctx.fillText(txt, x, y);
  }

  /** Étoile d'onomatopée. */
  function eclat(x, y, rx, ry, fill, l) {
    ctx.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2, k = i % 2 ? 0.74 : 1;
      ctx.lineTo(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = ENCRE;
    ctx.lineWidth = l;
    ctx.stroke();
  }

  /** Tout ce que voit une caméra, arrêté par les murs. */
  function champCamera(map, c, range) {
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const dx = Math.cos((i * Math.PI) / 45), dy = Math.sin((i * Math.PI) / 45);
      const d = rayon(map, c.x + 0.5, c.y + 0.5, dx, dy, range);
      ctx.lineTo(c.x + 0.5 + dx * d, c.y + 0.5 + dy * d);
    }
    ctx.closePath();
  }

  function cible(x, y, now, trait) {
    for (const [l, col] of [[trait * 5, ENCRE], [trait * 2.6, "#ffe14d"]]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = l;
      ctx.beginPath();
      ctx.arc(x, y, 0.8 + 0.12 * Math.sin(now / 180), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** Taille d'une case en pixels de page si tout le plan est affiché. */
  const wholeTile = (map) => Math.min(canvas.clientWidth / map.w, canvas.clientHeight / map.h);

  /**
   * opts: { map, state, config, youId, thiefIsYou, showNames, replay: { trail, thief, coins } (voir film.js),
   *         focus: {x, y, size} (vue rapprochée), path (trait du joueur), aim: "coin" | "camera" | "locksmith" }
   */
  function draw(opts) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    const { state, config, youId } = opts, map = carteActuelle(opts.map, state);
    const W = canvas.width;
    const H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!map || !W || !H) return;

    const dpr = window.devicePixelRatio || 1;
    const entier = Math.min(W / (map.w + 2 * MARGE), H / (map.h + 2 * MARGE));
    const vise = opts.focus;
    const s = vise ? Math.max(entier, Math.min(W, H) / vise.size) : entier;
    // La vue rapprochée suit le joueur sans dépasser les bords du plan
    const placer = (ecranPx, n, centre) =>
      Math.round(n * s <= ecranPx ? (ecranPx - n * s) / 2 : Math.min(MARGE * s, Math.max(ecranPx - (n + MARGE) * s, ecranPx / 2 - centre * s)));
    const ox = placer(W, map.w, vise?.x ?? 0);
    const oy = placer(H, map.h, vise?.y ?? 0);
    layout = { s, ox, oy };
    const trait = Math.max(0.045, (1.1 * dpr) / s);
    const chargees = DECOR.filter((n) => prete(image(n))).length;
    decor = decors.get(s);
    if (!decor || decor.map !== map || decor.chargees !== chargees) {
      const vitres = fenetres(map);
      decor = { map, s, chargees, jour: peindre(map, s, trait, false, vitres), nuit: peindre(map, s, trait, true, vitres), lune: lune(vitres) };
      if (decors.size > 3) decors.clear();
      decors.set(s, decor);
    }
    const fond = (c) => ctx.drawImage(c, -MARGE, -MARGE, c.width / s, c.height / s);
    ctx.setTransform(s, 0, 0, s, ox, oy);

    // Au replay, on rallume tout le musée
    const rejoue = opts.replay;
    let sombre = !rejoue; // on compose la pénombre, ou la pleine lumière
    net = !!rejoue;
    const gardes = (state?.guards ?? []).map((g) => ({ g, p: smooth(g.id, g.x, g.y, dt) }));
    // Un garde étourdi ne voit rien : pas de lumière devant lui
    const lampes = !config || rejoue ? [] : gardes.flatMap(({ g, p }) => g.stunned ? [] : [
      { g, p, range: config.passiveRange, half: config.passiveHalfAngle, force: 0.55, jaune: 0.06 },
      ...(g.flash ? [{ g, p, range: config.flashRange, half: config.flashHalfAngle, force: 1, jaune: 0.2 }] : []),
    ]);
    /** Un personnage dont les pieds sont dans un faisceau est éclairé de la tête aux pieds. */
    const eclairage = (p) => Math.max(0, ...lampes.map((l) => {
      const dx = p.x - l.p.x, dy = p.y - l.p.y, d = Math.hypot(dx, dy);
      if (p === l.p || d > l.range) return 0;
      if (d < 0.05) return l.force;
      const ecart = Math.acos(Math.max(-1, Math.min(1, (dx * l.g.fx + dy * l.g.fy) / d / (Math.hypot(l.g.fx, l.g.fy) || 1))));
      return ecart <= l.half && rayon(map, l.p.x, l.p.y, dx / d, dy / d, d) >= d ? l.force : 0;
    }));

    // Personnages et œuvres sont triés de haut en bas, comme sur une planche
    const taille = Math.max(2.6, (40 * dpr) / s);
    const poser = (cle, src, x, bas, h, miroir, angle = 0, lisere = 0, lumiere = 0) => {
      const ph = Math.round(h * s), claire = reduite(cle, src, ph, lisere * dpr);
      const c = sombre ? assombrie(cle, src, ph, lisere * dpr) : claire;
      ctx.save();
      ctx.translate(x, bas);
      ctx.rotate(angle);
      if (miroir) ctx.scale(-1, 1);
      const cadre = [-c.width / s / 2, -(c.height - c.marge) / s, c.width / s, c.height / s];
      ctx.drawImage(c, ...cadre);
      if (sombre && lumiere) {
        ctx.globalAlpha = lumiere;
        ctx.drawImage(claire, ...cadre);
      }
      ctx.restore();
    };
    // Aplats dessinés à la main : même pénombre que les images
    const aplat = (clair, nuit) => (sombre ? nuit : clair);
    const scene = [];
    const vedettes = [], noms = [], alertes = []; // par-dessus les lumières

    state?.arts.forEach((a, i) => {
      const h = Math.max(1.75, (26 * dpr) / s), cx = a.x + 0.5, bas = a.y + 0.55;
      if (i === state.star && !a.stolen) vedettes.push([cx, bas - h - (estObjet(i, map) ? 0.5 : 0.1)]);
      const vole = (y, taille) => {
        ctx.save();
        ctx.translate(cx, y);
        ctx.rotate(-0.2);
        contourTexte("VOLÉ !", 0, 0, taille, "#e8553f");
        ctx.restore();
      };
      // Objet précieux, sur un socle de marbre
      if (estObjet(i, map)) {
        scene.push({ y: a.y + 0.7, f() {
          const u = h / 1.75, haut = a.y + 0.92 - 0.62 * u;
          for (const [w, y, k, f] of [
            [0.8, haut + 0.1 * u, 0.44, aplat("#b9ab9b", "#807875")],
            [0.96, haut, 0.12, aplat("#e6dccb", "#9d9695")],
            [0.96, haut + 0.52 * u, 0.12, aplat("#cdbfae", "#8d8382")],
          ]) {
            ctx.fillStyle = f;
            ctx.strokeStyle = ENCRE;
            ctx.lineWidth = trait;
            ctx.fillRect(cx - (w * u) / 2, y, w * u, k * u);
            ctx.strokeRect(cx - (w * u) / 2, y, w * u, k * u);
          }
          const nom = imageOeuvre(i, map);
          if (a.stolen) vole(haut - 0.12 * u, h * 0.3);
          else if (prete(image(nom))) {
            const { naturalWidth: L, naturalHeight: H } = image(nom);
            poser(nom, image(nom), cx, haut + 0.05 * u, Math.min(1.35, (1.75 * H) / L) * u, false, 0, 1);
          }
        } });
        return;
      }
      scene.push({ y: a.y + 0.7, f() {
        // Chevalet
        for (const [l, col] of [[trait * 4.5, ENCRE], [trait * 2.2, aplat("#8a5a34", "#604031")]]) {
          ctx.strokeStyle = col;
          ctx.lineWidth = l;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(cx - h * 0.18, bas - 0.2); ctx.lineTo(cx - h * 0.32, bas + 0.42);
          ctx.moveTo(cx + h * 0.18, bas - 0.2); ctx.lineTo(cx + h * 0.32, bas + 0.42);
          ctx.stroke();
        }
        const img = image(imageOeuvre(i, map));
        if (!a.stolen && prete(img)) return poser(img.src, img, cx, bas, h, false, 0, 1);
        if (prete(img)) {
          // Même cadre, toile découpée
          poser(img.src, img, cx, bas, h, false, 0, 1);
          const w = (h * img.naturalWidth) / img.naturalHeight;
          ctx.fillStyle = "#15151f";
          const [tx, ty, tw, th] = TOILES[(i >> 1) % NB_TABLEAUX];
          ctx.fillRect(cx - w / 2 + tx * w, bas - h + ty * h, tw * w, th * h);
        }
        vole(bas - h * 0.42, h * 0.34);
      } });
    });

    // Tapisserie des passages secrets : devant le voleur qui s'y glisse
    for (const { x, y } of map.passages ?? []) scene.push({ y: y + 0.98, f() {
      const haut = y + 1 - FACE;
      ctx.strokeStyle = ENCRE;
      ctx.lineWidth = trait;
      for (const [X, Y, w, h, col] of [
        [x + 0.08, y + 0.04, 0.84, 0.14, aplat("#a8322c", "#6d2a35")], // l'autre côté, vu de dessus
        [x + 0.1, haut + 0.06, 0.8, FACE - 0.08, aplat("#e0b04a", "#98794a")],
        [x + 0.17, haut + 0.1, 0.66, FACE - 0.2, aplat("#b5332c", "#752a35")],
        [x + 0.02, haut, 0.96, 0.09, aplat("#8a5a34", "#5a4036")],
      ]) {
        ctx.fillStyle = col;
        ctx.fillRect(X, Y, w, h);
        ctx.strokeRect(X, Y, w, h);
      }
      if (prete(image("objet-bouclier"))) poser("objet-bouclier", image("objet-bouclier"), x + 0.5, y + 0.88, 0.5, false);
    } });

    // Colonnes de marbre : le socle, le fût cannelé, puis le chapiteau
    map.rows.forEach((ligne, y) => [...ligne].forEach((_, x) => {
      if (!estColonne(map, x, y)) return;
      scene.push({ y: y + 0.95, f() {
        const pierre = aplat("#efe4c8", "#a29aa0"), ombre = aplat("#c9b78f", "#81767f"), or = aplat("#e0b04a", "#98794a");
        ctx.fillStyle = "rgba(14,10,24,0.45)";
        ctx.fillRect(x + 0.95, y + 0.62, 0.35, 0.36);
        for (const [X, Y, w, h, f] of [
          [0.06, 0.7, 0.88, 0.28, ombre], [0.12, 0.6, 0.76, 0.14, pierre], // socle
          [0.2, -0.42, 0.6, 1.04, pierre], // fût
          [0.14, -0.5, 0.72, 0.12, or], [0.02, -0.72, 0.96, 0.24, pierre], // chapiteau
        ]) {
          ctx.fillStyle = f;
          ctx.fillRect(x + X, y + Y, w, h);
          if (h > 1) { ctx.fillStyle = ombre; ctx.fillRect(x + 0.6, y + Y, 0.2, h); }
          ctx.strokeStyle = ENCRE;
          ctx.lineWidth = trait;
          ctx.strokeRect(x + X, y + Y, w, h);
        }
        ctx.strokeStyle = ombre;
        ctx.beginPath();
        for (const u of [0.34, 0.47]) { ctx.moveTo(x + u, y - 0.34); ctx.lineTo(x + u, y + 0.55); }
        ctx.stroke();
      } });
    }));

    // Porte du coffre-fort
    if (map.vault && state?.vault) {
      const { opened } = state.vault;
      if (!clac || clac.map !== opts.map || opened < clac.opened) clac = { map: opts.map, opened, at: -Infinity };
      else if (opened > clac.opened) clac = { map: opts.map, opened, at: now };
      scene.push({ y: map.vault.y + map.vault.h - 0.02, f: () => porteCoffre(map.vault, state.vault, trait, now, sombre) });
      const age = (now - clac.at) / 1000;
      if (age < 1.6) alertes.push(() => {
        const k = Math.max(1, (22 * dpr) / s) * Math.min(1, 0.5 + age * 6), x = map.vault.x + 0.5, y = map.vault.y - 2.4;
        ctx.globalAlpha = Math.min(1, (1.6 - age) * 3);
        eclat(x, y, 2.3 * k, 1.05 * k, "#ff5a4a", trait * 1.5);
        contourTexte(coffreOuvert(state) ? "OUVERT !" : "CLAC !", x, y + 0.3 * k, 0.85 * k, "#ffe14d");
        ctx.globalAlpha = 1;
      });
    }

    // Placards, caméras et grilles
    const accessoire = (nom, x, bas, h, tri) => scene.push({ y: tri, f: () => prete(image(nom)) && poser(nom, image(nom), x, bas, h, false, 0, 1) });
    const fermee = (d) => state?.locks.some((l) => l.x === d.x && l.y === d.y);
    for (const c of map.closets ?? []) {
      // Adossée au mur et dessinée comme lui : le dessus, puis la façade
      scene.push({ y: c.y + 0.3, f: () => prete(image("objet-armoire")) && poser("objet-armoire", image("objet-armoire"), c.x + 0.5, c.y + 0.42, 1.42, false) });
    }
    for (const c of map.cameras ?? []) accessoire("objet-camera", c.x + 0.5, c.y + 0.1, Math.max(0.8, (14 * dpr) / s), c.y);
    for (const d of map.doors ?? []) if (fermee(d)) accessoire("objet-grille", d.x + 0.5, d.y + 0.98, 1.5, d.y + 0.9);

    /** dessin(vue) : image de profil (vers la droite), de face ou de dos. */
    const personnage = (p, fx, fy, cle, dessin, halo) => {
      if (Math.abs(fx) > Math.abs(fy) * 0.3) p.cote = Math.sign(fx);
      // On garde le profil un peu plus longtemps, pour ne pas clignoter dans les diagonales
      const seuil = p.vue === "" ? 0.6 : 1;
      p.vue = Math.abs(fx) > Math.abs(fy) * seuil ? "" : fy < 0 ? "-dos" : "-face";
      const img = dessin(p.vue);
      const miroir = p.vue === "" && p.cote === -1;
      const bas = p.y + 0.42;
      const pas = p.bouge ? Math.sin((p.marche * Math.PI) / 0.55) : 0;
      const w = taille * 0.3;
      ctx.fillStyle = "rgba(8,6,16,0.55)";
      ctx.beginPath();
      ctx.ellipse(p.x + 0.12, bas - 0.03, w * 1.15, w * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      if (halo) {
        for (const [l, col] of [[trait * 3.6, ENCRE], [trait * 2, halo]]) {
          ctx.strokeStyle = col;
          ctx.lineWidth = l;
          ctx.beginPath();
          ctx.ellipse(p.x, bas - 0.03, w * 1.1, w * 0.38, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      if (img && (img.width || prete(img))) poser(cle + p.vue, img, p.x, bas - Math.abs(pas) * 0.07, taille, miroir, pas * 0.035, 1.3, sombre ? eclairage(p) : 0);
      return bas - taille;
    };

    /** Minuteur au-dessus d'une tête : un cadran qui se remplit. */
    const minuteur = (x, haut, part, couleur, signe = "") => {
      const k = Math.max(taille / 2.6, (20 * dpr) / s), r = 0.5 * k, y = Math.max(r * 1.2, haut - 0.35 * k);
      const disque = (rayon, col, de = 0, a = Math.PI * 2) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, rayon, de, a);
        ctx.fill();
      };
      disque(r * 1.2, ENCRE);
      disque(r, "#fffaf0");
      disque(r, couleur, -Math.PI / 2, -Math.PI / 2 + Math.min(1, part) * Math.PI * 2);
      if (signe) contourTexte(signe, x, y + 0.27 * k, 0.75 * k, "#ffe14d");
    };

    /** Garde assis par terre, étoiles autour de la tête. */
    const assomme = (p, couleur) => {
      const h = taille * 0.66, bas = p.y + 0.5, img = garde(couleur, "-assomme");
      ctx.fillStyle = "rgba(8,6,16,0.55)";
      ctx.beginPath();
      ctx.ellipse(p.x, bas - 0.06, h * 0.56, h * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      if (img) poser(couleur + "-assomme", img, p.x, bas, h, false, 0, 1.3, sombre ? eclairage(p) : 0);
      if (ctx === ecran && prete(image("objet-etoile"))) alertes.push(() => {
        const etoile = reduite("objet-etoile", image("objet-etoile"), Math.max(4, Math.round(0.15 * taille * s)), 0);
        const w = etoile.width / s, e = etoile.height / s;
        for (let i = 0; i < 5; i++) {
          const a = now / 420 + (i * Math.PI * 2) / 5;
          ctx.drawImage(etoile, p.x - 0.18 * h + Math.cos(a) * 0.4 * h - w / 2, bas - h * 0.98 + Math.sin(a) * 0.13 * h - e / 2, w, e);
        }
      });
      return bas - h * 1.12;
    };

    for (const { g, p } of gardes) {
      const couleur = COLORS[g.color % COLORS.length];
      scene.push({ y: p.y, f() {
        const haut = g.knocked ? assomme(p, couleur) : personnage(p, g.fx, g.fy, couleur, (v) => garde(couleur, v), g.id === youId ? "#fff" : null);
        if (opts.showNames && ctx === ecran) noms.push({ nom: g.name, talent: POWERS[g.power]?.image, x: p.x, y: Math.max(0.3, haut - 0.12) });
        if (ctx !== ecran) return;
        const k = taille / 2.6;
        if (g.stunned && !g.knocked) alertes.push(() => contourTexte(state.smokes.length ? "?!" : "Zzz", p.x + 0.7 * k, haut + 0.5 * k, 0.7 * k, "#ffe14d"));
        if (g.searching) alertes.push(() => minuteur(p.x, haut, g.searching.progress, "#f0a92e"));
      } });
      // Le maître-chien ne se promène jamais seul
      if (g.power === "dog" && prete(image("chien"))) {
        const cote = p.cote ?? 1, h = taille * 0.4;
        scene.push({ y: p.y + 0.05, f: () => poser("chien", image("chien"), p.x + cote * taille * 0.36, p.y + 0.5, h, cote < 0, g.sniffing ? Math.sin(now / 70) * 0.05 : 0, 1, sombre ? eclairage(p) : 0) });
      }
    }

    // Voleur (seulement s'il est envoyé : repéré, ou vue du voleur)
    if (state?.thief && !rejoue) {
      const p = smooth("thief", state.thief.x, state.thief.y, dt);
      const cache = state.you?.hidden;
      scene.push({ y: p.y + (cache ? 0.2 : 0), f() {
        ctx.save();
        if (cache) {
          // Dans l'armoire, contre le mur : son joueur seul le devine
          ctx.globalAlpha = 0.5;
          ctx.translate(0, -0.45);
        }
        const haut = personnage(p, p.dx ?? 0, p.dy ?? 0.01, "voleur", (v) => image(`voleur${v}`), opts.thiefIsYou ? "#fff" : null);
        ctx.restore();
        if (ctx !== ecran) return;
        const { lit, steal } = state.thief, ecart = lit && steal ? 0.65 * Math.max(taille / 2.6, (20 * dpr) / s) : 0;
        if (steal) alertes.push(() => minuteur(p.x + ecart, haut, steal, "#4fc45e"));
        // Dans la lumière d'un garde : quand le cadran rouge est plein, il est pris
        if (lit) alertes.push(() => minuteur(p.x - ecart, haut, lit, "#ff3b2e", "!"));
        else if (!opts.thiefIsYou) alertes.push(() => {
          const k = taille / 2.6;
          eclat(p.x, haut - 0.42 * k, 0.5 * k, 0.5 * k, "#ffe14d", trait);
          contourTexte("!", p.x, haut - 0.2 * k, 0.65 * k, "#ff5a4a");
        });
      } });
    } else if (!rejoue) {
      shown.delete("thief");
    }

    // Reconstitution : le voleur, et le chemin qu'il a pris
    if (rejoue) {
      const { trail, coins } = rejoue, hidden = rejoue.thief.hidden;
      for (const c of coins) if (prete(image("objet-piece"))) scene.push({ y: c.y, f: () => poser("objet-piece", image("objet-piece"), c.x, c.y + 0.4, 0.9, false, 0, 1) });
      const p = smooth("thief", rejoue.thief.x, rejoue.thief.y, dt);
      scene.push({ y: -1, f() {
        // Tout le chemin en discret, les derniers pas bien visibles
        ctx.lineJoin = ctx.lineCap = "round";
        ctx.setLineDash([0.3, 0.32]);
        for (const [pas, alpha] of [[trail, 0.4], [trail.slice(-44), 1]])
          for (const [l, col] of [[0.26, ENCRE], [0.15, "#ff4a3a"]]) {
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = col;
            ctx.lineWidth = l;
            ctx.beginPath();
            pas.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.stroke();
          }
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
      } });
      scene.push({ y: p.y + (hidden ? 0.2 : 0), f() {
        ctx.save();
        if (hidden) {
          ctx.globalAlpha = 0.6;
          ctx.translate(0, -0.45);
        }
        personnage(p, p.dx ?? 0, p.dy ?? 0.01, "voleur", (v) => image(`voleur${v}`), "#ff4a3a");
        ctx.restore();
      } });
    }

    scene.sort((a, b) => a.y - b.y);
    const composer = (cible, nuit) => {
      ctx = cible;
      sombre = nuit;
      ctx.setTransform(s, 0, 0, s, ox, oy);
      fond(nuit ? decor.nuit : decor.jour);
      sorties(map, state?.openExits ?? [], config?.exitRange ?? 1.6, trait, now, dpr, nuit);
      scene.forEach((e) => e.f());
    };
    if (!rejoue) {
      if (plein.canvas.width !== W || plein.canvas.height !== H) {
        plein.canvas.width = W;
        plein.canvas.height = H;
      }
      composer(plein, false);
    }
    // Au replay, on rallume tout le musée
    composer(ecran, !rejoue);
    sombre = false; // ce qui suit passe par-dessus la pénombre

    if (!rejoue) {
      const allumer = (force) => {
        ctx.globalAlpha = force;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(plein.canvas, 0, 0);
        ctx.setTransform(s, 0, 0, s, ox, oy);
      };
      ctx.save();
      ctx.clip(decor.lune);
      allumer(0.55);
      ctx.restore();
      for (const { g, p, range, half, force, jaune } of lampes) {
        ctx.save();
        faisceau(map, g, p, range, half);
        ctx.clip();
        allumer(force);
        ctx.globalAlpha = jaune;
        ctx.fillStyle = "#ffe9a0";
        ctx.fillRect(0, 0, map.w, map.h);
        ctx.restore();
      }
      if (config) for (const c of state?.cams ?? []) {
        ctx.save();
        champCamera(map, c, config.cameraRange);
        ctx.clip();
        allumer(0.8);
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = "#7fd0ff";
        ctx.fillRect(0, 0, map.w, map.h);
        ctx.restore();
        champCamera(map, c, config.cameraRange);
        ctx.strokeStyle = "#7fd0ff";
        ctx.lineWidth = trait;
        ctx.stroke();
      }
    }

    // Traces flairées par un chien, de plus en plus effacées
    for (const f of state?.footprints ?? []) {
      ctx.globalAlpha = Math.max(0.25, 1 - f.age / 14);
      ctx.fillStyle = "#ffc46b";
      ctx.strokeStyle = ENCRE;
      ctx.lineWidth = trait * 0.7;
      for (const [dx, dy] of [[-0.13, 0], [0.13, 0.14]]) {
        ctx.beginPath();
        ctx.ellipse(f.x + dx, f.y + dy, 0.1, 0.17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Le trait dessiné : seulement sur le téléphone de celui qui l'a tracé
    if (opts.path?.length > 1) {
      ctx.lineJoin = ctx.lineCap = "round";
      for (const [l, col] of [[0.3, ENCRE], [0.16, opts.thiefIsYou ? "#ff8a5c" : "#fffaf0"]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = l;
        ctx.setLineDash([0.02, 0.42]);
        ctx.beginPath();
        opts.path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    for (const c of state?.searched ?? []) contourTexte("VIDE !", c.x + 0.5, c.y - 0.5, 0.8, "#ffe14d");
    const victime = state?.guards.find((g) => g.id === state.you?.bonkTarget);
    if (victime) cible(victime.x, victime.y, now, trait);
    if (opts.aim === "camera") for (const c of map.cameras) cible(c.x + 0.5, c.y - 0.2, now, trait);
    if (opts.aim === "locksmith") for (const d of map.doors) cible(d.x + 0.5, d.y + 0.5, now, trait);
    if (opts.aim === "coin" && state?.thief && config) {
      ctx.strokeStyle = "#ffe14d";
      ctx.lineWidth = trait * 2.5;
      ctx.setLineDash([0.4, 0.3]);
      ctx.beginPath();
      ctx.arc(state.thief.x, state.thief.y, config.coinRange, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Fumigène : un nuage de bande dessinée, cerné d'encre
    for (const c of state?.smokes ?? []) {
      ctx.globalAlpha = Math.min(0.95, c.left);
      const bulles = Array.from({ length: 8 }, (_, i) => {
        const a = i * 0.785 + now / 1800, r = i % 2 ? 1 : 1.2;
        return [c.x + Math.cos(a) * r, c.y - 0.4 + Math.sin(a) * r * 0.8, 0.75];
      });
      bulles.push([c.x, c.y - 0.4, 1.1]);
      for (const [marge, col] of [[trait * 1.6, ENCRE], [0, "#e9e4da"]]) {
        ctx.fillStyle = col;
        for (const [x, y, r] of bulles) {
          ctx.beginPath();
          ctx.arc(x, y, r + marge, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      contourTexte("POUF !", c.x, c.y - 0.1, 1, "#ffe14d");
      ctx.globalAlpha = 1;
    }
    alertes.forEach((f) => f());

    // L'œuvre vedette : une grosse étoile qui flotte au-dessus d'elle
    if (prete(image("objet-etoile"))) for (const [x, y] of vedettes) {
      const h = Math.max(0.95, (17 * dpr) / s) * (1 + 0.08 * Math.sin(now / 260));
      poser("objet-etoile", image("objet-etoile"), x, Math.max(h, y + 0.12 + 0.08 * Math.sin(now / 420)), h, false, 0.12 * Math.sin(now / 600), 1);
    }

    // Coup de matraque
    for (const b of state?.bonks ?? []) {
      const k = Math.max(1, (24 * dpr) / s) * Math.min(1, 0.4 + b.age * 6), y = Math.max(1.1 * k, b.y - taille * 1.05);
      const x = Math.min(map.w - 2 * k, Math.max(2 * k, b.x));
      ctx.globalAlpha = Math.min(1, (1.5 - b.age) * 3);
      eclat(x, y, 2 * k, 1.05 * k, "#ff5a4a", trait * 1.5);
      if (prete(image("objet-matraque"))) poser("objet-matraque", image("objet-matraque"), x + 1.5 * k, y + 0.2 * k, 1.5 * k, true, Math.max(0, 0.5 - b.age * 4), 1);
      contourTexte("BONK !", x - 0.1 * k, y + 0.32 * k, 0.95 * k, "#ffe14d");
      ctx.globalAlpha = 1;
    }

    // Les noms passent par-dessus tout, empilés quand des gardes se serrent
    ctx.font = `0.52px ${LETTRES}`;
    noms.sort((a, b) => b.y - a.y).forEach((n, i) => {
      n.w = ctx.measureText(n.nom).width + (n.talent ? 0.95 : 0.3);
      for (const m of noms.slice(0, i))
        if (Math.abs(m.x - n.x) < (m.w + n.w) / 2 && Math.abs(m.y - n.y) < 0.6) {
          if (m.y - 0.64 >= 0.45) n.y = m.y - 0.64;
          else [n.x, n.y] = [m.x + (m.w + n.w) / 2 + 0.06, m.y]; // plus de place en haut : à côté
        }
    });
    for (const n of noms) etiquette(n, trait);

    // Bruits : onde floue et onomatopée
    for (const n of state?.noises ?? []) {
      const t = Math.min(1, n.age / (config?.noiseLife ?? 1.6));
      const k = Math.max(1, (22 * dpr) / s);
      ctx.globalAlpha = 1 - t * t;
      ctx.strokeStyle = "#ff5a4a";
      ctx.lineWidth = trait * 2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 0.3 + t * 1.6, 0, Math.PI * 2);
      ctx.stroke();
      const graine = Math.abs(Math.round(n.x * 97 + n.y * 57));
      const gonfle = Math.min(1, 0.5 + n.age * 5);
      ctx.save();
      ctx.translate(n.x, n.y);
      ctx.rotate(((graine % 7) - 3) * 0.07);
      ctx.scale(gonfle * k, gonfle * k);
      contourTexte(BRUITS[graine % BRUITS.length], 0, 0.2, 0.62, "#ffe14d");
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  function sorties(map, ouvertes, zone, trait, now, dpr, sombre) {
    const ouverte = (x, y) => ouvertes.some((e) => e.x === x && e.y === y);
    map.rows.forEach((ligne, y) => [...ligne].forEach((c, x) => c === "E" && porteSortie(map, x, y, ouverte(x, y), zone, trait, now, dpr, sombre)));
  }

  /**
   * Porte encastrée dans son mur et vue du même angle que lui : de face dans la boiserie du mur du haut,
   * par le dessus dans les autres, dont on ne voit que l'épaisseur.
   */
  function porteSortie(map, x, y, ouverte, zone, trait, now, dpr, sombre) {
    const cote = x === map.w - 1 ? [1, 0] : x === 0 ? [-1, 0] : y === 0 ? [0, -1] : [0, 1];
    const nuit = (clair, fonce) => (sombre ? fonce : clair);
    const boite = (X, Y, w, h, f) => {
      ctx.fillStyle = f;
      ctx.fillRect(X, Y, w, h);
      ctx.strokeRect(X, Y, w, h);
    };
    ctx.strokeStyle = ENCRE;
    ctx.lineWidth = trait;
    // Zone verte au sol, côté salle, quand la sortie est ouverte : y entrer suffit pour s'enfuir
    if (ouverte) {
      const vers = Math.atan2(-cote[1], -cote[0]), demi = Math.acos(0.5 / zone);
      ctx.fillStyle = `rgba(110,240,150,${0.34 + 0.12 * Math.sin(now / 260)})`;
      ctx.beginPath();
      ctx.arc(x + 0.5, y + 0.5, zone, vers - demi, vers + demi);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.strokeStyle = "#7dea98";
      ctx.lineWidth = trait * 2;
      ctx.stroke();
      ctx.restore();
    }
    if (cote[1] < 0) {
      // Même hauteur que la boiserie, sous le dessus du mur qui continue
      ctx.fillStyle = "#1b1c2a";
      ctx.fillRect(x, y, 1, 1);
      const img = image(theme(map).portes[ouverte ? 1 : 0]);
      if (prete(img)) {
        const r = (sombre && !ouverte ? assombrie : reduite)(img.src, img, Math.round(FACE * layout.s), 0), m = r.marge;
        ctx.drawImage(r, m, m, r.width - 2 * m, r.height - 2 * m, x, y + 1 - FACE, 1, FACE);
      }
      ctx.beginPath();
      ctx.moveTo(x, y + 1 - FACE); ctx.lineTo(x + 1, y + 1 - FACE);
      ctx.stroke();
    } else {
      // Vue de dessus. (u, v) : le long du mur, puis dans son épaisseur, de la salle vers dehors.
      const bloc = (u, v, w, h, f) => {
        const V = cote[0] < 0 ? 1 - v - h : v;
        if (cote[0]) boite(x + V, y + u, h, w, f);
        else boite(x + u, y + V, w, h, f);
      };
      const [boisClair, boisNuit, panneauClair, panneauNuit] = theme(map).bois;
      const bois = nuit(boisClair, boisNuit), pierre = nuit("#ddd2b8", "#8f8996"), or = nuit("#f2c14a", "#c39c50");
      bloc(0, 0, 1, 1, ouverte ? "#33508a" : nuit("#b9ab8c", "#6f6878")); // seuil
      for (const u of [0, 0.88]) bloc(u, 0, 0.12, 1, pierre); // montants
      if (ouverte) for (const u of [0.12, 0.72]) bloc(u, 0.34, 0.16, 0.62, bois); // battants rabattus vers dehors
      else {
        for (const u of [0.12, 0.5]) {
          bloc(u, 0.34, 0.38, 0.3, bois);
          bloc(u + 0.07, 0.42, 0.24, 0.14, nuit(panneauClair, panneauNuit));
        }
        for (const u of [0.4, 0.52]) bloc(u, 0.22, 0.08, 0.12, or); // poignées
      }
    }
    if (!ouverte) return;
    ctx.save();
    ctx.translate(x + 0.5, y + 0.55);
    ctx.rotate(Math.atan2(cote[1], cote[0]));
    ctx.translate(Math.sin(now / 160) * 0.08, 0);
    ctx.beginPath();
    for (const [a, b] of [[-0.36, -0.14], [0, -0.14], [0, -0.36], [0.38, 0], [0, 0.36], [0, 0.14], [-0.36, 0.14]]) ctx.lineTo(a, b);
    ctx.closePath();
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    const k = Math.max(0.7, (15 * dpr) / layout.s);
    const ty = cote[0] ? y - 0.15 : cote[1] > 0 ? y - 0.15 : 1 + k * 0.9;
    contourTexte("SORTIE", Math.min(map.w - k * 1.7, Math.max(k * 1.7, x + 0.5)), ty, k, "#7dea98");
  }

  /**
   * Porte ronde du coffre-fort, de face dans son mur épais, avec un voyant par verrou.
   * Ouverte, elle est rabattue contre le mur, à droite du passage.
   */
  function porteCoffre({ x, y, h }, { opened, locks }, trait, now, sombre) {
    const c = (clair, fonce) => (sombre ? fonce : clair), ouverte = opened >= locks;
    const bas = y + h, haut = bas - Math.min(h, 2) + 0.2, r = (bas - haut) / 2 - 0.08;
    ctx.strokeStyle = ENCRE;
    ctx.lineWidth = trait;
    const disque = (X, Y, R, f) => { ctx.beginPath(); ctx.arc(X, Y, R, 0, Math.PI * 2); ctx.fillStyle = f; ctx.fill(); ctx.stroke(); };
    const acier = c("#5c7378", "#434f62"), laiton = c("#e0b04a", "#98794a");
    // Façade d'acier, rivetée
    const boite = (X, Y, w, k) => {
      ctx.fillStyle = acier;
      ctx.fillRect(X, Y, w, k);
      ctx.strokeRect(X, Y, w, k);
      for (const u of [X + 0.1, X + w - 0.1]) for (const v of [Y + 0.1, Y + k - 0.1]) disque(u, v, 0.035, laiton);
    };
    if (ouverte) [[x - 1, 1], [x + 1, 2.1]].forEach(([X, w]) => boite(X, haut, w, bas - haut));
    else boite(x - 1, haut, 3, bas - haut);
    const cx = ouverte ? x + 2.05 : x + 0.5, cy = (haut + bas) / 2;
    // Le volant fait un quart de tour à chaque verrou
    const tour = Math.min(1, (now - (clac?.at ?? -Infinity)) / 700);
    for (const [nom, angle] of [["coffre-porte", 0], ["coffre-volant", -((1 - tour) ** 2) * (Math.PI / 2)]]) {
      if (!prete(image(nom))) continue;
      const t = (sombre ? assombrie : reduite)(nom, image(nom), Math.round(2 * r * layout.s), 0), w = t.width / layout.s;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.drawImage(t, -w / 2, -w / 2, w, w);
      ctx.restore();
    }
    // Un voyant par verrou : rouge, puis vert
    for (let i = 0; i < locks; i++) disque(x - 0.76, cy + (i - (locks - 1) / 2) * 0.42, 0.13, i < opened ? "#7dea98" : c("#e8553f", "#b03c3a"));
  }

  /** Nom du garde, dans un petit cartouche. */
  function etiquette({ nom, talent, x, y, w }, trait) {
    ctx.font = `0.52px ${LETTRES}`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = ENCRE;
    ctx.lineWidth = trait * 0.8;
    ctx.fillRect(x - w / 2, y - 0.5, w, 0.58);
    ctx.strokeRect(x - w / 2, y - 0.5, w, 0.58);
    ctx.fillStyle = ENCRE;
    ctx.fillText(nom, x + (talent ? 0.32 : 0), y - 0.06);
    if (talent && prete(image(talent))) {
      const r = reduite(talent, image(talent), Math.round(0.5 * layout.s), 0);
      const k = Math.min(1, 0.6 / (r.width / layout.s));
      const l = (r.width / layout.s) * k, h = (r.height / layout.s) * k;
      ctx.drawImage(r, x - w / 2 + 0.36 - l / 2, y - 0.21 - h / 2, l, h);
    }
  }

  // Les lettrages du canvas ne déclenchent pas toujours le chargement des polices
  document.fonts?.load("20px Rakkas");
  document.fonts?.load("20px 'Patrick Hand'");
  window.addEventListener("resize", resize);
  resize();
  return { draw, toTile, resize, wholeTile };
}

/** WebSocket qui se reconnecte tout seul. */
export function connect(path, onMessage, onOpen) {
  let ws;
  let closed = false;
  const open = () => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}${path}`);
    ws.onopen = () => onOpen && onOpen();
    ws.onmessage = (e) => {
      try {
        onMessage(JSON.parse(e.data));
      } catch (err) {
        console.error(err);
      }
    };
    ws.onclose = () => {
      if (!closed) setTimeout(open, 1000);
    };
  };
  open();
  return {
    send(msg) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
    },
    close() {
      closed = true;
      ws && ws.close();
    },
  };
}

export const REASONS = {
  escaped: "Le voleur s'est échappé !",
  caught: "Le voleur a été capturé !",
  dawn: "L'aube s'est levée, le voleur est pris au piège !",
  abandoned: "Partie abandonnée.",
};
