import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import { tokenFrom, type ApiError, type Me, type RecoveredAccount, type SecuredAccount, type SignedIn, type StartRunRequest } from "@mini-racer/protocol";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { Accounts } from "./accounts";
import { awardsOf, checkBadges } from "./badges";
import { VERSION } from "./config";
import type { Db } from "./db";
import { AppError } from "./errors";
import { Garage } from "./garage";
import { giftOf } from "./keys";
import { Lobbies, type LobbiesOptions } from "./lobbies";
import { Records } from "./records";
import type { Replayer } from "./replay";
import { Runs } from "./runs";
import { serveSocket, serveTv } from "./socket";

/** Players used to be recognised by this cookie. It is only read to hand them their token, see GET /me. */
const OLD_COOKIE = "mini-racer";
const oldCookie = (req: FastifyRequest) => req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${OLD_COOKIE}=([\\w-]+)`))?.[1];

declare module "fastify" {
  interface FastifyRequest {
    userId: number;
  }
}

export interface AppOptions {
  db: Db;
  replay: Replayer;
  /** Unlock links are derived from this (see keys.ts); without it there are none. */
  secret?: string;
  clientDir?: string | null;
  /** Addresses of proxies whose X-Forwarded-* headers count. */
  proxies?: string[];
  logger?: boolean;
  lobbies?: LobbiesOptions;
  /** WebSocket messages per second and browser (tests run faster than real time). */
  maxRate?: number;
}

/** Requests that change something must come from our own pages. */
export function sameOrigin(req: FastifyRequest): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.host;
  } catch {
    return false;
  }
}

export async function buildApp(o: AppOptions): Promise<FastifyInstance> {
  const app: FastifyInstance = Fastify({ logger: o.logger ? { level: "warn" } : false, trustProxy: o.proxies?.length ? o.proxies : false, bodyLimit: 1024 * 1024 });
  const accounts = new Accounts(o.db);
  const garage = new Garage(o.db, accounts);
  const records = new Records(o.db);
  const runs = new Runs(o.db, accounts, garage, records, o.replay);

  const lobbies = new Lobbies(o.db, accounts, garage, records, o.lobbies);

  await app.register(websocket, { options: { maxPayload: 2048 } });
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new AppError("rate", "Zu viele Anfragen. Warte einen Moment."),
  });

  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
    const known = e instanceof AppError;
    const status = known ? e.status : (e.statusCode ?? 500);
    if (status >= 500 && !known) app.log.error(e);
    const body: ApiError = known
      ? { error: e.code, message: e.message }
      : status < 500
        ? { error: "invalid", message: "Diese Anfrage versteht der Server nicht." }
        : { error: "server", message: "Auf dem Server ist etwas schiefgegangen." };
    return reply.status(status).send(body);
  });

  app.addHook("onRequest", async (req) => {
    const harmless = (req.method === "GET" || req.method === "HEAD") && !req.headers.upgrade;
    if (!harmless && !sameOrigin(req)) throw new AppError("invalid", "Diese Anfrage kommt von einer fremden Seite.");
  });

  /** After anything that may have won a badge. */
  const profile = (userId: number) => {
    checkBadges(o.db, userId);
    return accounts.profile(userId);
  };
  const me = (userId: number): Me => ({ profile: profile(userId), version: VERSION });
  const signedIn = (token: string): SignedIn => ({ ...me(accounts.authenticate(token)!), token });
  const limit = (max: number, timeWindow: string) => ({ config: { rateLimit: { max, timeWindow } } });

  // ONCE and Docker ask here whether the server is alive.
  app.get("/up", async (_req, reply) => {
    o.db.prepare("SELECT 1").get();
    return reply.header("cache-control", "no-store").type("text/plain").send("OK\n");
  });

  app.decorateRequest("userId", 0);
  await app.register(
    async (api) => {
      api.addHook("onSend", async (_req, reply) => void reply.header("cache-control", "no-store"));

      type Body = { Body: Record<string, unknown> | null };
      api.post<Body>("/guest", limit(20, "1 hour"), async (req) => signedIn(accounts.createGuest(req.body?.name)));
      api.post<Body>("/login", limit(20, "5 minutes"), async (req) => {
        const token = await accounts.login(req.body?.username, req.body?.password);
        accounts.logout(tokenFrom(req.headers));
        return signedIn(token);
      });
      api.post<Body>("/recover", limit(10, "5 minutes"), async (req) => {
        const { token, recoveryCode } = await accounts.recover(req.body?.username, req.body?.code, req.body?.password);
        return { profile: accounts.profile(accounts.authenticate(token)!), recoveryCode, token } satisfies RecoveredAccount;
      });

      api.get("/me", async (req, reply): Promise<Me | SignedIn> => {
        const token = tokenFrom(req.headers);
        const old = oldCookie(req);
        const id = accounts.authenticate(token ?? old);
        if (id === null) throw new AppError("unauthorized", "Du bist nicht angemeldet.");
        if (!token) return signedIn(old!);
        // The browser has its token: only now is the cookie safe to drop.
        if (old) reply.header("set-cookie", `${OLD_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
        return me(id);
      });

      // A TV needs no account, the code is enough. The limit is there against trying out codes.
      api.get<{ Querystring: { v?: string } }>("/tv", { websocket: true, ...limit(60, "1 minute") }, (ws, req) => serveTv(ws, req.query.v, lobbies));

      await api.register(async (own) => {
        own.addHook("onRequest", async (req) => {
          const id = accounts.authenticate(tokenFrom(req.headers));
          if (id === null) throw new AppError("unauthorized", "Du bist nicht angemeldet.");
          req.userId = id;
        });

        own.post("/logout", async (req, reply) => {
          accounts.logout(tokenFrom(req.headers));
          return reply.status(204).send();
        });
        own.post<Body>("/me/name", limit(20, "1 hour"), async (req) => {
          accounts.rename(req.userId, req.body?.name);
          return accounts.profile(req.userId);
        });
        own.post<Body>("/me/secure", limit(10, "1 hour"), async (req) => {
          const recoveryCode = await accounts.secure(req.userId, req.body?.username, req.body?.password);
          return { profile: accounts.profile(req.userId), recoveryCode } satisfies SecuredAccount;
        });
        own.get("/me/awards", async (req) => awardsOf(o.db, req.userId));
        own.put<Body>("/me/preferences", async (req, reply) => {
          accounts.setPreferences(req.userId, req.body);
          return reply.status(204).send();
        });

        own.post<Body>("/cars", async (req) => {
          garage.buy(req.userId, req.body?.carId);
          return profile(req.userId);
        });
        own.post<Body>("/tracks", async (req) => {
          garage.buyTrack(req.userId, req.body?.trackId);
          return accounts.profile(req.userId);
        });
        // Unlock links. The limit is there against trying out keys.
        own.post<Body>("/unlock", limit(30, "1 minute"), async (req) => {
          const found = o.secret ? giftOf(o.secret, req.body?.key) : null;
          if (!found) throw new AppError("invalid", "Dieser Freischalt-Link stimmt nicht.");
          garage.unlock(req.userId, found);
          return profile(req.userId);
        });
        // Progress from before there was a server, sent by the browser that still has it.
        own.post<Body>("/me/old-save", limit(20, "1 hour"), async (req) => {
          garage.adopt(req.userId, req.body ?? {});
          return profile(req.userId);
        });
        own.post<Body & { Params: { car: string } }>("/cars/:car/workshop", async (req) => {
          garage.workshop(req.userId, req.params.car, req.body?.tuning, req.body?.paint);
          return profile(req.userId);
        });

        own.get("/lobbies", async () => lobbies.publicList());
        own.get<{ Querystring: { v?: string } }>("/ws", { websocket: true }, (ws, req) => serveSocket(ws, req.userId, req.query.v, lobbies, o.maxRate));

        own.post<Body>("/runs", limit(60, "1 minute"), async (req) => {
          if (req.body?.version !== VERSION) throw new AppError("version", "Es gibt eine neue Version. Lade die Seite neu.");
          return runs.start(req.userId, req.body as unknown as StartRunRequest);
        });
        own.post<Body & { Params: { id: string } }>("/runs/:id/finish", async (req) => runs.finish(req.userId, req.params.id, req.body?.log));
        own.get<{ Params: { track: string }; Querystring: { car?: string } }>("/leaderboards/:track", async (req) =>
          records.leaderboard(req.userId, req.params.track, req.query.car || null),
        );
        // Without a driver: your own ghost.
        own.get<{ Params: { track: string; car: string }; Querystring: { user?: string } }>("/ghosts/:track/:car", async (req, reply) => {
          const ghost = records.ghost(Number(req.query.user) || req.userId, req.params.track, req.params.car);
          return ghost ? reply.type("application/json").send(ghost) : reply.status(204).send();
        });
      });
      api.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: "invalid", message: "Das gibt es hier nicht." } satisfies ApiError));
    },
    { prefix: "/api" },
  );

  if (o.clientDir) {
    await app.register(fastifyStatic, {
      root: o.clientDir,
      cacheControl: false,
      setHeaders: (res, path) => {
        // Vite puts a hash into the names under /assets/.
        res.header("cache-control", path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
    // Invitation links (/l/CODE) are pages of the client.
    app.get("/l/:code", (_req, reply) => reply.sendFile("index.html"));
    // So is the TV mode.
    app.get("/tv", (_req, reply) => reply.sendFile("index.html"));
    app.get("/tv/:code", (_req, reply) => reply.sendFile("index.html"));
  }

  const daily = setInterval(() => accounts.cleanUp(), 86_400_000);
  accounts.cleanUp();
  app.addHook("onClose", async () => {
    clearInterval(daily);
    lobbies.stop();
  });
  return app;
}
