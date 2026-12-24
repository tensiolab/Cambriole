// Un Durable Object = une salle de jeu.
// Il ne fait que relier les WebSockets à la logique pure (src/game).

import { DurableObject } from "cloudflare:workers";
import { Command, COMMANDS, Game } from "./game/engine";

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
}

type Client = { kind: "tv" } | { kind: "player"; pid: string | null };

const TICK_MS = 100;
const MAX_MESSAGE = 512;

export class Room extends DurableObject<Env> {
  private game = new Game();
  private clients = new Map<WebSocket, Client>();
  private code = "";
  private loop: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0;

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket attendu", { status: 426 });
    }
    const url = new URL(request.url);
    this.code = url.pathname.split("/").pop()!.toUpperCase();
    const role = url.searchParams.get("role") === "tv" ? "tv" : "player";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const info: Client = role === "tv" ? { kind: "tv" } : { kind: "player", pid: null };
    this.clients.set(server, info);

    server.addEventListener("message", (ev) => this.onMessage(server, ev.data));
    const close = () => this.onClose(server);
    server.addEventListener("close", close);
    server.addEventListener("error", close);

    if (info.kind === "tv") this.sendCurrent(server, info);
    return new Response(null, { status: 101, webSocket: client });
  }

  private onMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== "string" || data.length > MAX_MESSAGE) return;
    let msg: any;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    const info = this.clients.get(ws);
    if (!info || info.kind !== "player") return;

    if (msg.t === "join") {
      const pid = String(msg.pid || "");
      if (!/^[a-zA-Z0-9_-]{6,40}$/.test(pid)) return;
      // Si ce joueur avait déjà une connexion (téléphone qui s'est rendormi), on la remplace.
      for (const [other, o] of this.clients) {
        if (other !== ws && o.kind === "player" && o.pid === pid) {
          this.clients.delete(other);
          try { other.close(4000, "remplacé"); } catch {}
        }
      }
      const p = this.game.join(pid, String(msg.name || ""));
      if (!p) {
        this.send(ws, { t: "error", message: "La salle est pleine." });
        return;
      }
      info.pid = pid;
      this.send(ws, { t: "welcome", pid });
      if (this.game.phase === "playing") this.sendCurrent(ws, info);
      this.broadcastLobby();
      return;
    }

    if (!info.pid) return;

    if (msg.t === "start") {
      if (this.game.start(info.pid, !!msg.practice)) {
        const start = this.game.startInfo();
        for (const [c, ci] of this.clients) {
          this.send(c, { ...start, you: ci.kind === "player" ? ci.pid : null });
        }
        this.startLoop();
      }
      return;
    }

    if (msg.t === "map") {
      if (this.game.setMap(info.pid, typeof msg.id === "string" ? msg.id : null)) this.broadcastLobby();
      return;
    }

    if (msg.t === "corrupt") {
      if (this.game.setCorrupt(info.pid, !!msg.on)) this.broadcastLobby();
      return;
    }

    if (COMMANDS.includes(msg.t)) {
      this.game.command(info.pid, msg as Command);
      // Le prochain tick (≤ 100 ms) enverra le résultat.
    }
  }

  private onClose(ws: WebSocket) {
    const info = this.clients.get(ws);
    this.clients.delete(ws);
    if (info?.kind === "player" && info.pid) {
      this.game.disconnect(info.pid);
      if (this.game.phase === "lobby") this.afterRound();
      this.broadcastLobby();
    }
    if (this.clients.size === 0) this.stopLoop();
  }

  private startLoop() {
    this.stopLoop();
    this.lastTick = Date.now();
    this.loop = setInterval(() => this.tick(), TICK_MS);
  }

  private stopLoop() {
    if (this.loop) clearInterval(this.loop);
    this.loop = null;
  }

  private tick() {
    const now = Date.now();
    const dt = Math.min(0.25, (now - this.lastTick) / 1000);
    this.lastTick = now;
    this.game.tick(dt);

    if (this.game.phase !== "playing") {
      this.afterRound();
      return;
    }
    const pub = this.game.publicState();
    for (const [ws, info] of this.clients) {
      if (info.kind === "tv") this.send(ws, pub);
      else if (info.pid) this.send(ws, this.game.viewFor(info.pid));
    }
  }

  /** Fin de manche : résultat + retour au lobby. */
  private afterRound() {
    if (!this.loop) return;
    this.stopLoop();
    const res = this.game.lastResult;
    if (this.game.practice) this.broadcast({ t: "end", practice: true });
    else if (res) {
      const end = { t: "end", result: res, map: this.lastMap };
      // La reconstitution se regarde ensemble, à la télé
      for (const [ws, info] of this.clients) this.send(ws, info.kind === "tv" ? { ...end, film: this.game.film } : end);
    }
    this.broadcastLobby();
  }

  private get lastMap() {
    return this.game.mapInfo();
  }

  private sendCurrent(ws: WebSocket, info: Client) {
    if (this.game.phase === "playing") {
      this.send(ws, { ...this.game.startInfo(), you: info.kind === "player" ? info.pid : null });
    } else {
      this.send(ws, this.game.lobbyView(this.code));
    }
  }

  private broadcastLobby() {
    if (this.game.phase !== "lobby") return;
    this.broadcast(this.game.lobbyView(this.code));
  }

  private broadcast(msg: unknown) {
    const s = JSON.stringify(msg);
    for (const ws of this.clients.keys()) {
      try { ws.send(s); } catch {}
    }
  }

  private send(ws: WebSocket, msg: unknown) {
    try { ws.send(JSON.stringify(msg)); } catch {}
  }
}
