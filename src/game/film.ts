// Enregistrement d'une manche, envoyé à la télé quand elle est finie : public/film.js en tire la reconstitution.

export interface FilmEvent {
  k: "steal" | "alarm" | "bonk" | "smoke" | "coin" | "lock" | "camera" | "empty" | "vault";
  at: number; // indice de l'image
  x: number;
  y: number;
  who?: string; // le garde concerné
}

export interface Film {
  step: number; // secondes entre deux images
  guards: { id: string; name: string; color: number; power: string | null; ally: boolean }[];
  /** [voleur x, y, état, puis x, y, état de chaque garde], dans l'ordre de `guards`. */
  frames: number[][];
  events: FilmEvent[];
}

// États, à additionner (mêmes valeurs dans public/film.js)
export const SEEN = 2;
export const THIEF = { hidden: 1, stealing: 4 };
export const GUARD = { stunned: 1, knocked: 2, flash: 4 };
