# Cambriole

Jeu de party familial : la **télé** montre le musée, chaque **téléphone** sert de manette.
Un joueur est le voleur (invisible à la télé), les autres sont les gardes.

## Jouer à la maison (réseau Wi-Fi)

```bash
npm install
npm run dev          # lance le serveur local sur le port 8787, visible sur le Wi-Fi
```

1. Trouve l'adresse IP locale de ton ordi (ex. `192.168.1.42`).
2. Sur la télé (ou l'ordi branché en HDMI) : `http://192.168.1.42:8787/tv`
3. Sur les téléphones (même Wi-Fi) : scanne le code QR affiché à la télé.
4. Le premier joueur arrivé (★) lance la partie.

## Mettre en ligne sur Cloudflare

```bash
npx wrangler login
npm run deploy
```

Ou, mieux à long terme : dans le tableau de bord Cloudflare, **Workers & Pages → Créer → Importer un dépôt Git**,
choisis ce dépôt. Chaque push sur `main` redéploie automatiquement.

## Règles du prototype

- **Voleur** : touche la carte pour marcher, touche deux fois pour courir (plus rapide, mais fait des ondes de bruit à la télé).
  Garde le bouton « Voler » appuyé 3 s près d'une œuvre. Vole les 3 œuvres puis sors par la porte verte.
- **Gardes** : touche la carte pour te déplacer. Ta lampe éclaire loin pendant 2,5 s, puis recharge 7 s.
  Le voleur apparaît à la télé quand un garde le voit (cône de vision, lampe, ou tout près). Touche-le pour le capturer.
- L'aube arrive après 4 minutes : les gardes gagnent.
- À la fin, la télé rejoue le vrai chemin du voleur. Le voleur change à chaque manche.

## Organisation du code

```
src/game/      logique pure (aucun réseau) — portable vers un autre serveur ou moteur
  engine.ts    règles, simulation, ce que chaque écran a le droit de voir
  maps.ts      cartes en ASCII (facile d'en ajouter)
  path.ts      A*, ligne de vue
src/room.ts    Durable Object = une salle : relie les WebSockets à la logique
src/worker.ts  routes /api/new et /ws/:code, sert le dossier public/
public/        tv.html (écran télé), index.html (manette), render.js (carte, lumières)
  images.js    chargement des images, uniforme des gardes repeint à la couleur du joueur
  images/      personnages (profil, face, dos), œuvres, objets, textures et fonds
  fonts/       Rakkas et Patrick Hand (licence SIL OFL)
  synth.js     tous les bruitages et la musique, fabriqués par le navigateur (aucun fichier audio)
  tv-sounds.js quels sons la télé joue, selon ce qu'elle affiche
  sound.js     déblocage du son, volumes et boutons
test/          tests de la logique : npm test
```

Le serveur décide de tout et n'envoie à la télé et aux gardes la position du voleur
que lorsqu'il est repéré : impossible de tricher en regardant le code de la page.

Réglages (vitesses, durées, portées) : objet `CONFIG` au début de `src/game/engine.ts`.

## Style visuel

Vieux musée d'art français, la nuit, en bande dessinée franco-belge. Les images de `public/images/` viennent de Midjourney,
puis ont été découpées et mises à la même taille et aux mêmes couleurs. Les textes sont dans des cartouches.
Le décor (parquet, marbre dans la plus grande salle, boiseries, fenêtres, clair de lune) est assemblé
à partir du plan de la carte : une nouvelle carte est habillée toute seule, quelle que soit sa taille.

## Sons et musique

- **Télé** : une valse musette originale, qui suit la partie (œuvres volées, poursuite, 30 dernières secondes), et les bruitages.
  Les navigateurs bloquent le son au départ : clique ou appuie sur OK une fois. Boutons « Musique » et « Sons » en bas à droite.
- **Téléphones** : lampe des gardes et fin de manche. Le téléphone du voleur reste muet pendant la manche, pour ne pas le trahir.
- Règle à garder : la télé ne joue jamais un son qui révèle une chose qu'elle n'affiche pas (`test/tv-sounds.test.ts`).

## Ajouter une carte

Dans `src/game/maps.ts`, ajoute une entrée à `MAPS` : `#` mur, `.` sol, `A` œuvre,
`E` sortie (sur un bord), `T` départ du voleur, `G` départs des gardes.
`npm test` vérifie que toutes les cases sont accessibles.

## Limites connues (prototype)

- Pas encore de placards, de pièce à lancer ni de caméras.
- Une salle reste en mémoire tant qu'au moins un écran est connecté.
