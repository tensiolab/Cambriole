// Décide quels sons la télé joue, à partir de ce qu'elle affiche.
//
// Règle du jeu à respecter : tout le monde entend la télé. Un son ne doit donc jamais
// révéler une chose qui n'est pas déjà visible à l'écran (par exemple un vol en cours).

const HURRY_SECONDS = 30;
const LAST_SECONDS = 10;
const SPOTTED_PAUSE = 4; // pas deux coups d'orchestre de suite si le voleur disparaît un instant
const CHASE_HOLD = 2.5; // la poursuite continue un peu après l'avoir perdu de vue

const noiseKey = (n) => `${n.x},${n.y}`;
const stolenCount = (s) => s.arts.filter((a) => a.stolen).length;

export function createTvSounds() {
  let prev = null;
  let lastSeen = -Infinity;
  let lastStinger = -Infinity;

  return {
    reset() {
      prev = null;
      lastSeen = lastStinger = -Infinity;
    },
    /** `now` en secondes, `width` = largeur de la carte. Renvoie les effets et l'ambiance. */
    update(state, now, width) {
      const effects = [];
      const stolen = stolenCount(state);

      if (prev) {
        const known = new Set(prev.noises.map(noiseKey));
        const fresh = state.noises.filter((n) => !known.has(noiseKey(n)));
        if (fresh.length) effects.push({ name: "steps", pan: ((fresh[0].x / width) * 2 - 1) * 0.7 });

        if (state.exitOpen && !prev.exitOpen) effects.push({ name: "exitOpen" });
        else if (stolen > stolenCount(prev)) effects.push({ name: "stolen" });

        if (state.thief && !prev.thief && now - lastStinger >= SPOTTED_PAUSE) {
          effects.push({ name: "spotted" });
          lastStinger = now;
        }
        if (state.timeLeft !== prev.timeLeft && state.timeLeft > 0 && state.timeLeft <= LAST_SECONDS) {
          effects.push({ name: "lastSeconds" });
        }
      }
      if (state.thief) lastSeen = now;
      prev = state;

      return {
        effects,
        mood: { stolen, chase: now - lastSeen < CHASE_HOLD, hurry: state.timeLeft <= HURRY_SECONDS },
      };
    },
  };
}
