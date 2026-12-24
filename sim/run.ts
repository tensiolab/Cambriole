// Lance beaucoup de manches et résume l'équilibre :
//   npm run sim -- [manches par cas] [réglages, ex. guardSpeed=2.6,coins=3] [court]
// Chaque cas tourne dans son propre processus, pour occuper tous les cœurs.
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { CONFIG, FULL, playRound, Setup } from "./play";
import { MAPS } from "../src/game/maps";

const [, , nArg = "100", tweaks = "", mode = "", only = ""] = process.argv;
const N = Number(nArg);
for (const kv of tweaks.split(",").filter(Boolean)) {
  const [k, v] = kv.split("=");
  if (!(k in CONFIG)) throw new Error(`Réglage inconnu : ${k}`);
  (CONFIG as any)[k] = Number(v);
}

/** Une seule carte, par exemple : CARTE=banque npm run sim -- 100 */
const carte = MAPS.findIndex((m) => m.id === process.env.CARTE);

const CASES: [string, Partial<Setup> & { players: number }][] = [2, 3, 4, 5, 6, 7, 8].map((n) => [`${n} joueurs`, { players: n }]);
if (mode !== "court") CASES.push(
  ["4 j., voleur sans pièce", { players: 4, thief: { ...FULL, coin: false } }],
  ["4 j., voleur sans cachette", { players: 4, thief: { ...FULL, hide: false } }],
  ["4 j., voleur sans matraque", { players: 4, thief: { ...FULL, baton: false } }],
  ["4 j., gardes sans talents", { players: 4, guards: { ...FULL, power: false } }],
  ["4 j., gardes sans fouille", { players: 4, guards: { ...FULL, search: false } }],
  ["5 j., garde corrompu", { players: 5, corrupt: true }],
  ["6 j., garde corrompu", { players: 6, corrupt: true }],
  ["8 j., garde corrompu", { players: 8, corrupt: true }],
  ["4 j., voleur débutant", { players: 4, thief: { ...FULL, skill: 0 } }],
  ["4 j., gardes débutants", { players: 4, guards: { ...FULL, skill: 0 } }],
);

function batch(label: string, o: Partial<Setup> & { players: number }) {
  const rs: ReturnType<typeof playRound>[] = [];
  for (let i = 0; i < N; i++) rs.push(playRound({ seed: 1000 + i, map: carte < 0 ? i % MAPS.length : carte, thief: FULL, guards: FULL, ...o }));
  type R = (typeof rs)[0];
  const avg = (f: (r: R) => number, l = rs) => l.reduce((a, r) => a + f(r), 0) / (l.length || 1);
  const pct = (f: (r: R) => boolean, l = rs) => `${Math.round(100 * avg((r) => (f(r) ? 1 : 0), l))} %`;
  const wins = (r: R) => r.winner === "thief";
  return {
    cas: label,
    "voleur gagne": pct(wins),
    musée: pct(wins, rs.filter((r) => r.mapId === "musee")),
    château: pct(wins, rs.filter((r) => r.mapId === "chateau")),
    banque: pct(wins, rs.filter((r) => r.mapId === "banque")),
    verrous: avg((r) => r.vault, rs.filter((r) => r.mapId === "banque")).toFixed(1),
    "coffre ouvert": pct((r) => r.vault >= CONFIG.vaultLocks, rs.filter((r) => r.mapId === "banque")),
    vedette: pct((r) => r.star, rs.filter((r) => r.mapId === "banque")),
    aube: pct((r) => r.reason === "dawn"),
    alarme: pct((r) => r.alarmAt >= 0),
    œuvres: avg((r) => r.stolen).toFixed(1),
    durée: `${Math.round(avg((r) => r.seconds))} s`,
    "<30 s": pct((r) => r.seconds < 30),
    repéré: avg((r) => r.sightings).toFixed(1),
    pièces: avg((r) => r.coins).toFixed(1),
    cachettes: avg((r) => r.hides).toFixed(1),
    "arrêts à la lampe": avg((r) => r.byLight).toFixed(1),
    matraque: avg((r) => r.bonks).toFixed(1),
    "pris au placard": pct((r) => r.foundInCloset),
  };
}

if (only) {
  console.log(JSON.stringify(batch(...CASES[Number(only) - 1])));
} else {
  const rows: object[] = [];
  let next = 0;
  const worker = async () => {
    while (next < CASES.length) {
      const i = next++;
      rows[i] = await new Promise((ok, fail) => {
        const c = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), nArg, tweaks, mode, String(i + 1)], { stdio: ["ignore", "pipe", "inherit"] });
        let out = "";
        c.stdout.on("data", (d) => (out += d));
        c.on("close", (code) => (code ? fail(new Error(`cas ${i + 1} en échec`)) : ok(JSON.parse(out))));
      });
    }
  };
  await Promise.all(Array.from({ length: availableParallelism() }, worker));
  console.log(`${N} manches par cas${tweaks ? `, avec ${tweaks}` : ""}`);
  console.table(rows);
}
