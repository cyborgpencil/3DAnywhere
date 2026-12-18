import { MAKERA_FRAME_TYPE, type MakeraDecodedFrame, decodeMakeraFrames } from './carveraProtocol';
import type { MachineTransport } from './carveraTransport';

export class FrameStreamQueue {
  private rx: Uint8Array = new Uint8Array(0);
  private readonly frames: MakeraDecodedFrame[] = [];
  private waiter: ((frame: MakeraDecodedFrame | null) => void) | null = null;
  private readonly off: () => void;

  constructor(transport: MachineTransport) {
    this.off = transport.onBytes((chunk) => {
      const joined = new Uint8Array(this.rx.length + chunk.length);
      joined.set(this.rx, 0);
      joined.set(chunk, this.rx.length);
      const { frames, remainder } = decodeMakeraFrames(joined);
      this.rx = remainder;
      for (const f of frames) {
        if (this.waiter) {
          const resolve = this.waiter;
          this.waiter = null;
          resolve(f);
        } else {
          this.frames.push(f);
        }
      }
    });
  }

  nextFrame(timeoutMs: number, signal?: AbortSignal): Promise<MakeraDecodedFrame | null> {
    if (this.frames.length > 0) return Promise.resolve(this.frames.shift() ?? null);
    if (signal?.aborted) return Promise.resolve(null);
    return new Promise((resolve) => {
      const onAbort = (): void => {
        done(null);
      };
      const timer = setTimeout(() => {
        done(null);
      }, timeoutMs);
      const done = (frame: MakeraDecodedFrame | null): void => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (this.waiter === done) this.waiter = null;
        resolve(frame);
      };
      this.waiter = done;
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  dispose(): void {
    this.off();
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w(null);
    }
  }
}

export class ByteStreamQueue {
  private readonly bytes: number[] = [];
  private waiter: ((b: number | null) => void) | null = null;
  private readonly off: () => void;

  constructor(transport: MachineTransport) {
    this.off = transport.onBytes((chunk) => {
      for (const b of chunk) {
        if (this.waiter) {
          const w = this.waiter;
          this.waiter = null;
          w(b);
        } else {
          this.bytes.push(b);
        }
      }
    });
  }

  nextByte(timeoutMs: number, signal?: AbortSignal): Promise<number | null> {
    if (this.bytes.length > 0) return Promise.resolve(this.bytes.shift() ?? null);
    if (signal?.aborted) return Promise.resolve(null);
    return new Promise((resolve) => {
      const onAbort = (): void => {
        done(null);
      };
      const timer = setTimeout(() => {
        done(null);
      }, timeoutMs);
      const done = (b: number | null): void => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (this.waiter === done) this.waiter = null;
        resolve(b);
      };
      this.waiter = done;
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  dispose(): void {
    this.off();
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w(null);
    }
  }
}

export function uint32BePayload(seq: number, slice: Uint8Array): Uint8Array {
  const buf = new Uint8Array(4 + slice.length);
  new DataView(buf.buffer).setUint32(0, seq, false);
  buf.set(slice, 4);
  return buf;
}

export async function waitForSmoothieStart(
  queue: ByteStreamQueue,
  timeoutMs: number,
  signal?: AbortSignal,
  cByte = 0x43,
  nakByte = 0x15,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    const b = await queue.nextByte(Math.max(50, deadline - Date.now()), signal);
    if (b === null) return false;
    if (b === cByte || b === nakByte) return true;
  }
  return false;
}

export { MAKERA_FRAME_TYPE };
