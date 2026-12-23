// Point d'entrée Cloudflare.
//   GET /api/new      → nouveau code de salle
//   GET /ws/:code     → WebSocket vers la salle (Durable Object nommé par le code)
//   le reste          → fichiers statiques du dossier public/ (télé et manette)

export { Room } from "./room";

interface Env {
  ROOMS: DurableObjectNamespace;
  ASSETS: Fetcher;
}

// Sans I ni O, pour ne pas les confondre avec 1 et 0.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => LETTERS[b % LETTERS.length]).join("");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/new") {
      return Response.json({ code: newCode() });
    }

    const m = url.pathname.match(/^\/ws\/([A-Za-z]{4})$/);
    if (m) {
      const code = m[1].toUpperCase();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};
