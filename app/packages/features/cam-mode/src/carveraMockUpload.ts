import {
  XMODEM_ACK,
  XMODEM_CAN,
  XMODEM_CRC_C,
  XMODEM_EOT,
  XMODEM_NAK,
  XMODEM_SOH,
  XMODEM_STX,
  crc16Ccitt,
} from './camSerialTransport';
import { md5Hex } from './carveraMd5';
import { MAKERA_FRAME_TYPE, encodeMakeraFrame, unescapeCarveraPath } from './carveraProtocol';

export type MockUploadHooks = {
  readonly failOnceAtSeq?: number | undefined;
  readonly emitBytes: (bytes: Uint8Array) => void;
  readonly onStored: (path: string, bytes: Uint8Array) => void;
};

type MakeraRxState = {
  path: string;
  md5: string;
  totalPackets: number;
  chunkBytes: number;
  chunks: Uint8Array[];
  nextSeq: number;
  retriedSeq: boolean;
};

type SmoothieRxState = {
  active: boolean;
  path: string;
  buffer: number[];
  chunks: Uint8Array[];
  retried: boolean;
  expectedSeq: number;
};

const TEXT_DECODER = new TextDecoder();
const TEXT_ENCODER = new TextEncoder();

function trimXmodemPad(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const raw = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    raw.set(c, off);
    off += c.length;
  }
  let end = raw.length;
  while (end > 0 && raw[end - 1] === 0x1a) end -= 1;
  return raw.slice(0, end);
}

function concatChunks(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function u32be(seq: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, seq, false);
  return b;
}

/** Handles machine-side Makera `0xB0`-`0xB6` and Smoothie `XMODEM-CRC` upload state. */
export class MockCarveraUploadResponder {
  private makera: MakeraRxState | null = null;
  private smoothie: SmoothieRxState | null = null;

  constructor(private readonly hooks: MockUploadHooks) {}

  isSmoothieActive(): boolean {
    return this.smoothie?.active === true;
  }

  startSmoothieUpload(rawPath: string): void {
    const clean = unescapeCarveraPath(rawPath.trim());
    this.smoothie = {
      active: true,
      path: clean,
      buffer: [],
      chunks: [],
      retried: false,
      expectedSeq: 1,
    };
    this.hooks.emitBytes(new Uint8Array([XMODEM_CRC_C]));
  }

  feedSmoothieByte(b: number): void {
    const s = this.smoothie;
    if (!s || !s.active) return;
    if (s.buffer.length === 0 && b === XMODEM_EOT) {
      this.hooks.onStored(s.path, trimXmodemPad(s.chunks));
      this.smoothie = null;
      this.hooks.emitBytes(new Uint8Array([XMODEM_ACK]));
      return;
    }
    if (s.buffer.length === 0 && b === XMODEM_CAN) {
      this.smoothie = null;
      this.hooks.emitBytes(new Uint8Array([XMODEM_CAN]));
      return;
    }
    s.buffer.push(b);
    const hdr = s.buffer[0];
    const dataLen = hdr === XMODEM_SOH ? 128 : hdr === XMODEM_STX ? 8192 : 0;
    if (dataLen === 0) {
      s.buffer = [];
      return;
    }
    const packetLen = 3 + dataLen + 2;
    if (s.buffer.length < packetLen) return;
    const pkt = Uint8Array.from(s.buffer.splice(0, packetLen));
    const seq = pkt[1] ?? 0;
    const crc = crc16Ccitt(pkt.subarray(3, 3 + dataLen));
    const wireCrc = ((pkt[3 + dataLen] ?? 0) << 8) | (pkt[3 + dataLen + 1] ?? 0);
    if (crc !== wireCrc || seq !== (s.expectedSeq & 0xff)) {
      this.hooks.emitBytes(new Uint8Array([XMODEM_NAK]));
      return;
    }
    if (this.hooks.failOnceAtSeq === s.expectedSeq && !s.retried) {
      s.retried = true;
      this.hooks.emitBytes(new Uint8Array([XMODEM_NAK]));
      return;
    }
    s.chunks.push(pkt.slice(3, 3 + dataLen));
    s.expectedSeq += 1;
    this.hooks.emitBytes(new Uint8Array([XMODEM_ACK]));
  }

  handleMakeraFrame(frameType: number, payload: Uint8Array): boolean {
    if (frameType === MAKERA_FRAME_TYPE.FILE_START) {
      const text = TEXT_DECODER.decode(payload).trim();
      const rawPath = text.replace(/^upload\s+/i, '');
      this.makera = {
        path: unescapeCarveraPath(rawPath),
        md5: '',
        totalPackets: 0,
        chunkBytes: 128,
        chunks: [],
        nextSeq: 1,
        retriedSeq: false,
      };
      return true;
    }
    if (!this.makera) return false;
    if (frameType === MAKERA_FRAME_TYPE.FILE_MD5) {
      this.makera.md5 = TEXT_DECODER.decode(payload).trim();
      this.hooks.emitBytes(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_VIEW, new Uint8Array(0)));
      return true;
    }
    if (frameType === MAKERA_FRAME_TYPE.FILE_VIEW && payload.length >= 6) {
      const dv = new DataView(payload.buffer, payload.byteOffset);
      this.makera.totalPackets = dv.getUint32(0, false);
      this.makera.chunkBytes = dv.getUint16(4, false);
      this.makera.nextSeq = 1;
      this.hooks.emitBytes(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_DATA, u32be(1)));
      return true;
    }
    if (frameType === MAKERA_FRAME_TYPE.FILE_DATA && payload.length >= 4) {
      this.onMakeraData(payload);
      return true;
    }
    if (frameType === MAKERA_FRAME_TYPE.FILE_CANCEL) {
      this.makera = null;
      this.hooks.emitBytes(
        encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_CANCEL, TEXT_ENCODER.encode('ok')),
      );
      return true;
    }
    return false;
  }

  private onMakeraData(payload: Uint8Array): void {
    const st = this.makera;
    if (!st) return;
    const seq = new DataView(payload.buffer, payload.byteOffset).getUint32(0, false);
    if (this.hooks.failOnceAtSeq === seq && !st.retriedSeq) {
      st.retriedSeq = true;
      this.hooks.emitBytes(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_RETRY, u32be(seq)));
      return;
    }
    st.chunks[seq - 1] = payload.slice(4);
    if (seq < st.totalPackets) {
      st.nextSeq = seq + 1;
      this.hooks.emitBytes(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_DATA, u32be(st.nextSeq)));
      return;
    }
    const joined = concatChunks(st.chunks);
    const matches = st.md5 === '' || md5Hex(joined) === st.md5;
    if (matches) {
      this.hooks.onStored(st.path, joined);
      this.makera = null;
      this.hooks.emitBytes(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_END, new Uint8Array(0)));
    } else {
      this.makera = null;
      this.hooks.emitBytes(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_CANCEL, new Uint8Array(0)));
    }
  }
}
