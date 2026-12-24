// Images du jeu (dossier images/) et uniformes des gardes, partagés par la carte et par les pages.

/** Une couleur d'uniforme par garde. */
export const COLORS = ["#346ea5", "#c86e28", "#50824a", "#785091", "#b5506e", "#b8942a", "#2b8580", "#7d5a40"];

const images = new Map();
export function image(nom) {
  let i = images.get(nom);
  if (!i) {
    i = new Image();
    i.src = `/images/${nom}.webp`;
    images.set(nom, i);
  }
  return i;
}
export const prete = (i) => i.complete && i.naturalWidth > 0;
/** Le garde (vue : "", "-face" ou "-dos"), avec l'uniforme gris repeint à la couleur du joueur. */
const uniformes = new Map();
export function garde(couleur, vue = "") {
  const cle = couleur + vue;
  if (uniformes.has(cle)) return uniformes.get(cle);
  const i = image(`garde${vue}`);
  if (!prete(i)) return null;
  const c = document.createElement("canvas");
  c.width = i.naturalWidth;
  c.height = i.naturalHeight;
  const g = c.getContext("2d");
  g.drawImage(i, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const cible = [1, 3, 5].map((k) => parseInt(couleur.slice(k, k + 2), 16));
  for (let k = 0; k < d.data.length; k += 4) {
    const max = Math.max(d.data[k], d.data[k + 1], d.data[k + 2]);
    const min = Math.min(d.data[k], d.data[k + 1], d.data[k + 2]);
    // Gris sombre du tissu, sans toucher au trait noir ni aux couleurs
    if (max > 26 && max < 85 && max - min < 26 && d.data[k + 2] >= d.data[k]) for (let j = 0; j < 3; j++) d.data[k + j] = Math.min(255, (cible[j] * max) / 50);
  }
  g.putImageData(d, 0, 0);
  uniformes.set(cle, c);
  return c;
}

/** Balise d'un garde ou du voleur ; `habiller` y met l'image quand elle est chargée. */
export const figurine = (qui, couleur = "") => `<img class="figurine" alt="" data-qui="${qui}" data-couleur="${couleur}">`;

const adresses = new Map(); // couleur → image repeinte
export async function habiller(racine) {
  await Promise.all(["garde", "garde-face"].map((n) => image(n).decode().catch(() => {})));
  for (const el of racine.querySelectorAll("img[data-qui]")) {
    const { qui, couleur } = el.dataset;
    if (!couleur) el.src = `/images/${qui}.webp`;
    else {
      const vue = qui.slice("garde".length), cle = couleur + vue;
      if (!adresses.has(cle)) adresses.set(cle, garde(couleur, vue)?.toDataURL() ?? `/images/${qui}.webp`);
      el.src = adresses.get(cle);
    }
  }
}

export const hautParleurSVG = (allume) =>
  `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M6 15h8l10-9v28l-10-9h-8z" fill="currentColor"/><path d="${allume ? "M29 14q5 6 0 12M34 9q8 11 0 22" : "M29 15l8 10M37 15l-8 10"}"/></svg>`;

/** Icônes des actions, sur les boutons des téléphones. */
const img = (nom, classe = "") => `<img src="/images/${nom}.webp" alt="" class="${classe}">`;
const svg = (dessin, classe = "") =>
  `<svg viewBox="0 0 48 48" class="${classe}" fill="none" stroke="#0d0d14" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${dessin}</svg>`;
const fleche = (sens) => svg(`<path d="M4 18h20V6l20 18-20 18V30H4z" fill="#fffaf0" stroke-width="5"${sens < 0 ? ' transform="matrix(-1 0 0 1 48 0)"' : ""}/>`, "coin");
// Main du voleur : la manche de sa veste, la paume, puis quatre doigts refermés sur le bord de l'objet
const MAIN = `<g transform="rotate(38 24 24)"><path d="M36 11h22v26H36z" fill="#5fa9cf"/><path d="M32 12h6v24h-6z" fill="#fffaf0"/><path d="M14 11h15q4 0 4 4v18q0 4-4 4H17z" fill="#f0b88a"/>${[8, 15, 22, 29].map((y, i) => `<rect x="${[6, 2, 3, 7][i]}" y="${y}" width="19" height="8" rx="4" fill="#f0b88a"/>`).join("")}</g>`;
export const ICONES = {
  courir: svg('<path d="M1 14h11M-3 25h11M0 36h9" stroke-width="4"/>') + img("voleur", "penche"),
  piece: img("objet-piece"),
  cacher: img("objet-armoire") + fleche(-1),
  sortir: img("objet-armoire") + fleche(1),
  matraque: img("objet-matraque", "retourne"),
  /** La main du voleur qui attrape l'œuvre donnée. */
  voler: (oeuvre) => img(oeuvre) + svg(MAIN, "main"),
  lampe: svg('<g transform="rotate(-35 24 24)"><path d="M1 19h20v10H1z" fill="#c4453a"/><path d="M21 19l8-5v20l-8-5z" fill="#f1ddaa"/><path d="M11 19v-3h5v3" fill="#0d0d14"/><path d="M36 24h11M35 15l9-5M35 33l9 5" stroke-width="4"/></g>'),
  fouiller: img("objet-armoire") + svg('<path d="M29 29l14 14" stroke-width="11"/><path d="M31 31l11 11" stroke="#a8322c" stroke-width="5"/><circle cx="19" cy="19" r="14" fill="#cfe6ee" stroke-width="5"/><path d="M11 18q1-6 7-7" stroke="#fff"/>', "coin"),
  annuler: svg('<path d="M10 10l28 28M38 10L10 38" stroke-width="8"/>'),
  // Talents des gardes
  dog: img("chien"),
  camera: img("objet-camera"),
  locksmith: img("objet-cle"),
};
