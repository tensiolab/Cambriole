// La reconstitution : rejoue toute la manche en accéléré, et ralentit aux moments forts.
// Logique pure, sans dessin, à partir du film envoyé par le serveur (src/game/film.ts).

const HIDDEN = 1, SEEN = 2; // états du voleur
const STUNNED = 1, KNOCKED = 2, FLASH = 4; // états des gardes

const FAST = 0.02; // secondes à l'écran par image, quand il ne se passe rien
const SLOW = 0.17; // autour d'un moment fort
const LONGEST = 24;
const BEFORE = 3, AFTER = 5; // images au ralenti avant et après un moment fort
const NEAR = 2.4; // « à deux pas »
const MISSES = 4; // au plus, pour ne garder que les plus drôles

const ORDINALS = ["Première", "Deuxième", "Troisième"];

/** Aucun mur entre deux points. */
function clear(map, ax, ay, bx, by) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.2);
  for (let i = 1; i < n; i++) if (map.rows[Math.floor(ay + ((by - ay) * i) / n)]?.[Math.floor(ax + ((bx - ax) * i) / n)] === "#") return false;
  return true;
}

/** Gardes passés tout près du voleur sans le voir. */
function nearMisses(film, map) {
  const found = [];
  film.guards.forEach((g, k) => {
    if (g.ally) return; // le complice l'a vu, et n'a rien dit
    let best = null;
    const keep = () => { if (best) found.push(best); best = null; };
    film.frames.forEach((f, i) => {
      const [x, y, state] = f, [gx, gy, gs] = f.slice(3 + k * 3);
      const d = Math.hypot(gx - x, gy - y);
      if (d > NEAR || state & SEEN || gs & STUNNED || !clear(map, x, y, gx, gy)) return best && i - best.at > 8 ? keep() : undefined;
      if (!best || d < best.d) best = { at: i, d, x, y, text: state & HIDDEN ? `${g.name} passe devant l'armoire sans rien voir !` : `${g.name} passe à deux pas du voleur !` };
    });
    keep();
  });
  // Juste avant un coup de matraque ou un fumigène, ce n'est pas un raté.
  const known = film.events.filter((e) => e.k === "bonk" || e.k === "smoke");
  const last = film.frames.length;
  return found.filter((m) => last - m.at > 10 && !known.some((e) => Math.abs(e.at - m.at) < 12)).sort((a, b) => a.d - b.d).slice(0, MISSES);
}

function highlights(film, map, star) {
  const name = (id) => film.guards.find((g) => g.id === id)?.name ?? "Un garde";
  let stolen = 0, locks = 0;
  const told = film.events.flatMap((e) => {
    if (e.k === "steal") {
      const vedette = star && Math.floor(e.x) === star.x && Math.floor(e.y) === star.y;
      const text = vedette ? (map.vault ? "Il vole le diamant !" : "Il vole l'œuvre vedette !") : `${ORDINALS[stolen] ?? "Encore une"} œuvre volée !`;
      stolen++;
      return [{ at: e.at, text, sound: "stolen" }];
    }
    if (e.k === "vault") return [{ at: e.at, text: ++locks < (map.vault?.locks ?? 3) ? `Clac ! Verrou n° ${locks} du coffre-fort` : "Le coffre-fort est ouvert !", sound: "vault" }];
    if (e.k === "bonk") return [{ at: e.at, text: `BONK ! Bonne nuit, ${name(e.who)}.`, sound: "bonk" }];
    if (e.k === "smoke") return [{ at: e.at, text: `${name(e.who)} le tenait presque…`, sound: "smoke" }];
    if (e.k === "coin") return [{ at: e.at, text: "Une pièce pour brouiller les pistes" }];
    if (e.k === "empty") return [{ at: e.at, text: `${name(e.who)} fouille une armoire vide` }];
    return [];
  });
  return [...told, ...nearMisses(film, map)].sort((a, b) => a.at - b.at);
}

