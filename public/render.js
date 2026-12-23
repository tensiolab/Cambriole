// Dessin de la carte sur un <canvas>, partagé par la télé et la manette.

export const COLORS = ["#4fc3f7", "#ffb74d", "#81c784", "#ba68c8", "#f06292", "#fff176", "#4db6ac", "#a1887f"];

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

  function cone(x, y, fx, fy, range, half, fill) {
    const a = Math.atan2(fy, fx);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, range, a - half, a + half);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  /**
   * opts: { map, state, config, youId, trail, trailProgress }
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

    const s = Math.min(W / map.w, H / map.h);
    const ox = (W - s * map.w) / 2;
    const oy = (H - s * map.h) / 2;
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
      const x = map.rows[y].indexOf("E");
      if (x >= 0) {
        ctx.fillStyle = state?.exitOpen ? "#2e7d32" : "#455a64";
        ctx.fillRect(x + 0.1, y + 0.1, 0.8, 0.8);
      }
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
          cone(p.x, p.y, g.fx, g.fy, config.passiveRange, config.passiveHalfAngle, "rgba(255,241,118,0.10)");
          if (g.flash) cone(p.x, p.y, g.fx, g.fy, config.flashRange, config.flashHalfAngle, "rgba(255,241,118,0.35)");
        }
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
          ctx.fillText(g.name, p.x, p.y - 0.55);
        }
      }

      // Voleur (seulement s'il est envoyé : repéré, ou vue du voleur)
      if (state.thief) {
        const p = smooth("thief", state.thief.x, state.thief.y, dt);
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
      } else {
        shown.delete("thief");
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
      const [hx, hy] = opts.trail[n - 1];
      ctx.fillStyle = "#e53935";
      ctx.beginPath();
      ctx.arc(hx, hy, 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  window.addEventListener("resize", resize);
  resize();
  return { draw, toTile, resize };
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
