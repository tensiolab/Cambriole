// Les dessins du jeu, en « ligne claire » : contour d'encre régulier, couleurs en aplat.
// Tout est en SVG écrit à la main, partagé par la carte (canvas) et par les pages (lobby, bannières).

export const ENCRE = "#1d1a26";

/** Une couleur d'uniforme par garde. */
export const COLORS = ["#3f86c9", "#e8892b", "#5fa04a", "#9560b5", "#e0708f", "#e9c63d", "#2ea39a", "#a9744b"];

// L'épaisseur du trait vient du parent, pour que chaque tracé puisse la remplacer.
const trait = `stroke="${ENCRE}" stroke-linejoin="round" stroke-linecap="round"`;
const svg = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" stroke-width="4">${inner}</svg>`;

// ---------- Personnages (100 × 140, pieds en y = 134) ----------
// vue : "face", "dos" ou "profil" (tourné vers la droite) ; pas : 0 arrêt, 1 et 2 marche.

function jambes(vue, pas, couleur) {
  const l = vue === "profil" ? [[44, 0], [56, 0]] : [[41, 0], [59, 0]];
  if (vue === "profil") {
    if (pas === 1) { l[0][1] = -12; l[1][1] = 12; }
    if (pas === 2) { l[0][1] = 8; l[1][1] = -8; }
  }
  return l.map(([x, d], i) => {
    const leve = vue !== "profil" && pas === i + 1 ? 7 : 0;
    const px = x + d, py = 128 - leve;
    const pied = vue === "profil" ? `M${px - 6} ${py + 6}v-8h10q10 1 10 8z` : `M${px - 9} ${py + 6}q0-9 9-9t9 9z`;
    return `<path d="M${x - 7} 100h14l${d} ${py - 102}h-14z" fill="${couleur}" ${trait}/><path d="${pied}" fill="#2a2633" ${trait}/>`;
  }).join("");
}

