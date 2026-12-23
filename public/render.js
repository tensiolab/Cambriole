// Dessin de la carte sur un <canvas>, partagé par la télé et la manette.
// Le décor (murs, parquets) est peint une seule fois, en version éclairée et en version nuit.
// Les lampes des gardes découpent la version éclairée par-dessus la nuit.

import { COLORS, ENCRE, NB_TABLEAUX, gardeSVG, voleurSVG, oeuvreSVG, oeuvreVoleeSVG } from "./dessin.js";

export { COLORS };

const MARGE = 0.12; // en cases, pour que le contour d'encre ne soit pas coupé
const FACE = 0.62; // hauteur visible de la face des murs
const BRUITS = ["TAP !", "TOC !", "CRAC !", "POC !", "CRIII !"];
const TITRE = "Rakkas, Georgia, serif";
const LETTRES = "'Patrick Hand', 'Comic Sans MS', sans-serif";

// Papier peint et tapis de chaque salle, à tour de rôle
const SALLES = [
  { mur: "#b5413a", bas: "#7d2a2c", tapis: "#2f6d5c", bois: ["#dca765", "#cf9753"] },
  { mur: "#3d7d6b", bas: "#28564a", tapis: "#b5413a", bois: ["#d9a05c", "#c98f4c"] },
  { mur: "#3f68a3", bas: "#2b4874", tapis: "#b5413a", bois: ["#e0b071", "#d29f5e"] },
  { mur: "#8a5a8f", bas: "#5e3b66", tapis: "#2f6d5c", bois: ["#dca765", "#cf9753"] },
  { mur: "#cf8f35", bas: "#94611f", tapis: "#3f68a3", bois: ["#d49a58", "#c58a48"] },
];

// ---------- Images des personnages et des œuvres ----------

const images = new Map();
function image(cle, svg) {
  let e = images.get(cle);
  if (!e) {
    e = { img: new Image(), pretes: new Map() };
    e.img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg());
    images.set(cle, e);
  }
  return e;
}

/** Dessine une image SVG à la taille voulue, en gardant une copie déjà tramée. */
function poser(ctx, cle, svg, x, y, w, h, s, miroir) {
  const e = image(cle, svg);
  if (!e.img.complete || !e.img.naturalWidth) return;
  const pw = Math.max(1, Math.round(w * s));
  const ph = Math.max(1, Math.round(h * s));
  let c = e.pretes.get(pw);
  if (!c) {
    c = document.createElement("canvas");
    c.width = pw;
    c.height = ph;
    c.getContext("2d").drawImage(e.img, 0, 0, pw, ph);
    if (e.pretes.size > 3) e.pretes.clear();
    e.pretes.set(pw, c);
  }
  ctx.save();
  ctx.translate(x + w / 2, y);
  if (miroir) ctx.scale(-1, 1);
  ctx.drawImage(c, -w / 2, 0, w, h);
  ctx.restore();
}

const VUES = ["face", "dos", "profil"];
/** Charge d'avance toutes les poses, pour qu'un personnage ne manque jamais à sa première apparition. */
function precharger(cle, dessin) {
  for (const vue of VUES) for (const pas of [0, 1, 2]) image(`${cle}-${vue}-${pas}`, () => dessin(vue, pas));
}

// ---------- Décor ----------

const estMur = (map, x, y) => x < 0 || y < 0 || x >= map.w || y >= map.h || map.rows[y][x] === "#";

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

