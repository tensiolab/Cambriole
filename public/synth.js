// Tous les sons du jeu, fabriqués par le navigateur (Web Audio) : aucun fichier audio
// à télécharger et aucun droit d'auteur à gérer.
//
// Ce module ne connaît ni la page ni le jeu. Il reçoit un contexte audio, ce qui permet
// aussi de l'enregistrer dans un fichier avec un OfflineAudioContext.

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function createSynth(ctx, { reverb = true, rng = Math.random } = {}) {
  // ---------- Mélangeur : musique et effets, puis un limiteur commun ----------
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -12;
  master.ratio.value = 8;
  master.attack.value = 0.004;
  master.release.value = 0.2;
  master.connect(ctx.destination);

  const fxBus = ctx.createGain();
  fxBus.connect(master);
  const musicBus = ctx.createGain(); // volume choisi par le joueur
  musicBus.connect(master);
  const duck = ctx.createGain(); // baisse la musique pendant les effets importants
  duck.connect(musicBus);

  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) noiseData[i] = rng() * 2 - 1;

  function addReverb(bus, amount) {
    const len = Math.floor(ctx.sampleRate * 1.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (rng() * 2 - 1) * (1 - i / len) ** 3;
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = amount;
    bus.connect(conv).connect(wet);
    return wet;
  }
  if (reverb) {
    addReverb(duck, 0.22).connect(musicBus);
    addReverb(fxBus, 0.18).connect(master);
  }

  // ---------- Briques de base ----------

  /** Enveloppe : attaque rapide puis extinction. */
  function envelope(t, dur, vol, attack = 0.004) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.01));
    return g;
  }

  /** Une note. `to` fait glisser la hauteur, `cut` adoucit le timbre. */
  function tone(out, t, { f, to, dur = 0.2, vol = 0.2, type = "sine", attack, cut, q = 0.7 }) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = envelope(t, dur, vol, attack);
    if (cut) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = q;
      lp.frequency.setValueAtTime(cut, t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.3), t + dur);
      o.connect(lp).connect(g);
    } else {
      o.connect(g);
    }
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  /** Un souffle filtré : percussions, pas, verre brisé. */
  function noise(out, t, { f, to, dur = 0.05, vol = 0.2, type = "bandpass", q = 1, attack = 0.001 }) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuffer;
    s.loop = true;
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    if (to) b.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = envelope(t, dur, vol, attack);
    s.connect(b).connect(g).connect(out);
    s.start(t, rng() * 0.9);
    s.stop(t + dur + 0.05);
  }

  function panned(out, pan) {
    if (!pan || !ctx.createStereoPanner) return out;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(out);
    return p;
  }

  function duckMusic(t, dur, level = 0.35) {
    duck.gain.cancelScheduledValues(t);
    duck.gain.setTargetAtTime(level, t, 0.03);
    duck.gain.setTargetAtTime(1, t + dur, 0.35);
  }

  // ---------- Instruments de l'orchestre ----------

  const bass = (t, n, vol = 0.34, dur = 0.34) => {
    tone(duck, t, { f: hz(n), dur, vol, type: "triangle", cut: 1400 });
    // Une octave plus haut, pour rester audible sur les petits haut-parleurs d'une télé.
    tone(duck, t, { f: hz(n + 12), dur: dur * 0.6, vol: vol * 0.35, type: "sawtooth", cut: 900 });
  };
  const vibes = (t, n, vol = 0.13, dur = 1.1) => {
    tone(duck, t, { f: hz(n), dur, vol });
    tone(duck, t, { f: hz(n) * 4, dur: dur * 0.25, vol: vol * 0.3 });
  };
  const pizz = (t, n, vol = 0.12) => tone(duck, t, { f: hz(n), dur: 0.22, vol, type: "sawtooth", cut: 2200 });
  /** Accordéon musette : trois anches légèrement désaccordées, d'où le son qui « tremble ». */
  const accordion = (t, n, dur, vol = 0.07, out = duck) => {
    const g = ctx.createGain();
    const end = t + Math.max(0.09, dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.linearRampToValueAtTime(vol * 0.75, end - 0.04);
    g.gain.linearRampToValueAtTime(0.0001, end + 0.05);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3200;
    lp.connect(g).connect(out);
    for (const cents of [-14, 0, 13]) {
      const o = ctx.createOscillator();
      o.type = cents ? "sawtooth" : "square";
      o.frequency.value = hz(n);
      o.detune.value = cents;
      o.connect(lp);
      o.start(t);
      o.stop(end + 0.06);
    }
  };
  /** Accord sec de guitare, la « pompe » des 2e et 3e temps. */
  const strum = (t, notes, vol = 0.07) => {
    notes.forEach((n, i) => tone(duck, t + i * 0.008, { f: hz(n), dur: 0.15, vol, type: "sawtooth", cut: 2400 }));
  };
  const hat = (t, vol = 0.05, dur = 0.04) => noise(duck, t, { f: 7500, type: "highpass", dur, vol });
  const brush = (t, vol = 0.05) => noise(duck, t, { f: 3200, dur: 0.14, vol, q: 0.6, attack: 0.02 });
  const kick = (t, vol = 0.4) => tone(duck, t, { f: 150, to: 48, dur: 0.16, vol });
  const clock = (t, high) => {
    noise(duck, t, { f: high ? 3600 : 2700, dur: 0.03, vol: 0.4, q: 8 });
    tone(duck, t, { f: high ? 1900 : 1500, dur: 0.03, vol: 0.05 });
  };

  // ---------- Musique ----------
  // Une valse musette originale en ré mineur : 16 mesures à trois temps, notées en croches
  // (6 par mesure). Le salon et la partie partagent la grille ; seuls le tempo et les
  // instruments changent.

  const BAR = 6;
  const _ = null; // la note précédente continue
  const Dm = { bass: [38, 45], notes: [62, 65, 69] };
  const D7 = { bass: [38, 45], notes: [60, 66, 69] };
  const Gm = { bass: [43, 38], notes: [62, 67, 70] };
  const A7 = { bass: [45, 40], notes: [61, 64, 67] };
  const CHORDS = [Dm, Dm, A7, A7, A7, A7, Dm, Dm, D7, D7, Gm, Gm, Dm, A7, Dm, A7];
  // 0 = silence
  const WALTZ = [
    [69, _, 74, _, 77, _], [76, 77, 76, 74, 73, 74], [76, _, _, _, 73, _], [69, _, _, _, 0, _],
    [67, _, 73, _, 76, _], [79, 81, 79, 76, 73, 70], [69, _, _, _, 74, _], [77, _, _, _, 0, _],
    [78, _, 78, 79, 81, _], [84, _, 81, _, 78, _], [79, _, 82, _, 81, 79], [74, _, _, _, 70, _],
    [69, _, 74, _, 77, _], [76, 75, 76, 79, 76, 73], [74, _, _, _, _, _], [0, _, 69, 70, 71, 73],
  ];
  // En partie : des bribes de la valse, sur la pointe des pieds.
  const SNEAK = [
    [0, _, 0, _, 74, 73], [74, 0, _, _, _, _], [0, _, 73, 0, 70, 0], [69, 0, _, _, _, _],
    [0, _, 0, _, 76, 75], [76, 0, _, _, 73, 0], [0, _, 74, 0, 69, 0], [65, 0, _, _, _, _],
    [0, _, 0, _, 78, 77], [78, 0, _, _, 72, 0], [0, _, 70, 0, 74, 0], [67, 0, _, _, _, _],
    [0, _, 69, 68, 69, 0], [0, _, 73, 0, 76, 0], [74, 0, _, _, _, _], [0, _, _, _, _, _],
  ];
  const NOTES = BAR * WALTZ.length;

  /** Note qui commence sur cette croche, avec sa longueur en croches. */
  function noteAt(tune, s) {
    const flat = (k) => tune[Math.floor(k / BAR)][k % BAR];
    const n = flat(s);
    if (!n) return null;
    let len = 1;
    while (s + len < NOTES && flat(s + len) === _) len++;
    return { n, len };
  }

  let mode = "off"; // off | lobby | play
  let mood = { stolen: 0, chase: false, hurry: false };
  let step = 0;
  let next = 0;
  let lick = true;

  /** Noires par minute. */
  function tempo() {
    if (mode === "lobby") return 168;
    if (mood.chase) return 216;
    return 118 + Math.min(4, mood.stolen) * 8 + (mood.hurry ? 18 : 0);
  }

  function playStep(t, eighth) {
    const s = step % NOTES;
    const chord = CHORDS[Math.floor(s / BAR)];
    const i = s % BAR;
    const bar = Math.floor(step / BAR);
    const root = chord.bass[bar % 2];
    const chorus = Math.floor(step / NOTES);
    const downbeat = i === 0;
    const upbeat = i === 2 || i === 4;

    if (mode === "lobby") {
      if (downbeat) bass(t, root);
      if (upbeat) {
        strum(t, chord.notes);
        brush(t, 0.05);
      }
      const m = noteAt(WALTZ, s);
      if (!m) return;
      // L'accordéon joue le thème, puis une boîte à musique le reprend plus doucement.
      if (chorus % 2 === 0) accordion(t, m.n, m.len * eighth * 0.92);
      else {
        vibes(t, m.n, 0.12, 0.9);
        pizz(t, m.n, 0.05);
      }
      return;
    }

    if (mood.chase) {
      // La valse s'emballe : l'accordéon court en croches.
      if (i % 2 === 0) bass(t, downbeat ? root : root + 12, 0.3, 0.16);
      if (downbeat) kick(t);
      if (upbeat) {
        strum(t, chord.notes, 0.075);
        hat(t, 0.07);
      }
      const run = [...chord.notes, chord.notes[0] + 12];
      accordion(t, run[[0, 1, 2, 3, 2, 1][i]] + 12, eighth * 0.8, 0.06);
    } else {
      if (step % (BAR * 4) === 0) lick = step === 0 || rng() < 0.7;
      if (downbeat) bass(t, root, 0.5, 0.34);
      if (upbeat && (i === 2 || mood.stolen >= 1)) for (const n of chord.notes) pizz(t, n, 0.065);
      const m = lick && noteAt(SNEAK, s);
      if (m) {
        if (chorus % 2 === 0) pizz(t, m.n, 0.22);
        else accordion(t, m.n, eighth * 0.7, 0.09);
      }
      if (mood.stolen >= 1 && upbeat) brush(t, 0.05);
      if (mood.stolen >= 2 && downbeat) kick(t, 0.22);
      if (mood.stolen >= 2 && i === 5) hat(t, 0.04);
    }
    if (mood.hurry && i % 2 === 0) clock(t, downbeat);
  }

  const music = {
    get mode() { return mode; },
    /** Change de musique ; `after` laisse un silence (en secondes) avant la reprise. */
    set(name, { after = 0, at = ctx.currentTime } = {}) {
      if (name === mode && !after) return;
      mode = name;
      step = 0;
      next = at + 0.05 + after;
      mood = { stolen: 0, chase: false, hurry: false };
    },
    setMood(m) { mood = { ...mood, ...m }; },
    /** Programme les notes jusqu'à l'instant `until`. À appeler régulièrement. */
    fill(until, now = ctx.currentTime) {
      if (mode === "off") return;
      if (next < now - 0.1) next = now + 0.05; // page mise en veille : on ne rattrape pas le retard
      while (next < until) {
        const eighth = 30 / tempo();
        playStep(next, eighth);
        next += eighth;
        step++;
      }
    },
  };

  // ---------- Effets ----------

  const arpeggio = (t, notes, gap, opts) => notes.forEach((n, i) => tone(fxBus, t + i * gap, { f: hz(n), ...opts }));

  const fx = {
    // Télé
    join(t, { n = 0 }) {
      const base = 62 + [0, 3, 5, 7, 10, 12, 15, 17][n % 8];
      tone(fxBus, t, { f: hz(base), to: hz(base + 12), dur: 0.12, vol: 0.25, type: "triangle" });
      tone(fxBus, t + 0.1, { f: hz(base + 12), dur: 0.35, vol: 0.22 });
    },
    start(t) {
      duckMusic(t, 1.4, 0.05);
      for (const [d, n] of [[0, 50], [0.18, 53], [0.36, 56]]) {
        for (const k of [0, 12, 15]) tone(fxBus, t + d, { f: hz(n + k), dur: 0.16, vol: 0.12, type: "sawtooth", cut: 2400 });
      }
      for (const n of [45, 57, 61, 67]) tone(fxBus, t + 0.54, { f: hz(n), dur: 1.1, vol: 0.12, type: "sawtooth", cut: 3000 });
      noise(fxBus, t + 0.54, { f: 6000, type: "highpass", dur: 0.9, vol: 0.09 });
    },
    steps(t, { pan = 0 }) {
      const out = panned(fxBus, pan);
      for (const d of [0, 0.2]) {
        tone(out, t + d, { f: 170, to: 70, dur: 0.09, vol: 0.45, type: "triangle" });
        noise(out, t + d, { f: 900, dur: 0.05, vol: 0.4, q: 0.8 });
      }
    },
    spotted(t) {
      duckMusic(t, 0.5, 0.2);
      for (const [d, dur] of [[0, 0.12], [0.16, 0.6]]) {
        for (const n of [62, 68, 74, 77]) tone(fxBus, t + d, { f: hz(n), dur, vol: 0.2, type: "sawtooth", cut: 4500 });
      }
    },
    stolen(t) {
      duckMusic(t, 1.1);
      noise(fxBus, t, { f: 5200, type: "highpass", dur: 0.28, vol: 0.3 });
      for (let i = 0; i < 9; i++) {
        tone(fxBus, t + 0.02 + rng() * 0.3, { f: 2200 + rng() * 3800, dur: 0.12 + rng() * 0.2, vol: 0.06 });
      }
      for (let i = 0; i < 3; i++) {
        tone(fxBus, t + 0.4 + i * 0.26, { f: 880, dur: 0.13, vol: 0.12, type: "square", cut: 3000 });
        tone(fxBus, t + 0.53 + i * 0.26, { f: 660, dur: 0.13, vol: 0.12, type: "square", cut: 3000 });
      }
    },
    exitOpen(t) {
      fx.stolen(t);
      duckMusic(t, 2.6);
      // La sirène française à deux tons.
      for (let i = 0; i < 4; i++) {
        tone(fxBus, t + 1.25 + i * 0.36, { f: i % 2 ? 488 : 435, dur: 0.42, vol: 0.2, type: "sawtooth", cut: 2600, attack: 0.02 });
      }
    },
    smoke(t) {
      duckMusic(t, 0.8, 0.3);
      noise(fxBus, t, { f: 500, to: 3000, dur: 0.9, vol: 0.5, q: 0.5, attack: 0.02 });
      tone(fxBus, t, { f: 200, to: 60, dur: 0.25, vol: 0.4 });
    },
    bonk(t) {
      duckMusic(t, 0.6, 0.3);
      noise(fxBus, t, { f: 900, dur: 0.05, vol: 0.5, q: 1 });
      tone(fxBus, t, { f: 320, to: 110, dur: 0.22, vol: 0.5 });
      // Les étoiles tournent
      for (let i = 0; i < 6; i++) tone(fxBus, t + 0.25 + i * 0.11, { f: i % 2 ? 1760 : 2093, dur: 0.12, vol: 0.07, type: "triangle" });
    },
    // Verrou du coffre-fort : le volant grince, puis un gros pêne d'acier tombe
    vault(t) {
      duckMusic(t, 0.6, 0.4);
      for (let i = 0; i < 4; i++) noise(fxBus, t + i * 0.06, { f: 1900 + i * 150, dur: 0.03, vol: 0.25, q: 6 });
      noise(fxBus, t + 0.28, { f: 500, dur: 0.12, vol: 0.6, q: 1 });
      tone(fxBus, t + 0.28, { f: 130, to: 48, dur: 0.4, vol: 0.55 });
      for (const f of [311, 466, 739]) tone(fxBus, t + 0.29, { f, dur: 0.9, vol: 0.07, type: "triangle" });
    },
    gate(t) {
      for (let i = 0; i < 5; i++) noise(fxBus, t + i * 0.05, { f: 2600 - i * 200, dur: 0.04, vol: 0.3, q: 5 });
      for (const f of [220, 415, 690]) tone(fxBus, t + 0.28, { f, dur: 0.5, vol: 0.1, type: "triangle" });
    },
    camera(t) {
      tone(fxBus, t, { f: 1500, dur: 0.06, vol: 0.12, type: "square", cut: 4000 });
      tone(fxBus, t + 0.12, { f: 1500, dur: 0.06, vol: 0.12, type: "square", cut: 4000 });
    },
    dog(t) {
      for (const d of [0, 0.24]) {
        tone(fxBus, t + d, { f: 520, to: 230, dur: 0.13, vol: 0.32, type: "sawtooth", cut: 1800, attack: 0.01 });
        noise(fxBus, t + d, { f: 1100, dur: 0.09, vol: 0.25, q: 1 });
      }
    },
    closet(t) {
      tone(fxBus, t, { f: 240, to: 420, dur: 0.35, vol: 0.1, type: "sawtooth", cut: 1500, attack: 0.05 });
      noise(fxBus, t + 0.4, { f: 400, dur: 0.08, vol: 0.4 });
    },
    lastSeconds(t) {
      tone(fxBus, t, { f: 1046, dur: 0.09, vol: 0.16, type: "square", cut: 4000 });
    },
    caught(t) {
      // Deux coups de sifflet, puis la porte de la cellule.
      for (const [d, dur] of [[0, 0.2], [0.28, 0.6]]) {
        const o = tone(fxBus, t + d, { f: 2150, dur, vol: 0.22, attack: 0.02 });
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 34;
        depth.gain.value = 170;
        lfo.connect(depth).connect(o.frequency);
        lfo.start(t + d);
        lfo.stop(t + d + dur + 0.05);
        noise(fxBus, t + d, { f: 2300, dur, vol: 0.12, q: 4, attack: 0.02 });
      }
      const c = t + 1.15;
      for (const f of [187, 311, 523, 797, 1213, 1871]) tone(fxBus, c, { f, dur: 1.3 - f / 2400, vol: 0.075, type: "triangle" });
      tone(fxBus, c, { f: 110, to: 45, dur: 0.35, vol: 0.4 });
      noise(fxBus, c, { f: 1400, dur: 0.12, vol: 0.3 });
    },
    escaped(t) {
      // Bouquet final à l'accordéon.
      [69, 74, 78, 81, 78, 81].forEach((n, i) => accordion(t + i * 0.11, n, 0.1, 0.12, fxBus));
      for (const n of [62, 66, 69, 74, 86]) accordion(t + 0.7, n, 1.3, 0.055, fxBus);
      tone(fxBus, t + 0.7, { f: hz(38), dur: 0.9, vol: 0.35, type: "triangle" });
      noise(fxBus, t + 0.7, { f: 6000, type: "highpass", dur: 1.1, vol: 0.08 });
    },
    dawn(t) {
      // Cocorico !
      const calls = [[0, 0.14, 620, 760], [0.2, 0.14, 680, 820], [0.4, 0.26, 760, 1120], [0.7, 0.95, 1080, 560]];
      for (const [d, dur, f, to] of calls) {
        const formant = ctx.createBiquadFilter();
        formant.type = "bandpass";
        formant.frequency.value = 1500;
        formant.Q.value = 1.2;
        formant.connect(fxBus);
        tone(formant, t + d, { f, to, dur, vol: 0.55, type: "sawtooth", attack: 0.03 });
        tone(formant, t + d, { f: f * 1.01, to: to * 1.01, dur, vol: 0.3, type: "square", attack: 0.03 });
      }
      for (const n of [50, 57, 62, 66]) tone(fxBus, t + 1.75, { f: hz(n), dur: 1.4, vol: 0.11, type: "triangle" });
    },
    abandoned(t) {
      arpeggio(t, [65, 62], 0.2, { dur: 0.4, vol: 0.2, type: "triangle" });
    },

    // Téléphones
    lampOn(t) {
      noise(fxBus, t, { f: 2600, dur: 0.02, vol: 0.7, q: 1.5 });
      noise(fxBus, t + 0.05, { f: 1500, dur: 0.03, vol: 0.6, q: 1.5 });
    },
    lampReady(t) {
      tone(fxBus, t, { f: 880, dur: 0.1, vol: 0.18 });
      tone(fxBus, t + 0.08, { f: 1318, dur: 0.22, vol: 0.18 });
    },
    win(t) {
      arpeggio(t, [69, 74, 78, 81], 0.1, { dur: 0.3, vol: 0.25, type: "triangle" });
    },
    lose(t) {
      arpeggio(t, [65, 64, 63], 0.2, { dur: 0.24, vol: 0.25, type: "triangle" });
      tone(fxBus, t + 0.6, { f: hz(62), to: hz(57), dur: 0.7, vol: 0.25, type: "triangle" });
    },
  };

  return {
    music,
    /** Joue un effet ; `after` le retarde de quelques secondes. */
    play(name, { after = 0, at = ctx.currentTime, ...opts } = {}) {
      fx[name](at + after + 0.01, opts);
    },
    setVolumes({ effects, music: m }) {
      fxBus.gain.setTargetAtTime(effects, ctx.currentTime, 0.02);
      musicBus.gain.setTargetAtTime(m, ctx.currentTime, 0.05);
    },
  };
}