export function gardeDessin(couleur, vue = "face", pas = 0) {
  const peau = "#f6cfa8", or = "#f2c14a", marine = "#2b3a67";
  let s = jambes(vue, pas, marine);
  // Manteau
  s += `<path d="M32 74q18-10 36 0l8 36q-26 10-52 0z" fill="${couleur}" ${trait}/>`;
  if (vue === "face") {
    s += `<path d="M50 74v39" ${trait} fill="none" stroke-width="3"/>`;
    for (const y of [84, 95, 106]) s += `<circle cx="42" cy="${y}" r="2.8" fill="${or}"/><circle cx="58" cy="${y}" r="2.8" fill="${or}"/>`;
    s += `<path d="M31 77q-13 12-9 27l9-1q-1-10 5-17z" fill="${couleur}" ${trait}/><circle cx="26" cy="106" r="5.5" fill="${peau}" ${trait}/>`;
    s += `<path d="M69 77q13 12 9 25l-9-1q1-8-5-15z" fill="${couleur}" ${trait}/><circle cx="74" cy="104" r="5.5" fill="${peau}" ${trait}/>`;
  } else if (vue === "dos") {
    s += `<path d="M30 98q20 6 41 0" fill="none" ${trait} stroke-width="3"/><circle cx="44" cy="101" r="2.6" fill="${or}"/><circle cx="56" cy="101" r="2.6" fill="${or}"/>`;
    s += `<path d="M31 77q-13 12-9 27l9-1zM69 77q13 12 9 27l-9-1z" fill="${couleur}" ${trait}/>`;
  } else {
    s += `<path d="M48 80q8 14 22 14l1 9q-22 2-32-16z" fill="${couleur}" ${trait}/><circle cx="74" cy="98" r="5.5" fill="${peau}" ${trait}/>`;
  }
  // Tête
  if (vue === "face") {
    s += `<circle cx="27" cy="54" r="5" fill="${peau}" ${trait}/><circle cx="73" cy="54" r="5" fill="${peau}" ${trait}/>`;
    s += `<circle cx="50" cy="52" r="23" fill="${peau}" ${trait}/>`;
    s += `<circle cx="42" cy="50" r="2.8" fill="${ENCRE}"/><circle cx="58" cy="50" r="2.8" fill="${ENCRE}"/>`;
    s += `<path d="M50 62q-7-5-12 1q-3 3-7 1q2 8 11 6q6-1 8-4q2 3 8 4q9 2 11-6q-4 2-7-1q-5-6-12-1z" fill="#4a3228" stroke="${ENCRE}" stroke-width="2.5" stroke-linejoin="round"/>`;
    s += `<ellipse cx="50" cy="57" rx="5" ry="4.5" fill="#f0b489" stroke="${ENCRE}" stroke-width="2.5"/>`;
  } else if (vue === "dos") {
    s += `<circle cx="27" cy="54" r="5" fill="${peau}" ${trait}/><circle cx="73" cy="54" r="5" fill="${peau}" ${trait}/>`;
    s += `<circle cx="50" cy="52" r="23" fill="#4a3228" ${trait}/><path d="M34 68q16 9 32 0q-4 9-16 9t-16-9z" fill="${peau}" ${trait} stroke-width="3"/>`;
  } else {
    s += `<circle cx="50" cy="52" r="23" fill="${peau}" ${trait}/><path d="M28 46q8 2 9 10l-6 8q-6-8-3-18z" fill="#4a3228"/>`;
    s += `<circle cx="42" cy="56" r="4.5" fill="${peau}" stroke="${ENCRE}" stroke-width="3"/><circle cx="62" cy="50" r="2.8" fill="${ENCRE}"/>`;
    s += `<path d="M72 63q-8-4-14 2q-3 3-7 1q3 8 11 6q8-2 10-9z" fill="#4a3228" stroke="${ENCRE}" stroke-width="2.5" stroke-linejoin="round"/>`;
    s += `<ellipse cx="75" cy="57" rx="5.5" ry="4.5" fill="#f0b489" stroke="${ENCRE}" stroke-width="2.5"/>`;
  }
  // Képi : le bandeau reprend la couleur du joueur
  s += `<path d="M30 20q20-9 40 0l3 18h-46z" fill="${marine}" ${trait}/><path d="M27 32q23-7 46 0v9q-23-7-46 0z" fill="${couleur}" ${trait} stroke-width="3"/>`;
  if (vue === "face") s += `<path d="M27 40q23-8 46 0q-5 7-23 5q-18 2-23-5z" fill="#2a2633" ${trait} stroke-width="3"/><circle cx="50" cy="26" r="4.5" fill="${or}" stroke="${ENCRE}" stroke-width="2.5"/>`;
  if (vue === "profil") s += `<path d="M58 38q14-2 26 5q-12 4-26 2z" fill="#2a2633" ${trait} stroke-width="3"/>`;
  return s;
}

