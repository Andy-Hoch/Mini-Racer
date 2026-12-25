import { encodeInputs, tokenProtocol, WS_PROTOCOL, type ClientMessage, type ServerMessage, type TvMessage } from "@mini-racer/protocol";
import type { Command } from "@mini-racer/sim";
import { getToken } from "./token";

const PING_MS = 2000;
/** Without a word from the server for this long the line counts as dead. */
const SILENCE_MS = 6000;

/** The line to the lobby server. Comes back by itself after interruptions. */
export class Socket {
  onMessage: (m: ServerMessage) => void = () => undefined;
  onFrame: (bytes: Uint8Array) => void = () => undefined;
  onStatus: (connected: boolean) => void = () => undefined;
  /** Round trip in ms, smoothed. */
  rtt = 100;

  private ws: WebSocket | null = null;
  private closed = false;
  private tries = 0;
  private heard = 0;
  private timer = 0;

  /** `path`: drivers come in through "/ws", a TV without an account through "/tv". */
  constructor(private path: "/ws" | "/tv" = "/ws") {
    this.open();
    this.timer = window.setInterval(() => {
      if (this.ws?.readyState !== WebSocket.OPEN) return;
      if (performance.now() - this.heard > SILENCE_MS) this.lost(this.ws);
      else this.send({ t: "ping", at: performance.now() });
    }, PING_MS);
  }

  private open(): void {
    const token = this.path === "/ws" ? getToken() : null;
    const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api${this.path}?v=${__VERSION__}`;
    const ws = new WebSocket(url, token ? [WS_PROTOCOL, tokenProtocol(token)] : [WS_PROTOCOL]);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      this.heard = performance.now();
      this.tries = 0;
      this.onStatus(true);
      this.send({ t: "ping", at: performance.now() });
    };
    ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
      if (this.ws !== ws) return;
      this.heard = performance.now();
      if (typeof e.data !== "string") return this.onFrame(new Uint8Array(e.data));
      const m = JSON.parse(e.data) as ServerMessage;
      if (m.t === "pong") {
        const now = performance.now() - m.at;
        this.rtt += (now - this.rtt) * (now < this.rtt ? 0.5 : 0.2);
      } else this.onMessage(m);
    };
    ws.onclose = () => this.lost(ws);
  }

  private lost(ws: WebSocket): void {
    if (this.ws !== ws || this.closed) return;
    this.ws = null;
    ws.close();
    this.onStatus(false);
    setTimeout(() => !this.closed && this.open(), Math.min(4000, 300 * 2 ** this.tries++));
  }

  send(m: ClientMessage | TvMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  sendInputs(firstTick: number, commands: Command[]): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(encodeInputs(firstTick, commands));
  }

  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    this.ws?.close();
    this.ws = null;
  }
}
