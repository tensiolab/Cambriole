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
Si rien ne se publie, vérifie dans **Settings → Builds** du Worker que ce dépôt est toujours relié.

## Règles

De 2 à 8 joueurs : un voleur, les autres sont gardes. Chacun **dessine son chemin avec le doigt**.

- **But du voleur** : voler 3 des 5 œuvres (2 à partir de 7 joueurs), puis fuir par une sortie verte.
- **But des gardes** : toucher le voleur, le garder 2 s dans la lumière, ou tenir 4 minutes jusqu'à l'aube.

Le voleur est invisible à la télé, sauf quand un garde ou une caméra le voit. Il dispose de :

| Bouton | Effet |
| --- | --- |
| Voler | Rester appuyé 3 s près d'une œuvre. Le doigt peut glisser, ou se relever moins d'une seconde |
| Courir | Presque deux fois plus vite, mais fait des ondes de bruit à la télé |
| Pièce (2) | Fait le même bruit qu'une course, à l'endroit choisi |
| Se cacher | Dans un placard, 15 s au plus : seul un garde qui fouille peut le trouver |
| Matraque | Assomme 5 s un garde tout proche, puis 25 s de recharge. Le « BONK ! » montre le voleur à tout le monde |
| Fumigène 💨 | Automatique : évite une capture. Il en a davantage quand il y a plus de gardes |

Sur les téléphones, les actions sont des icônes : grises quand elles sont impossibles, dorées quand elles sont disponibles, vertes et battantes quand elles sont possibles à cet endroit, bleues quand elles sont en cours.

Dans le halo ou la lampe d'un garde, un **cadran rouge** se remplit au-dessus du voleur. Plein, il vaut une capture ; hors de la lumière, il se vide aussi vite.

Chaque garde a une lampe, peut fouiller les placards, et reçoit un talent :

- **Vidéo** : allume une caméra 3 s.
- **Chien** : montre les traces du voleur autour du garde, vieilles d'au moins 2 s.
- **Grille** : ferme un passage au voleur 9 s, les gardes passent quand même.