export function voleurDessin(vue = "face", pas = 0) {
  const peau = "#f6cfa8", noir = "#2c2a3a", rouge = "#d8372f";
  let s = "";
  if (vue === "face") s += `<path d="M30 76q20-10 40 0l16 44q-36 12-72 0z" fill="${rouge}" ${trait}/>`;
  s += jambes(vue, pas, "#4b4860");
  if (vue === "face") {
    s += `<path d="M35 76q15-7 30 0l3 34q-18 6-36 0z" fill="${noir}" ${trait}/><path d="M42 75h16l-8 25z" fill="#fff" ${trait} stroke-width="3"/>`;
    s += `<path d="M50 79l-9-5v10zM50 79l9-5v10z" fill="${rouge}" ${trait} stroke-width="2.5"/>`;
    s += `<path d="M32 74q-15 20-20 45q9 4 17 3q2-24 10-45zM68 74q15 20 20 45q-9 4-17 3q-2-24-10-45z" fill="${noir}" ${trait}/>`;
  } else if (vue === "dos") {
    s += `<path d="M31 74q19-9 38 0l18 46q-9 5-18 1q-9 6-19 2q-10 4-19-2q-9 4-18-1z" fill="${noir}" ${trait}/><path d="M42 84l-6 34M58 84l6 34" ${trait} stroke-width="3" fill="none"/>`;
  } else {
    const vole = pas ? 10 : 0;
    s += `<path d="M42 76q14-6 22 0l2 34q-14 5-26 0z" fill="${noir}" ${trait}/><path d="M56 75l9 1v16z" fill="#fff" ${trait} stroke-width="2.5"/>`;
    s += `<path d="M58 74q-14-4-24 2q-14 22-${vole ? 32 : 18} ${vole ? 34 : 44}q16 6 34-1q-2-24 10-34z" fill="${noir}" ${trait}/><path d="M34 119q8 0 16-3q-2-22 8-32" fill="none" stroke="${rouge}" stroke-width="5" stroke-linecap="round"/>`;
    s += `<path d="M60 84q8 8 16 6l1 8q-14 3-22-8z" fill="${noir}" ${trait}/><circle cx="80" cy="93" r="5.5" fill="#fff" ${trait}/>`;
  }
  if (vue === "face") {
    s += `<circle cx="50" cy="52" r="23" fill="${peau}" ${trait}/>`;
    s += `<path d="M27 47q23-7 46 0q0 13-11 12q-8 0-12-6q-4 6-12 6q-11 1-11-12z" fill="#fff" ${trait} stroke-width="3"/>`;
    s += `<circle cx="40" cy="51" r="3" fill="${ENCRE}"/><circle cx="60" cy="51" r="3" fill="${ENCRE}"/>`;
    s += `<path d="M38 64q6-3 12 0q6-3 12 0" fill="none" ${trait} stroke-width="3"/><path d="M43 69q8 5 15-1" fill="none" ${trait} stroke-width="2.5"/>`;
  } else if (vue === "dos") {
    s += `<circle cx="50" cy="52" r="23" fill="#3a2a2a" ${trait}/><path d="M29 50q21 7 42 0v6q-21 7-42 0z" fill="#fff" ${trait} stroke-width="2.5"/>`;
  } else {
    s += `<circle cx="50" cy="52" r="23" fill="${peau}" ${trait}/><path d="M28 46q9 1 9 9l-6 9q-6-8-3-18z" fill="#3a2a2a"/>`;
    s += `<path d="M28 49q22-3 45-2q1 12-9 11q-7 0-10-5q-12 0-26 1z" fill="#fff" ${trait} stroke-width="3"/><circle cx="64" cy="51" r="3" fill="${ENCRE}"/>`;
    s += `<path d="M72 55q9 3 1 7" fill="${peau}" ${trait} stroke-width="3"/><path d="M58 66q8-3 14-1M60 71q5 2 9-1" fill="none" ${trait} stroke-width="2.5"/>`;
  }
  // Haut-de-forme
  s += `<path d="M31 6q19-6 38 0l-2 30h-34z" fill="${noir}" ${trait}/><path d="M32.5 24q18-5 35 0l-.5 10h-34z" fill="${rouge}" ${trait} stroke-width="3"/>`;
  s += `<path d="M20 34q30-9 60 0q4 7-30 7t-30-7z" fill="${noir}" ${trait}/>`;
  return s;
}

export const gardeSVG = (couleur, vue, pas) => svg(100, 140, gardeDessin(couleur, vue, pas));
export const voleurSVG = (vue, pas) => svg(100, 140, voleurDessin(vue, pas));

// ---------- Œuvres (100 × 120) : tableaux originaux sur chevalet ----------

