// Le son d'une page : déblocage par le navigateur, préférences et minuterie de la musique.

import { createSynth } from "/synth.js";

const LOOKAHEAD = 0.25; // secondes de musique programmées d'avance

export function createSound({ reverb = true } = {}) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = Ctx ? new Ctx() : null;
  const synth = ctx && createSynth(ctx, { reverb });
  const prefs = { effects: read("effects"), music: read("music") };
  const listeners = [];

  const running = () => ctx?.state === "running";
  const notify = () => listeners.forEach((fn) => fn());

  function applyVolumes() {
    synth?.setVolumes({ effects: prefs.effects ? 1 : 0, music: prefs.music ? 0.8 : 0 });
  }

  // Les navigateurs gardent le son coupé jusqu'au premier geste, et le recoupent
  // parfois après une mise en veille : on retente donc à chaque geste.
  function unlock() {
    if (ctx && !running()) ctx.resume().catch(() => {});
  }
  for (const ev of ["pointerup", "touchend", "click", "keydown"]) {
    window.addEventListener(ev, unlock, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") unlock();
  });

  if (ctx) {
    applyVolumes();
    ctx.addEventListener("statechange", notify);
    setInterval(() => {
      if (running()) synth.music.fill(ctx.currentTime + LOOKAHEAD);
    }, 60);
  }

  return {
    /** Vrai si le navigateur attend encore un geste. */
    get blocked() { return !!ctx && !running(); },
    prefs,
    play(name, opts) {
      // Contexte en pause : un son programmé maintenant sortirait en retard, on l'ignore.
      if (running()) synth.play(name, opts);
    },
    music(name, opts) { synth?.music.set(name, opts); },
    mood(m) { synth?.music.setMood(m); },
    toggle(kind) {
      prefs[kind] = !prefs[kind];
      try { localStorage.setItem(`cambriole.${kind}`, prefs[kind] ? "on" : "off"); } catch {}
      applyVolumes();
      notify();
    },
    onChange(fn) {
      listeners.push(fn);
      fn();
    },
  };
}

function read(kind) {
  try { return localStorage.getItem(`cambriole.${kind}`) !== "off"; } catch { return true; }
}
