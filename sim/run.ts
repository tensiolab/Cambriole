// Lance beaucoup de manches et résume l'équilibre : npm run sim -- [manches par cas] [réglages] [court]
import { CONFIG, FULL, playRound, Setup } from "./play";
import { MAPS } from "../src/game/maps";

const N = Number(process.argv[2] ?? 100);

function batch(label: string, o: Partial<Setup> & { players: number }) {
  const rs: ReturnType<typeof playRound>[] = [];
  for (let i = 0; i < N; i++) rs.push(playRound({ seed: 1000 + i, map: i % MAPS.length, thief: FULL, guards: FULL, ...o }));
  const avg = (f: (r: (typeof rs)[0]) => number) => rs.reduce((a, r) => a + f(r), 0) / N;
  const pct = (f: (r: (typeof rs)[0]) => boolean) => `${Math.round(100 * avg((r) => (f(r) ? 1 : 0)))} %`;
  return {
    cas: label,
    "voleur gagne": pct((r) => r.winner === "thief"),
    musée: `${Math.round((200 / N) * rs.filter((r) => r.mapId === "musee" && r.winner === "thief").length)} %`,
    manoir: `${Math.round((200 / N) * rs.filter((r) => r.mapId === "manoir" && r.winner === "thief").length)} %`,
    capturé: pct((r) => r.reason === "caught"),
    aube: pct((r) => r.reason === "dawn"),
    alarme: pct((r) => r.alarmAt >= 0),
    œuvres: avg((r) => r.stolen).toFixed(1),
    durée: `${Math.round(avg((r) => r.seconds))} s`,
    "<30 s": pct((r) => r.seconds < 30),
    repéré: avg((r) => r.sightings).toFixed(1),
    pièces: avg((r) => r.coins).toFixed(1),
    cachettes: avg((r) => r.hides).toFixed(1),
    trouvé: pct((r) => r.foundInCloset),
  };
}

if (process.argv[3]) for (const kv of process.argv[3].split(",")) {
  // Essai d'un réglage : npm run sim -- 100 guardSpeed=2.6,coins=3
  const [k, v] = kv.split("=");
  if (!(k in CONFIG)) throw new Error(`Réglage inconnu : ${k}`);
  (CONFIG as any)[k] = Number(v);
}
console.log(`${N} manches par ligne`);
console.table([2, 3, 4, 5, 6, 8].map((n) => batch(`${n} joueurs`, { players: n })));
if (!process.argv[4]) console.table([
  batch("4 j., voleur sans pièce", { players: 4, thief: { ...FULL, coin: false } }),
  batch("4 j., voleur sans cachette", { players: 4, thief: { ...FULL, hide: false } }),
  batch("4 j., gardes sans talents", { players: 4, guards: { ...FULL, power: false } }),
  batch("4 j., gardes sans fouille", { players: 4, guards: { ...FULL, search: false } }),
  batch("4 j., garde corrompu", { players: 4, corrupt: true }),
  batch("6 j., garde corrompu", { players: 6, corrupt: true }),
  batch("4 j., voleur débutant", { players: 4, thief: { ...FULL, skill: 0 } }),
  batch("4 j., gardes débutants", { players: 4, guards: { ...FULL, skill: 0 } }),
]);