const TOILES = [
  // La Dame au chapeau
  `<rect x="22" y="16" width="56" height="62" fill="#4f8f86"/><path d="M28 78q2-22 22-22t22 22z" fill="#c23b3b" ${trait} stroke-width="3"/><path d="M45 48h10v10q-5 4-10 0z" fill="#f6cfa8" ${trait} stroke-width="3"/><ellipse cx="50" cy="42" rx="10" ry="12" fill="#f6cfa8" ${trait} stroke-width="3"/><path d="M28 34q22-10 44 0q-4 5-22 4t-22-4z" fill="#f2c14a" ${trait} stroke-width="3"/><path d="M38 31q3-12 12-12t12 12z" fill="#f2c14a" ${trait} stroke-width="3"/>`,
  // L'Étang au pont
  `<rect x="22" y="16" width="56" height="62" fill="#a9d3df"/><path d="M22 34q14-14 28-4q14-12 28 2v14h-56z" fill="#6fae5c" ${trait} stroke-width="3"/><path d="M22 52q28-20 56 0v6q-28-19-56 0z" fill="#e8892b" ${trait} stroke-width="3"/><path d="M22 62h56v16h-56z" fill="#3f86c9"/><ellipse cx="38" cy="69" rx="8" ry="3" fill="#6fae5c" ${trait} stroke-width="2"/><ellipse cx="62" cy="73" rx="8" ry="3" fill="#6fae5c" ${trait} stroke-width="2"/><circle cx="62" cy="69" r="3.5" fill="#f3a0b5"/>`,
  // Nature morte à la poire
  `<rect x="22" y="16" width="56" height="62" fill="#7a3f5d"/><path d="M22 60h56v18h-56z" fill="#f3e6c8" ${trait} stroke-width="3"/><path d="M36 66q-10 0-9-10q1-6 6-9q0-8 5-8t5 8q5 3 6 9q1 10-13 10z" fill="#c9d04a" ${trait} stroke-width="3"/><path d="M38 39q0-6 5-8" fill="none" ${trait} stroke-width="3"/><circle cx="60" cy="59" r="10" fill="#d8372f" ${trait} stroke-width="3"/><path d="M60 50q1-5 5-6" fill="none" ${trait} stroke-width="3"/>`,
  // Le Marin au phare
  `<rect x="22" y="16" width="56" height="62" fill="#f3b46b"/><path d="M22 54q7-6 14 0t14 0t14 0t14 0v24h-56z" fill="#2b6f8f" ${trait} stroke-width="3"/><path d="M60 56l3-28h8l3 28z" fill="#fffaf0" ${trait} stroke-width="3"/><path d="M62 38h10l1 8h-12z" fill="#d8372f"/><path d="M30 52h20l-5 9h-11z" fill="#7a3f2b" ${trait} stroke-width="3"/><path d="M40 52v-24l11 20z" fill="#fffaf0" ${trait} stroke-width="3"/>`,
  // Le Chat noir
  `<rect x="22" y="16" width="56" height="62" fill="#e9c63d"/><path d="M34 78q-3-22 8-28l-3-20l9 6h6l9-6l-3 20q10 6 8 28z" fill="#2a2633" ${trait} stroke-width="3"/><circle cx="46" cy="44" r="3" fill="#8ee06f"/><circle cx="57" cy="44" r="3" fill="#8ee06f"/>`,
];

const cadreDore = `<path d="M12 6h76v82h-76zM22 16v62h56v-62z" fill="#f2c14a" fill-rule="evenodd" ${trait}/><path d="M17 11h66v72h-66z" fill="none" stroke="#b9822a" stroke-width="2.5"/><g fill="#ffe08a" stroke="${ENCRE}" stroke-width="2.5"><circle cx="13" cy="7" r="6"/><circle cx="87" cy="7" r="6"/><circle cx="13" cy="87" r="6"/><circle cx="87" cy="87" r="6"/></g>`;
const chevalet = `<path d="M50 4L50 100M30 84L20 117M70 84L80 117" stroke="${ENCRE}" stroke-width="10" stroke-linecap="round"/><path d="M50 4L50 100M30 84L20 117M70 84L80 117" stroke="#9a6233" stroke-width="4" stroke-linecap="round"/>`;

export const NB_TABLEAUX = TOILES.length;
export const tableauDessin = (i) => TOILES[i % TOILES.length] + cadreDore;
export const tableauSVG = (i) => svg(100, 94, tableauDessin(i));
export const oeuvreSVG = (i) => svg(100, 120, chevalet + tableauDessin(i));
export const oeuvreVoleeSVG = () =>
  svg(100, 120, chevalet + `<rect x="22" y="16" width="56" height="62" fill="#3b3550"/><path d="M22 16l9 0l-9 8zM78 16v10l-9-10zM22 78v-9l10 9zM78 78h-8l8-8z" fill="#f3e6c8" stroke="${ENCRE}" stroke-width="2"/>` + cadreDore);

