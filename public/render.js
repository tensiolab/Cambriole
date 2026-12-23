// Dessin de la carte sur un <canvas>, partagé par la télé et la manette.

export const COLORS = ["#4fc3f7", "#ffb74d", "#81c784", "#ba68c8", "#f06292", "#fff176", "#4db6ac", "#a1887f"];

/** Talents des gardes. */
export const POWERS = {
  camera: { icon: "📹", name: "Vidéo", tip: "Touche une caméra : elle montre sa zone 3 s." },
  dog: { icon: "🐕", name: "Chien", tip: "Ton chien flaire les traces autour de toi." },
  locksmith: { icon: "🗝️", name: "Grille", tip: "Touche un passage : sa grille bloque le voleur 9 s." },
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext("2d");
  const shown = new Map(); // positions lissées par entité
  let last = performance.now();
  let layout = { s: 1, ox: 0, oy: 0 };

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
  }

  function smooth(id, x, y, dt) {
    let p = shown.get(id);
    if (!p || Math.hypot(p.x - x, p.y - y) > 3) {
      p = { x, y };
      shown.set(id, p);
    }
    const k = Math.min(1, dt * 12);
    p.x += (x - p.x) * k;
    p.y += (y - p.y) * k;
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

  /** Distance jusqu'au premier mur dans une direction. */
  function ray(map, x, y, dx, dy, max) {
    for (let d = 0; d < max; d += 0.1) {
      const row = map.rows[Math.floor(y + dy * d)];
      if (!row || (row[Math.floor(x + dx * d)] ?? "#") === "#") return d;
    }
    return max;
  }

  /** Faisceau arrêté par les murs, comme la vraie détection. */
  function cone(map, x, y, fx, fy, range, half, fill) {
    const a = Math.atan2(fy, fx);
    const n = Math.ceil(half * 24);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = -n; i <= n; i++) {
      const dx = Math.cos(a + (half * i) / n), dy = Math.sin(a + (half * i) / n);
      const d = ray(map, x, y, dx, dy, range);
      ctx.lineTo(x + dx * d, y + dy * d);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function emoji(char, x, y, size, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    // Texte dessiné à l'échelle de l'écran : les navigateurs gèrent mal les polices de moins d'un pixel.
    ctx.translate(x, y);
    ctx.scale(size / 32, size / 32);
    ctx.font = "32px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    ctx.fillText(char, 0, 0);
    ctx.restore();
  }

  function label(text, x, y, size, fill) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 32, size / 32);
    ctx.font = "800 32px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#0b0c14";
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function ring(x, y, now) {
    ctx.strokeStyle = "#ffd54f";
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.arc(x, y, 0.75 + 0.12 * Math.sin(now / 180), 0, Math.PI * 2);
    ctx.stroke();
  }

  /**
   * opts: { map, state, config, youId, trail, trailProgress, coins,
   *         focus: {x, y, size} (vue rapprochée), path (trait du joueur), aim: "coin" | "camera" | "locksmith" }
   */
  function draw(opts) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    const { map, state, config, youId } = opts;
    const W = canvas.width;
    const H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0b0c14";
    ctx.fillRect(0, 0, W, H);
    if (!map) return;

    const whole = Math.min(W / map.w, H / map.h);
    const f = opts.focus;
    const s = f ? Math.max(whole, Math.min(W, H) / f.size) : whole;
    // La vue rapprochée suit le joueur sans dépasser les bords du plan.
    const place = (screen, size, at) =>
      size * s <= screen ? (screen - size * s) / 2 : Math.min(0, Math.max(screen - size * s, screen / 2 - at * s));
    const ox = place(W, map.w, f?.x ?? 0);
    const oy = place(H, map.h, f?.y ?? 0);
    layout = { s, ox, oy };
    ctx.setTransform(s, 0, 0, s, ox, oy);

    // Sol et murs
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const c = map.rows[y][x];
        if (c === "#") ctx.fillStyle = "#1c1f2e";
        else ctx.fillStyle = (x + y) % 2 ? "#33384d" : "#2f3448";
        ctx.fillRect(x, y, 1.01, 1.01);
      }
    }
    // Sortie
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        if (map.rows[y][x] !== "E") continue;
        const open = state?.openExits?.some((e) => e.x === x && e.y === y);
        ctx.fillStyle = open ? (Math.floor(now / 350) % 2 ? "#66bb6a" : "#2e7d32") : "#455a64";
        ctx.fillRect(x + 0.05, y + 0.05, 0.9, 0.9);
        if (state?.alarm && !open) emoji("🔒", x + 0.5, y + 0.5, 0.55);
      }
    }
    // Passages à grille, placards, caméras
    for (const d of map.doors ?? []) {
      const locked = state?.locks.some((l) => l.x === d.x && l.y === d.y);
      const side = map.rows[d.y][d.x - 1] === "#"; // passage vertical : barreaux en travers
      ctx.strokeStyle = locked ? "#ff8a65" : opts.aim === "locksmith" ? "#ffd54f" : "#6b7391";
      ctx.lineWidth = locked ? 0.13 : 0.07;
      ctx.beginPath();
      if (locked) {
        for (let i = 0; i < 4; i++) {
          const k = 0.14 + i * 0.24;
          ctx.moveTo(d.x + (side ? k : 0.2), d.y + (side ? 0.2 : k));
          ctx.lineTo(d.x + (side ? k : 0.8), d.y + (side ? 0.8 : k));
        }
      } else if (side) {
        ctx.moveTo(d.x, d.y + 0.5); ctx.lineTo(d.x + 0.14, d.y + 0.5);
        ctx.moveTo(d.x + 0.86, d.y + 0.5); ctx.lineTo(d.x + 1, d.y + 0.5);
      } else {
        ctx.moveTo(d.x + 0.5, d.y); ctx.lineTo(d.x + 0.5, d.y + 0.14);
        ctx.moveTo(d.x + 0.5, d.y + 0.86); ctx.lineTo(d.x + 0.5, d.y + 1);
      }
      ctx.stroke();
      if (opts.aim === "locksmith") ring(d.x + 0.5, d.y + 0.5, now);
    }
    for (const c of map.closets ?? []) {
      ctx.fillStyle = "#7b5a43";
      ctx.fillRect(c.x + 0.1, c.y + 0.06, 0.8, 0.88);
      ctx.strokeStyle = "#3e2a1e";
      ctx.lineWidth = 0.05;
      ctx.strokeRect(c.x + 0.1, c.y + 0.06, 0.8, 0.88);
      ctx.beginPath();
      ctx.moveTo(c.x + 0.5, c.y + 0.06);
      ctx.lineTo(c.x + 0.5, c.y + 0.94);
      ctx.stroke();
    }
    for (const c of map.cameras ?? []) {
      const on = state?.cams.some((k) => k.x === c.x && k.y === c.y);
      if (on && config) {
        ctx.fillStyle = "rgba(79,195,247,0.22)";
        ctx.beginPath();
        for (let i = 0; i <= 72; i++) {
          const dx = Math.cos((i * Math.PI) / 36), dy = Math.sin((i * Math.PI) / 36);
          const d = ray(map, c.x + 0.5, c.y + 0.5, dx, dy, config.cameraRange);
          ctx.lineTo(c.x + 0.5 + dx * d, c.y + 0.5 + dy * d);
        }
        ctx.fill();
      }
      emoji("📹", c.x + 0.5, c.y + 0.5, on ? 0.75 : 0.55, on ? 1 : 0.65);
      if (opts.aim === "camera") ring(c.x + 0.5, c.y + 0.5, now);
    }

    if (state) {
      // Œuvres
      for (const a of state.arts) {
        if (a.stolen) {
          ctx.strokeStyle = "#8d6e63";
          ctx.setLineDash([0.12, 0.1]);
          ctx.lineWidth = 0.06;
          ctx.strokeRect(a.x + 0.2, a.y + 0.2, 0.6, 0.6);
          ctx.setLineDash([]);
        } else {
          ctx.fillStyle = "#ffd54f";
          ctx.fillRect(a.x + 0.15, a.y + 0.15, 0.7, 0.7);
          ctx.fillStyle = "#6d4c41";
          ctx.fillRect(a.x + 0.3, a.y + 0.3, 0.4, 0.4);
        }
      }

      // Cônes de vision des gardes
      for (const g of state.guards) {
        const p = smooth(g.id, g.x, g.y, dt);
        if (config) {
          cone(map, p.x, p.y, g.fx, g.fy, config.passiveRange, config.passiveHalfAngle, "rgba(255,241,118,0.10)");
          if (g.flash) cone(map, p.x, p.y, g.fx, g.fy, config.flashRange, config.flashHalfAngle, "rgba(255,241,118,0.35)");
        }
      }

      // Traces flairées par un chien, des plus récentes aux plus effacées
      for (const f of state.footprints) {
        ctx.fillStyle = `rgba(255,183,77,${Math.max(0.2, 1 - f.age / 14)})`;
        ctx.beginPath();
        ctx.ellipse(f.x - 0.1, f.y, 0.07, 0.13, 0, 0, Math.PI * 2);
        ctx.ellipse(f.x + 0.12, f.y + 0.1, 0.07, 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const c of state.searched) label("Vide !", c.x + 0.5, c.y - 0.15, 0.5, "#ffcc80");

      // Le trait dessiné : seulement sur le téléphone de celui qui l'a tracé
      if (opts.path?.length) {
        ctx.strokeStyle = opts.thiefIsYou ? "rgba(255,138,128,0.9)" : "rgba(255,255,255,0.75)";
        ctx.lineWidth = 0.12;
        ctx.lineJoin = ctx.lineCap = "round";
        ctx.setLineDash([0.02, 0.28]);
        ctx.beginPath();
        opts.path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineCap = "butt";
      }

      // Bruits : des ondes floues
      for (const n of state.noises) {
        const life = config?.noiseLife ?? 1.6;
        const t = n.age / life;
        ctx.strokeStyle = `rgba(239,83,80,${0.8 * (1 - t)})`;
        ctx.lineWidth = 0.08;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 0.3 + t * 1.6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Gardes
      for (const g of state.guards) {
        const p = shown.get(g.id) ?? g;
        ctx.fillStyle = COLORS[g.color % COLORS.length];
        ctx.beginPath();
        ctx.arc(p.x, p.y, 0.36, 0, Math.PI * 2);
        ctx.fill();
        if (g.id === youId) {
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 0.08;
          ctx.stroke();
        }
        if (opts.showNames) {
          ctx.fillStyle = "#fff";
          ctx.font = "0.45px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(`${POWERS[g.power]?.icon ?? ""} ${g.name}`, p.x, p.y - 0.55);
        }
        if (g.stunned) emoji("💫", p.x, p.y, 0.6);
        if (g.searching) {
          ctx.strokeStyle = "#ffcc80";
          ctx.lineWidth = 0.12;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 0.52, -Math.PI / 2, -Math.PI / 2 + g.searching.progress * Math.PI * 2);
          ctx.stroke();
        }
      }

      // Voleur (seulement s'il est envoyé : repéré, ou vue du voleur)
      if (state.thief) {
        const p = smooth("thief", state.thief.x, state.thief.y, dt);
        ctx.globalAlpha = state.you?.hidden ? 0.45 : 1;
        ctx.fillStyle = "#e53935";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#111";
        ctx.fillRect(p.x - 0.26, p.y - 0.1, 0.52, 0.14); // masque
        if (opts.thiefIsYou) {
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 0.08;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 0.36, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else {
        shown.delete("thief");
      }
      for (const c of state.smokes) {
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4 + now / 1500, r = 0.35 * Math.sqrt(i);
          ctx.fillStyle = `rgba(207,216,220,${Math.min(0.55, c.left * 0.3)})`;
          ctx.beginPath();
          ctx.arc(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (opts.aim === "coin" && state.thief && config) {
        ctx.strokeStyle = "#ffd54f";
        ctx.lineWidth = 0.08;
        ctx.setLineDash([0.3, 0.2]);
        ctx.beginPath();
        ctx.arc(state.thief.x, state.thief.y, config.coinRange, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Replay : le vrai chemin du voleur
    if (opts.trail && opts.trail.length > 1) {
      const n = Math.max(2, Math.floor(opts.trail.length * (opts.trailProgress ?? 1)));
      ctx.strokeStyle = "rgba(229,57,53,0.9)";
      ctx.lineWidth = 0.12;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(opts.trail[0][0], opts.trail[0][1]);
      for (let i = 1; i < n; i++) ctx.lineTo(opts.trail[i][0], opts.trail[i][1]);
      ctx.stroke();
      for (const c of opts.coins ?? []) if (c.at < n) emoji("🪙", c.x, c.y, 0.9);
      const [hx, hy] = opts.trail[n - 1];
      ctx.fillStyle = "#e53935";
      ctx.beginPath();
      ctx.arc(hx, hy, 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  window.addEventListener("resize", resize);
  resize();
  /** Taille d'une case en pixels de page si tout le plan est affiché. */
  const wholeTile = (map) => Math.min(canvas.clientWidth / map.w, canvas.clientHeight / map.h);
  return { draw, toTile, resize, wholeTile };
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
  escaped: "Le voleur s'est échappé !",
  caught: "Le voleur a été capturé !",
  dawn: "L'aube s'est levée, le voleur est pris au piège !",
  abandoned: "Partie abandonnée.",
};