function peindre(map, s, trait, nuit) {
  const c = document.createElement("canvas");
  c.width = Math.ceil((map.w + 2 * MARGE) * s);
  c.height = Math.ceil((map.h + 2 * MARGE) * s);
  const g = c.getContext("2d");
  g.setTransform(s, 0, 0, s, MARGE * s, MARGE * s);
  const { id, hall } = reperer(map);
  const salle = (x, y) => SALLES[Math.max(0, id[y]?.[x] ?? 0) % SALLES.length];
  const rect = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
  const ligne = (pts, l = trait, col = ENCRE) => {
    g.strokeStyle = col;
    g.lineWidth = l;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  g.lineCap = g.lineJoin = "round";

  // Sols
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      if (estMur(map, x, y)) continue;
      g.save();
      g.beginPath();
      g.rect(x, y, 1.01, 1.01);
      g.clip();
      if (id[y][x] === hall) {
        // Dallage de marbre à cabochons
        rect(x, y, 1.01, 1.01, "#f1e6cc");
        ligne([[x, y], [x + 1, y]], trait * 0.45, "#bfae8a");
        ligne([[x, y], [x, y + 1]], trait * 0.45, "#bfae8a");
        g.fillStyle = "#5d6f7a";
        for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
          g.beginPath();
          g.moveTo(cx, cy - 0.17); g.lineTo(cx + 0.17, cy); g.lineTo(cx, cy + 0.17); g.lineTo(cx - 0.17, cy);
          g.fill();
        }
      } else if (id[y][x] < 0) {
        rect(x, y, 1.01, 1.01, "#a86c3c"); // seuil de porte
        ligne([[x + 0.08, y + 0.08], [x + 0.92, y + 0.08], [x + 0.92, y + 0.92], [x + 0.08, y + 0.92], [x + 0.08, y + 0.08]], trait * 0.5, "#7b4a26");
      } else {
        // Parquet en point de Hongrie
        const [a, b] = salle(x, y).bois;
        rect(x, y, 1.01, 1.01, a);
        for (let k = 0; k < 2; k++) {
          const x0 = x + k * 0.5, sens = k ? -1 : 1;
          for (let i = -2; i < 5; i++) {
            const y0 = y + i * 0.25 + (sens < 0 ? 0.25 : 0);
            if (i % 2 === 0) {
              g.fillStyle = b;
              g.beginPath();
              g.moveTo(x0, y0); g.lineTo(x0 + 0.5, y0 + sens * 0.25); g.lineTo(x0 + 0.5, y0 + sens * 0.25 + 0.25); g.lineTo(x0, y0 + 0.25);
              g.fill();
            }
            ligne([[x0, y0], [x0 + 0.5, y0 + sens * 0.25]], trait * 0.35, "#a8713a");
          }
          ligne([[x0, y], [x0, y + 1]], trait * 0.35, "#a8713a");
        }
      }
      g.restore();
    }
  }

  // Un tapis sous chaque œuvre
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      if (map.rows[y][x] !== "A") continue;
      g.save();
      g.beginPath();
      for (let Y = y - 2; Y <= y + 2; Y++) for (let X = x - 2; X <= x + 2; X++) if (!estMur(map, X, Y)) g.rect(X, Y, 1, 1);
      g.clip();
      const f = salle(x, y).tapis;
      g.lineWidth = trait;
      g.strokeStyle = ENCRE;
      g.fillStyle = f;
      g.beginPath(); g.rect(x - 0.9, y - 0.35, 2.8, 1.75); g.fill(); g.stroke();
      g.strokeStyle = "#f2c14a";
      g.lineWidth = trait * 1.2;
      g.strokeRect(x - 0.74, y - 0.19, 2.48, 1.43);
      g.restore();
    }
  }

  // Murs : dessus en pierre, face en papier peint quand une salle est devant
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      if (!estMur(map, x, y)) continue;
      rect(x, y, 1.01, 1.01, "#75677f");
      if (y + 1 < map.h && !estMur(map, x, y + 1)) {
        const t = salle(x, y + 1), h = 1 - FACE;
        rect(x, y + h, 1.01, FACE, t.mur);
        rect(x, y + h, 1.01, 0.07, "#f2c14a");
        rect(x, y + 0.84, 1.01, 0.16, t.bas);
        ligne([[x, y + h], [x + 1, y + h]], trait * 0.8);
        ligne([[x, y + 0.84], [x + 1, y + 0.84]], trait * 0.5);
        if (y === 0 && x % 4 === 2) {
          // Fenêtre
          rect(x + 0.2, y + h + 0.08, 0.6, 0.42, "#9cc3e6");
          g.strokeStyle = ENCRE; g.lineWidth = trait * 0.6;
          g.strokeRect(x + 0.2, y + h + 0.08, 0.6, 0.42);
          ligne([[x + 0.5, y + h + 0.08], [x + 0.5, y + 0.88]], trait * 0.5);
        } else if ((x * 7 + y * 3) % 5 === 0) {
          // Petit tableau décoratif, volontairement discret
          rect(x + 0.24, y + h + 0.13, 0.52, 0.31, "#c79a45");
          rect(x + 0.31, y + h + 0.18, 0.38, 0.21, ["#6f8f9c", "#8c9a63", "#a9786a"][(x + y) % 3]);
          g.strokeStyle = ENCRE; g.lineWidth = trait * 0.5;
          g.strokeRect(x + 0.24, y + h + 0.13, 0.52, 0.31);
        }
      }
    }
  }
  // Contour d'encre entre murs et sols, puis autour du musée
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      if (estMur(map, x, y)) continue;
      if (estMur(map, x, y - 1) && y > 0) ligne([[x, y], [x + 1, y]]);
      if (estMur(map, x, y + 1) && y + 1 < map.h) ligne([[x, y + 1], [x + 1, y + 1]]);
      for (const [mx, cote] of [[x - 1, 0], [x + 1, 1]]) {
        if (mx < 0 || mx >= map.w || !estMur(map, mx, y)) continue;
        ligne([[x + cote, y], [x + cote, y + 1]]);
      }
    }
    // Flancs des faces, là où le mur tourne
    for (let x = 0; x < map.w; x++) {
      if (!estMur(map, x, y) || y + 1 >= map.h || estMur(map, x, y + 1)) continue;
      for (const [vx, cote] of [[x - 1, 0], [x + 1, 1]])
        if (estMur(map, vx, y) && estMur(map, vx, y + 1)) ligne([[x + cote, y + 1 - FACE], [x + cote, y + 1]], trait * 0.8);
    }
  }
  g.strokeStyle = ENCRE;
  g.lineWidth = trait * 1.6;
  g.strokeRect(0, 0, map.w, map.h);

  if (nuit) {
    g.globalCompositeOperation = "multiply";
    rect(-1, -1, map.w + 2, map.h + 2, "#9dabdf");
    g.globalCompositeOperation = "source-over";
    // Clair de lune au pied des fenêtres
    g.fillStyle = "rgba(205,226,255,0.30)";
    for (let x = 2; x < map.w; x += 4) {
      if (!estMur(map, x, 0) || estMur(map, x, 1)) continue;
      let bas = 1;
      while (bas < 3 && !estMur(map, x, bas) && !estMur(map, x + 1, bas)) bas++;
      if (bas < 2) continue;
      const d = (bas - 1) * 0.35;
      g.beginPath();
      g.moveTo(x + 0.2, 1); g.lineTo(x + 0.8, 1); g.lineTo(x + 0.9 + d, bas); g.lineTo(x + 0.2 + d, bas);
      g.fill();
    }
  }
  return c;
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
  const ctx = canvas.getContext("2d");
  const shown = new Map(); // positions lissées par entité
  let last = performance.now();
  let layout = { s: 1, ox: 0, oy: 0 };
  let decor = null; // { map, s, jour, nuit }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
  }

  function smooth(id, x, y, dt) {
    let p = shown.get(id);
    if (!p || Math.hypot(p.x - x, p.y - y) > 3) {
      p = { x, y, marche: 0 };
      shown.set(id, p);
    }
    const k = Math.min(1, dt * 12);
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

  /** opts: { map, state, config, youId, thiefIsYou, showNames, trail, trailProgress } */
  function draw(opts) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    const { map, state, config, youId } = opts;
    const W = canvas.width;
    const H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!map || !W || !H) return;

    const dpr = window.devicePixelRatio || 1;
    const s = Math.min(W / (map.w + 2 * MARGE), H / (map.h + 2 * MARGE));
    const ox = Math.round((W - s * map.w) / 2);
    const oy = Math.round((H - s * map.h) / 2);
    layout = { s, ox, oy };
    const trait = Math.max(0.045, (1.1 * dpr) / s);
    if (!decor || decor.map !== map || decor.s !== s) {
      decor = { map, s, jour: peindre(map, s, trait, false), nuit: peindre(map, s, trait, true) };
    }
    const fond = (c) => ctx.drawImage(c, -MARGE, -MARGE, c.width / s, c.height / s);
    ctx.setTransform(s, 0, 0, s, ox, oy);

    // Au replay, on rallume tout le musée
    const rejoue = opts.trail && opts.trail.length > 1;
    fond(rejoue ? decor.jour : decor.nuit);

    precharger("voleur", voleurSVG);
    for (const g of state?.guards ?? []) {
      const n = g.color % COLORS.length;
      precharger(`garde${n}`, (v, p) => gardeSVG(COLORS[n], v, p));
    }

    const gardes = (state?.guards ?? []).map((g) => ({ g, p: smooth(g.id, g.x, g.y, dt) }));
    if (config && !rejoue) {
      for (const { g, p } of gardes) {
        for (const [range, half, force, jaune] of [
          [config.passiveRange, config.passiveHalfAngle, 0.6, 0.1],
          ...(g.flash ? [[config.flashRange, config.flashHalfAngle, 1, 0.32]] : []),
        ]) {
          ctx.save();
          faisceau(map, g, p, range, half);
          ctx.clip();
          ctx.globalAlpha = force;
          fond(decor.jour);
          ctx.globalAlpha = jaune;
          ctx.fillStyle = "#ffe14d";
          ctx.fillRect(0, 0, map.w, map.h);
          ctx.restore();
        }
      }
    }

    sorties(map, !!state?.exitOpen, trait, now, dpr);

    // Personnages et œuvres sont triés de haut en bas, comme sur une planche
    const taille = Math.max(1.75, (32 * dpr) / s);
    const scene = [];
    const noms = [];

    state?.arts.forEach((a, i) => {
      const w = Math.max(1.3, (24 * dpr) / s), h = w * 1.2;
      scene.push({ y: a.y + 0.75, f() {
        poser(ctx, a.stolen ? "volee" : `oeuvre${i % NB_TABLEAUX}`, a.stolen ? oeuvreVoleeSVG : () => oeuvreSVG(i), a.x + 0.5 - w / 2, a.y + 0.95 - h, w, h, s);
        if (a.stolen) {
          ctx.save();
          ctx.translate(a.x + 0.5, a.y + 0.95 - h * 0.52);
          ctx.rotate(-0.2);
          contourTexte("VOLÉ !", 0, 0, w * 0.38, "#ff5a4a");
          ctx.restore();
        }
      } });
    });

    const personnage = (p, fx, fy, cle, dessin, toi) => {
      // On garde le profil un peu plus longtemps, pour ne pas clignoter dans les diagonales
      const seuil = p.vue === "profil" ? 0.7 : 1.1;
      const vue = Math.abs(fx) > Math.abs(fy) * seuil ? "profil" : fy < 0 ? "dos" : "face";
      p.vue = vue;
      const pas = p.bouge ? 1 + (Math.floor(p.marche / 0.45) % 2) : 0;
      const w = (taille * 100) / 140;
      const bas = p.y + 0.38;
      ctx.fillStyle = "rgba(29,26,38,0.35)";
      ctx.beginPath();
      ctx.ellipse(p.x, bas - taille * 0.03, w * 0.34, taille * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      if (toi) {
        for (const [l, col] of [[trait * 3.4, ENCRE], [trait * 1.8, "#fff"]]) {
          ctx.strokeStyle = col;
          ctx.lineWidth = l;
          ctx.beginPath();
          ctx.ellipse(p.x, bas - taille * 0.03, w * 0.5, taille * 0.14, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      const saut = pas === 2 ? taille * 0.025 : 0;
      poser(ctx, `${cle}-${vue}-${pas}`, () => dessin(vue, pas), p.x - w / 2, bas - taille - saut, w, taille, s, vue === "profil" && fx < 0);
      return bas - taille;
    };

    for (const { g, p } of gardes) {
      const couleur = COLORS[g.color % COLORS.length];
      scene.push({ y: p.y, f() {
        const haut = personnage(p, g.fx, g.fy, `garde${g.color % COLORS.length}`, (v, n) => gardeSVG(couleur, v, n), g.id === youId);
        if (opts.showNames) noms.push({ nom: g.name, x: p.x, y: Math.max(0.3, haut - 0.12) });
      } });
    }

    // Voleur (seulement s'il est envoyé : repéré, ou vue du voleur)
    if (state?.thief && !rejoue) {
      const p = smooth("thief", state.thief.x, state.thief.y, dt);
      scene.push({ y: p.y, f() {
        const haut = personnage(p, p.dx ?? 0, p.dy ?? 1, "voleur", voleurSVG, opts.thiefIsYou);
        if (!opts.thiefIsYou) {
          const k = taille / 1.75;
          eclat(p.x, haut - 0.3 * k, 0.5 * k, 0.5 * k, "#ffe14d", trait);
          contourTexte("!", p.x, haut - 0.08 * k, 0.65 * k, "#ff5a4a");
        }
      } });
    } else if (!rejoue) {
      shown.delete("thief");
    }

    // Replay : le vrai chemin du voleur
    if (rejoue) {
      const n = Math.max(2, Math.floor(opts.trail.length * (opts.trailProgress ?? 1)));
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.setLineDash([0.3, 0.32]);
      for (const [l, col] of [[0.26, ENCRE], [0.15, "#ff4a3a"]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = l;
        ctx.beginPath();
        opts.trail.slice(0, n).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const p = smooth("thief", ...opts.trail[n - 1], dt);
      scene.push({ y: p.y, f: () => personnage(p, p.dx ?? 0, p.dy ?? 1, "voleur", voleurSVG, false) });
    }

    scene.sort((a, b) => a.y - b.y).forEach((e) => e.f());

    // Les noms passent par-dessus tout, empilés quand des gardes se serrent
    ctx.font = `0.52px ${LETTRES}`;
    noms.sort((a, b) => b.y - a.y).forEach((n, i) => {
      n.w = ctx.measureText(n.nom).width + 0.3;
      for (const m of noms.slice(0, i))
        if (Math.abs(m.x - n.x) < (m.w + n.w) / 2 && Math.abs(m.y - n.y) < 0.6) n.y = m.y - 0.64;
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

  function sorties(map, ouverte, trait, now, dpr) {
    map.rows.forEach((ligne, y) => [...ligne].forEach((c, x) => c === "E" && porteSortie(map, x, y, ouverte, trait, now, dpr)));
  }

  function porteSortie(map, x, y, ouverte, trait, now, dpr) {
    ctx.fillStyle = ouverte ? "#4fc46f" : "#2f7d55";
    ctx.strokeStyle = ENCRE;
    ctx.lineWidth = trait;
    ctx.fillRect(x, y, 1, 1);
    ctx.strokeRect(x, y, 1, 1);
    if (!ouverte) {
      // Porte à double battant, fermée
      ctx.lineWidth = trait * 0.7;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, y); ctx.lineTo(x + 0.5, y + 1);
      ctx.stroke();
      for (const px of [0.12, 0.62]) for (const py of [0.14, 0.56]) ctx.strokeRect(x + px, y + py, 0.26, 0.3);
      ctx.fillStyle = "#f2c14a";
      for (const px of [0.44, 0.56]) { ctx.beginPath(); ctx.arc(x + px, y + 0.5, 0.05, 0, 7); ctx.fill(); }
      return;
    }
    const cote = x === map.w - 1 ? [1, 0] : x === 0 ? [-1, 0] : y === 0 ? [0, -1] : [0, 1];
    ctx.save();
    ctx.translate(x + 0.5, y + 0.5);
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
    contourTexte("SORTIE", Math.min(map.w - k * 1.7, Math.max(k * 1.7, x + 0.5)), y - 0.15, k, "#7dea98");
  }

  /** Nom du garde, dans un petit cartouche. */
  function etiquette({ nom, x, y, w }, trait) {
    ctx.font = `0.52px ${LETTRES}`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = ENCRE;
    ctx.lineWidth = trait * 0.8;
    ctx.fillRect(x - w / 2, y - 0.5, w, 0.58);
    ctx.strokeRect(x - w / 2, y - 0.5, w, 0.58);
    ctx.fillStyle = ENCRE;
    ctx.fillText(nom, x, y - 0.06);
  }

  // Les lettrages du canvas ne déclenchent pas toujours le chargement des polices
  document.fonts?.load("20px Rakkas");
  document.fonts?.load("20px 'Patrick Hand'");
  window.addEventListener("resize", resize);
  resize();
  return { draw, toTile, resize };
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
