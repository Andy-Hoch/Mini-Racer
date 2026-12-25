import { parseClientMessage, parseTvMessage, type ServerMessage } from "@mini-racer/protocol";
import type { WebSocket } from "@fastify/websocket";
import { VERSION } from "./config";
import { AppError } from "./errors";
import type { Connection, Lobbies } from "./lobbies";

/** Messages per second a browser may send: 60 ticks in pairs plus some clicks. */
const MAX_RATE = 150;
/** With more than this waiting on the line, snapshots are skipped. */
const JAM_BYTES = 32 * 1024;
const HEARTBEAT_MS = 5000;

/** A TV sends a ping every two seconds and a code now and then. */
const MAX_TV_RATE = 10;

/** What happens on one line. */
interface Line {
  open?: () => void;
  text: (text: string) => void;
  bytes?: (data: Buffer) => void;
  close: () => void;
}

/** Connects one browser with the lobbies. */
export function serveSocket(ws: WebSocket, userId: number, version: string | undefined, lobbies: Lobbies, maxRate = MAX_RATE): void {
  serve(ws, version, maxRate, (conn) => ({
    open: () => lobbies.connect(userId, conn),
    text: (text) => lobbies.handle(userId, conn, understood(parseClientMessage(text))),
    bytes: (data) => lobbies.input(userId, data),
    close: () => lobbies.disconnect(userId, conn),
  }));
}

/** Connects a TV: nobody in particular, it only watches. */
export function serveTv(ws: WebSocket, version: string | undefined, lobbies: Lobbies): void {
  serve(ws, version, MAX_TV_RATE, (conn) => ({
    text: (text) => lobbies.handleTv(conn, understood(parseTvMessage(text))),
    close: () => lobbies.unwatch(conn),
  }));
}

function understood<T>(m: T | null): T {
  if (!m) throw new AppError("invalid", "Das versteht der Server nicht.");
  return m;
}

function serve(ws: WebSocket, version: string | undefined, maxRate: number, line: (conn: Connection) => Line): void {
  const conn: Connection = {
    send: (m: ServerMessage) => void (ws.readyState === ws.OPEN && ws.send(JSON.stringify(m))),
    sendBytes: (b) => void (ws.readyState === ws.OPEN && ws.bufferedAmount < JAM_BYTES && ws.send(b)),
    close: () => ws.close(),
  };
  ws.on("error", () => ws.terminate());
  if (version !== VERSION) {
    conn.send({ t: "bye", error: "version", message: "Es gibt eine neue Version. Lade die Seite neu." });
    ws.close();
    return;
  }

  const { open, text, bytes, close } = line(conn);
  let budget = maxRate;
  let alive = true;
  let beats = 0;
  const heartbeat = setInterval(() => {
    // A browser that vanished without a goodbye.
    if (!alive && ++beats >= 2) return ws.terminate();
    if (alive) beats = 0;
    alive = false;
    ws.ping();
  }, HEARTBEAT_MS);
  const refill = setInterval(() => (budget = maxRate), 1000);
  ws.on("pong", () => (alive = true));
  ws.on("close", () => {
    clearInterval(heartbeat);
    clearInterval(refill);
    close();
  });

  ws.on("message", (data: Buffer, isBinary: boolean) => {
    alive = true;
    if (--budget < 0) return ws.terminate();
    if (isBinary) return bytes?.(data);
    try {
      text(data.toString());
    } catch (e) {
      if (!(e instanceof AppError)) console.error(e);
      conn.send({ t: "error", message: e instanceof AppError ? e.message : "Auf dem Server ist etwas schiefgegangen." });
    }
  });
  open?.();
}