L'**œuvre vedette**, sous une étoile tirée au sort, rapporte deux points au lieu d'un.
À la dernière œuvre, **l'alarme sonne** : 45 s au plus, deux sorties tirées au sort s'ouvrent (entrer dans leur zone verte suffit pour s'enfuir), et le bruit couvre les pas.
Le **garde corrompu** (option de l'hôte, dès 5 joueurs) voit le voleur, gagne avec lui, et ne peut pas le capturer.
À la fin de chaque manche, la télé montre la **reconstitution** : tout le casse en accéléré, ralenti aux moments forts, avec les gardes passés à deux pas du voleur sans le voir.
Quand chacun a joué le voleur une fois, la télé affiche le **podium** et les titres de la soirée.

Avant chaque manche, l'hôte (★) choisit le lieu sur son téléphone, ou laisse le hasard décider :

- **Musée des Beaux-Arts** ;
- **Château de Rochenoire** : derrière deux tapisseries rouges, des passages secrets que seul le voleur peut prendre. Un garde posté juste devant peut l'y attraper ;
- **Banque Beaumarchais** : le diamant, toujours en vedette, est dans la salle des coffres. Sa porte a trois verrous, 2 s chacun. Chaque verrou claque à la télé quand il cède, et reste ouvert même si le voleur s'enfuit. Le diamant suffit à lui seul : dès qu'il est volé, l'alarme sonne et il ne reste qu'à fuir.

Il peut aussi lancer une **manche d'essai** de 30 secondes : boutons légendés, voleur visible, recharges rapides, et rien ne compte.

## Organisation du code

```
src/game/      logique pure (aucun réseau) — portable vers un autre serveur ou moteur
  engine.ts    règles, simulation, ce que chaque écran a le droit de voir
  maps.ts      cartes en ASCII (facile d'en ajouter)
  film.ts      enregistrement de la manche, pour la reconstitution
  path.ts      A*, ligne de vue, tracé au doigt qui glisse le long des murs
  scores.ts    points, podium et titres
src/room.ts    Durable Object = une salle : relie les WebSockets à la logique
src/worker.ts  routes /api/new et /ws/:code, sert le dossier public/
public/        tv.html (écran télé), index.html (manette), render.js (carte, lumières)
  film.js      la reconstitution : accélérés, ralentis et commentaires, à partir du film
  images.js    chargement des images, uniforme des gardes repeint à la couleur du joueur
  images/      personnages (profil, face, dos), œuvres, objets, textures et fonds
  fonts/       Rakkas et Patrick Hand (licence SIL OFL)
  synth.js     tous les bruitages et la musique, fabriqués par le navigateur (aucun fichier audio)
  tv-sounds.js quels sons la télé joue, selon ce qu'elle affiche
  sound.js     déblocage du son, volumes et boutons
sim/           joueurs simulés, pour régler l'équilibre : npm run sim
test/          tests de la logique : npm test
```

Le serveur décide de tout et n'envoie à la télé et aux gardes la position du voleur
que lorsqu'il est repéré : impossible de tricher en regardant le code de la page.

Réglages (vitesses, durées, portées) : objet `CONFIG` au début de `src/game/engine.ts`.

## Style visuel

Vieux musée d'art français, la nuit, en bande dessinée franco-belge. Les images de `public/images/` viennent de Midjourney,
puis ont été découpées et mises à la même taille et aux mêmes couleurs. Le logo, `logo.svg`, est dessiné à la main : lettres Rakkas, et la lune à la place du point du « i », avec la silhouette du voleur de `titre.webp`. Les textes sont dans des cartouches.
Le décor (parquet, marbre dans la plus grande salle, boiseries, fenêtres, clair de lune) est assemblé
à partir du plan de la carte (les fenêtres seulement sur les murs extérieurs, les sorties de face en haut, vues de dessus ailleurs) : une nouvelle carte est habillée toute seule, quelle que soit sa taille.

## Sons et musique

- **Télé** : une valse musette originale, qui suit la partie (œuvres volées, poursuite, 30 dernières secondes), et les bruitages.
  Les navigateurs bloquent le son au départ : clique ou appuie sur OK une fois. Boutons « Musique » et « Sons » en bas à droite.
- **Téléphones** : lampe des gardes et fin de manche. Le téléphone du voleur reste muet pendant la manche, pour ne pas le trahir.
- Règle à garder : la télé ne joue jamais un son qui révèle une chose qu'elle n'affiche pas (`test/tv-sounds.test.ts`).

## Ajouter une carte

Dans `src/game/maps.ts`, ajoute une entrée à `MAPS` : `#` mur, `.` sol, `A` œuvre,
`E` sorties (sur un bord), `T` départs possibles du voleur, `G` départs des gardes,
`D` passage à grille, `C` placard, `V` caméra (`C` et `V` toujours avec un mur juste au-dessus),
`P` passage secret (dans un mur horizontal), `F` porte de coffre-fort (dans un mur horizontal, épais d'une ou deux cases : l'œuvre enfermée derrière devient la vedette). Il faut aussi sa vignette, `public/images/carte-<id>.webp`.
Sans rien d'autre, elle prend l'habillage du musée ; `THEMES`, dans `public/render.js`, lui en donne un autre (sols, murs, portes, trésors).
`npm test` vérifie que toutes les cases sont accessibles.

## Simulations

`npm run sim -- 100` fait jouer 100 manches par nombre de joueurs et affiche qui gagne.
`CARTE=banque npm run sim -- 80` ne joue que sur une carte.
`npm run sim -- 50 guardSpeed=3,coins=3 court` essaie d'autres réglages de `CONFIG`.

Chaque joueur simulé décide seulement avec ce que son téléphone et la télé affichent (`sim/perception.ts`),
avec un temps de réaction, un doigt qui tremble, et des gardes qui se parlent à voix haute devant le voleur.
Ces chiffres servent à comparer des réglages. Ils ne remplacent pas une vraie partie.

## Limites connues (prototype)

- Une salle reste en mémoire tant qu'au moins un écran est connecté.