export const hautParleurSVG = (allume) =>
  svg(40, 40, `<path d="M6 15h8l10-9v28l-10-9h-8z" fill="${allume ? "#f2c14a" : "#d9cfb8"}" ${trait} stroke-width="3"/>` +
    (allume ? `<path d="M29 14q5 6 0 12M34 9q8 11 0 22" fill="none" ${trait} stroke-width="3"/>` : `<path d="M29 15l8 10M37 15l-8 10" ${trait} stroke-width="3"/>`));

// ---------- Couverture d'album : le musée, la nuit ----------

export function couvertureSVG() {
  const t = trait;
  let s = `<rect width="1600" height="900" fill="#23477f"/><path d="M0 330q400-90 800-40t800-60v670h-1600z" fill="#2f5f9e"/>`;
  s += `<circle cx="560" cy="235" r="170" fill="#3d70ad"/><circle cx="560" cy="235" r="122" fill="#fbeeb4" ${t}/><g fill="#eedb93"><circle cx="520" cy="200" r="18"/><circle cx="600" cy="275" r="26"/><circle cx="590" cy="175" r="10"/><circle cx="505" cy="285" r="12"/></g>`;
  for (const [x, y] of [[90, 90], [230, 190], [330, 60], [780, 80], [900, 170], [1080, 60], [1290, 110], [1480, 70], [1540, 230], [60, 270]])
    s += `<path d="M${x} ${y - 9}l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="#fbeeb4"/>`;
  s += `<path d="M-20 200q20-40 70-30q30-40 80-10q60-10 70 40z" fill="#c9dcef" ${t}/><path d="M640 330q20-34 60-24q30-32 74-6q46-6 54 30z" fill="#c9dcef" ${t}/>`;
  // Tour au loin et toits de Paris
  s += `<path d="M262 330L286 330L292 420Q298 520 340 620H308Q296 570 274 570T240 620H208Q250 520 256 420Z" fill="#1c3763" ${t}/><path d="M274 330v-46M246 450h56M236 500h76" ${t} fill="none"/>`;
  const toit = (x, y, w, c) => `<path d="M${x} 900V${y + 60}l24-60h${w - 48}l24 60V900z" fill="#e4cf9f" ${t}/><path d="M${x - 6} ${y + 62}l28-64h${w - 44}l28 64z" fill="${c}" ${t}/><path d="M${x + w * 0.62} ${y}v-46h46v46z" fill="#b8573b" ${t}/><path d="M${x + w * 0.62 + 6} ${y - 46}v-18h12v18zM${x + w * 0.62 + 26} ${y - 46}v-18h12v18z" fill="#e08a4e" ${t} stroke-width="3"/>`;
  const fen = (x, y, on) => `<path d="M${x} ${y}h40v66h-40z" fill="${on ? "#ffd95e" : "#2b4a78"}" ${t}/><path d="M${x + 20} ${y}v66M${x} ${y + 28}h40" ${t} stroke-width="3"/>`;
  s += toit(-40, 560, 230, "#6d84a8") + toit(186, 610, 250, "#5b7298");
  s += [[0, 660, 1], [90, 660, 0], [230, 710, 0], [320, 710, 1]].map((a) => fen(...a)).join("");
  // Musée : comble mansardé, balustrade, colonnade, fronton
  s += `<path d="M480 460L520 330H1560L1600 460z" fill="#6d84a8" ${t}/>`;
  for (let x = 540; x < 1560; x += 34) s += `<path d="M${x} 330l${(x - 1040) * 0.035} 130" stroke="#5b7298" stroke-width="3"/>`;
  s += `<path d="M512 332v-14h1056v14z" fill="#8da3c4" ${t}/>`;
  for (const x of [600, 740, 1300, 1440]) s += `<path d="M${x} 450v-62q36-40 72 0v62z" fill="#f0dfb6" ${t}/><path d="M${x + 14} 450v-50q22-24 44 0v50z" fill="${x === 1300 ? "#ffd95e" : "#2b4a78"}" ${t} stroke-width="3"/>`;
  s += `<path d="M470 900V490H1620V900z" fill="#f0dfb6" ${t}/><path d="M456 460h1180v34h-1180z" fill="#fbf0d0" ${t}/>`;
  for (const x of [510, 640, 770, 1240, 1370, 1500]) {
    s += `<path d="M${x} 760V590q42-46 84 0v170z" fill="${x === 640 ? "#ffd95e" : "#2b4a78"}" ${t}/><path d="M${x + 42} 562v198M${x} 640h84M${x} 700h84" ${t} stroke-width="3"/><path d="M${x - 10} 760h104v14h-104z" fill="#fbf0d0" ${t}/>`;
  }
  s += `<path d="M868 900V540h344v360z" fill="#cdb684" ${t}/><path d="M985 900V690q55-60 110 0v210z" fill="#2f7d55" ${t}/><path d="M1040 662v238M998 720h30v70h-30zM1052 720h30v70h-30z" fill="none" ${t} stroke-width="3"/>`;
  for (const x of [872, 936, 1106, 1170]) s += `<path d="M${x} 880V568h38v312z" fill="#fbf0d0" ${t}/><path d="M${x + 13} 580v290M${x + 25} 580v290" stroke="#cdb684" stroke-width="4"/><path d="M${x - 7} 568v-16h52v16zM${x - 7} 880v-14h52v14z" fill="#fbf0d0" ${t}/>`;
  s += `<path d="M846 552v-56h388v56z" fill="#fbf0d0" ${t}/><text x="1040" y="536" text-anchor="middle" font-family="Rakkas, Georgia, serif" font-size="38" fill="${ENCRE}" textLength="340" lengthAdjust="spacingAndGlyphs">MUSÉE D’ART</text>`;
  s += `<path d="M830 496L1040 392L1250 496z" fill="#fbf0d0" ${t}/><path d="M888 482L1040 410L1192 482z" fill="#cdb684" ${t} stroke-width="3"/><g transform="translate(1009 414) scale(.62 .7)">${tableauDessin(0)}</g>`;
  // Rue
  s += `<path d="M0 846h1600v54h-1600z" fill="#8c93b5" ${t}/>`;
  // Le voleur s'enfuit sur le toit, sous les yeux de la lune
  s += `<g transform="translate(565 28) scale(2.150)"><g transform="translate(66 70) rotate(9) scale(.5)">${tableauDessin(1)}</g>${voleurDessin("profil", 1)}</g>`;
  // Les gardes en bas
  const g = (x, c, miroir, pas) => `<g transform="translate(${x} 672) scale(${miroir ? -1.55 : 1.55} 1.55)">${gardeDessin(COLORS[c], "profil", pas)}</g>`;
  s += `<path d="M622 826L640 322L830 322z" fill="#ffe98a" opacity=".55"/>`;
  s += g(330, 0, false, 1) + g(490, 1, false, 2) + g(1500, 2, true, 1);
  s += `<path d="M602 816h26v20h-26z" fill="#f2c14a" ${t}/>`;
  // Réverbère
  s += `<path d="M78 860h44l-10-26v-330h-24v330z" fill="#24503f" ${t}/><circle cx="100" cy="440" r="96" fill="#ffe98a" opacity=".28"/><path d="M66 496l-14-92h96l-14 92z" fill="#ffe98a" ${t}/><path d="M44 404l56-46l56 46z" fill="#24503f" ${t}/><path d="M100 404v92" ${t}/><circle cx="100" cy="352" r="9" fill="#24503f" ${t}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" stroke-width="4" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Un cambrioleur en haut-de-forme s'enfuit sur le toit d'un musée parisien">${s}</svg>`;
}