/** Orientation de chaque garde à chaque image, d'après son trajet. */
function facings(film) {
  return film.guards.map((_, k) => {
    let dir = [0, 1];
    return film.frames.map((f, i) => {
      const next = film.frames[i + 1] ?? f;
      const dx = next[3 + k * 3] - f[3 + k * 3], dy = next[4 + k * 3] - f[4 + k * 3], d = Math.hypot(dx, dy);
      if (d > 0.05) dir = [dx / d, dy / d];
      return dir;
    });
  });
}

/** `arts` et `openExits` : tels qu'à la fin de la manche. `star` : l'œuvre vedette. */
export function createFilm(film, { map, arts, openExits, star }) {
  const { frames, events, step } = film;
  const moments = highlights(film, map, arts[star]);
  const slow = frames.map((_, i) => moments.some((m) => i >= m.at - BEFORE && i <= m.at + AFTER) || i > frames.length - 8);
  const raw = slow.map((s) => (s ? SLOW : FAST));
  const total = raw.reduce((a, b) => a + b, 0), scale = Math.min(1, LONGEST / total);
  const ends = []; // fin de chaque image, en secondes d'écran
  raw.reduce((t, d, i) => (ends[i] = t + d * scale), 0);
  const faces = facings(film);
  const recent = (k, i, seconds) => events.filter((e) => e.k === k && i >= e.at && (i - e.at) * step < seconds);

  return {
    duration: total * scale,
    moments,
    /** Tout ce que la télé doit dessiner à l'instant `t` (secondes d'écran). */
    at(t) {
      let i = ends.findIndex((e) => e > t);
      if (i < 0) i = frames.length - 1;
      const from = i ? ends[i - 1] : 0;
      const u = Math.min(1, Math.max(0, (t - from) / (ends[i] - from || 1)));
      const a = frames[i], b = frames[i + 1] ?? a;
      const mix = (n) => a[n] + (b[n] - a[n]) * u;
      const now = i + u;
      return {
        frame: i,
        caption: moments.findLast((m) => now >= m.at - BEFORE && now <= m.at + AFTER)?.text ?? "",
        sounds: moments.filter((m) => m.sound && m.at <= i),
        thief: { x: mix(0), y: mix(1), hidden: !!(a[2] & HIDDEN) },
        trail: [...frames.slice(0, i + 1).map((f) => [f[0], f[1]]), [mix(0), mix(1)]],
        coins: events.filter((e) => e.k === "coin" && e.at <= i),
        state: {
          guards: film.guards.map((g, k) => {
            const n = 3 + k * 3, s = a[n + 2], [fx, fy] = faces[k][i];
            return { ...g, x: mix(n), y: mix(n + 1), fx, fy, flash: !!(s & FLASH), stunned: !!(s & STUNNED), knocked: !!(s & KNOCKED) };
          }),
          star,
          vault: map.vault ? { opened: events.filter((e) => e.k === "vault" && e.at <= i).length, locks: map.vault.locks } : null,
          arts: arts.map((o) => ({ ...o, stolen: events.some((e) => e.k === "steal" && e.at <= i && Math.floor(e.x) === o.x && Math.floor(e.y) === o.y) })),
          openExits: events.some((e) => e.k === "alarm" && e.at <= i) ? openExits : [],
          locks: recent("lock", i, 9),
          cams: [], noises: [], footprints: [],
          searched: recent("empty", i, 2.5).map((e) => ({ x: Math.floor(e.x), y: Math.floor(e.y) })),
          smokes: recent("smoke", i, 3).map((e) => ({ x: e.x, y: e.y, left: 3 - (now - e.at) * step })),
          bonks: recent("bonk", i, 1.5).map((e) => ({ x: e.x, y: e.y, age: Math.max(0, (now - e.at) * step) })),
        },
      };
    },
  };
}
