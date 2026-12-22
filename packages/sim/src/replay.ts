import { fromBase64, toBase64 } from "./ghost";
import type { Input } from "./physics";

/**
 * What a driver does in one tick, packed into a byte. "Back on the track" is
 * part of it, so a race can be replayed from the commands alone.
 */
export type Command = number;

export const RESET = 16;
const MAX_COMMAND = 63;

export function encodeCommand(input: Input, reset = false): Command {
  return (
    (input.throttle ? 1 : 0) | (input.brake ? 2 : 0) | (input.steer > 0 ? 4 : input.steer < 0 ? 8 : 0) | (reset ? RESET : 0) | (input.item ? 32 : 0)
  );
}

export function decodeCommand(c: Command): Input {
  const left = (c & 4) !== 0;
  const right = (c & 8) !== 0;
  return { throttle: (c & 1) !== 0, brake: (c & 2) !== 0, steer: left === right ? 0 : left ? 1 : -1, item: (c & 32) !== 0 };
}

/** Commands of a whole run as [command, length] pairs: a driver changes keys only a few times per second. */
export class CommandLog {
  private bytes: number[] = [];
  private last = -1;
  private count = 0;
  length = 0;

  push(c: Command): void {
    this.length++;
    if (c === this.last && this.count < 0xffff) {
      this.count++;
      return;
    }
    this.flush();
    this.last = c;
    this.count = 1;
  }

  private flush(): void {
    if (this.count) this.bytes.push(this.last, this.count & 255, this.count >> 8);
    this.count = 0;
  }

  /** Base64 text of everything so far. */
  encode(): string {
    const all = this.count ? [...this.bytes, this.last, this.count & 255, this.count >> 8] : this.bytes;
    return toBase64(Uint8Array.from(all));
  }
}

/** The commands of an encoded log, or null when it is damaged or longer than `maxTicks`. */
export function decodeLog(text: string, maxTicks: number): Uint8Array | null {
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(text);
  } catch {
    return null;
  }
  if (bytes.length % 3 !== 0) return null;
  let total = 0;
  for (let i = 0; i < bytes.length; i += 3) {
    const n = bytes[i + 1] | (bytes[i + 2] << 8);
    if (bytes[i] > MAX_COMMAND || n === 0) return null;
    total += n;
    if (total > maxTicks) return null;
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (let i = 0; i < bytes.length; i += 3) {
    const n = bytes[i + 1] | (bytes[i + 2] << 8);
    out.fill(bytes[i], o, o + n);
    o += n;
  }
  return out;
}
