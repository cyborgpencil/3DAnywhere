import { MAKERA_FRAME_TYPE, decodeMakeraFrames, encodeMakeraFrame } from './carveraProtocol';
import type { CarveraWireMode, MachineTransport } from './carveraTransport';

export type MockCarveraState = 'Idle' | 'Run' | 'Hold' | 'Alarm';
type Quad = readonly [number, number, number, number];

export type MockCarvera = {
  readonly transport: MachineTransport;
  /** Text command lines the machine received (without framing). */
  readonly received: string[];
  /** Real-time bytes the machine received (`?`, `!`, `~`, `0x18`, `0x19`, `0x1a`, ...). */
  readonly realtime: number[];
  readonly keepaliveCount: () => number;
  readonly isOpen: () => boolean;
  readonly setState: (state: MockCarveraState) => void;
  readonly setPositions: (mpos: Quad, wpos: Quad) => void;
  readonly setDiagnoseLines: (lines: readonly string[]) => void;
  readonly getState: () => MockCarveraState;
  readonly getSpindleRpm: () => number;
  readonly getToolNum: () => number;
};

const DEFAULT_DIAGNOSE = [
  'X_min:0 Y_min:0 Z_min:0 A_min:0',
  'cover:closed probe:0 estop:0 front_button:0',
  'spindle_temp:38C psu_temp:31C',
];

const TEXT_DECODER = new TextDecoder();
const TEXT_ENCODER = new TextEncoder();

/** Protocol-level Carvera Air model: autodetect reply, status, diagnose, hold, stop, unlock. */
class MockMachine {
  readonly received: string[] = [];
  readonly realtime: number[] = [];
  readonly listeners = new Set<(bytes: Uint8Array) => void>();
  opened = false;
  state: MockCarveraState = 'Idle';
  mpos: Quad = [112.5, 96.75, -45, 0];
  wpos: Quad = [12.5, -3.25, 5, 0];
  spindleRpm = 0;
  toolNum = 1;
  keepalives = 0;
  diagnose: readonly string[] = DEFAULT_DIAGNOSE;
  private smoothieLine = '';
  private smoothieExpectKeepaliveOne = false;
  private makeraRest: Uint8Array = new Uint8Array(0);

  constructor(
    private readonly wireMode: CarveraWireMode,
    private readonly version: string,
  ) {}

  private emit(bytes: Uint8Array): void {
    for (const cb of [...this.listeners]) cb(bytes);
  }

  private reply(frameType: number, text: string): void {
    if (this.wireMode === 'makera') {
      const body = frameType === MAKERA_FRAME_TYPE.TEXT ? `${text}\n` : text;
      this.emit(encodeMakeraFrame(frameType, TEXT_ENCODER.encode(body)));
    } else {
      this.emit(TEXT_ENCODER.encode(`${text}\r\n`));
    }
  }

  private statusText(): string {
    const halted = this.state === 'Alarm' ? 1 : 0;
    const fmt = (q: Quad): string => q.map((n) => n.toFixed(3)).join(',');
    return `<${this.state}|MPos:${fmt(this.mpos)}|WPos:${fmt(this.wpos)}|F:0,0,100|S:${String(this.spindleRpm)},0,100|T:${String(this.toolNum)},0|C:CA1|G:G54|H:${String(halted)}>`;
  }

  private onRealtime(byte: number): void {
    this.realtime.push(byte);
    if (byte === 0x3f) this.reply(MAKERA_FRAME_TYPE.STATUS, this.statusText());
    else if (byte === 0x21) this.state = 'Hold';
    else if (byte === 0x7e) this.state = 'Idle';
    else if (byte === 0x18) {
      this.state = 'Alarm';
      this.spindleRpm = 0;
    } else if (byte === 0x19) {
      this.state = 'Idle';
    } else if (byte === 0x1a) {
      this.keepalives += 1;
    }
  }

  private applyAxisDeltas(line: string, absoluteMachine: boolean): void {
    const nextM: [number, number, number, number] = [...this.mpos];
    const nextW: [number, number, number, number] = [...this.wpos];
    const axes: readonly (readonly [0 | 1 | 2 | 3, 'X' | 'Y' | 'Z' | 'A'])[] = [
      [0, 'X'],
      [1, 'Y'],
      [2, 'Z'],
      [3, 'A'],
    ];
    for (const [idx, axis] of axes) {
      const m = new RegExp(`${axis}(-?\\d+(?:\\.\\d+)?)`, 'i').exec(line);
      if (!m) continue;
      const val = Number(m[1]);
      if (!Number.isFinite(val)) continue;
      if (absoluteMachine) {
        const delta = val - nextM[idx];
        nextM[idx] = val;
        nextW[idx] += delta;
      } else {
        nextM[idx] += val;
        nextW[idx] += val;
      }
    }
    this.mpos = nextM;
    this.wpos = nextW;
  }

  private handleMotionOrHwCommand(line: string, lower: string): void {
    if (lower.startsWith('$j -c')) {
      this.state = 'Run';
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else if (lower.startsWith('$j ')) {
      this.applyAxisDeltas(line, false);
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else if (lower.startsWith('g53 ')) {
      this.applyAxisDeltas(line, true);
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else if (lower === '$h') {
      this.mpos = [0, 0, 0, 0];
      this.state = 'Idle';
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else if (lower.startsWith('g10 l20 p0')) {
      const nextW = [...this.wpos] as [number, number, number, number];
      if (/x0/i.test(line)) nextW[0] = 0;
      if (/y0/i.test(line)) nextW[1] = 0;
      if (/z0/i.test(line)) nextW[2] = 0;
      if (/a0/i.test(line)) nextW[3] = 0;
      this.wpos = nextW;
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else if (/^m3\b/i.test(line)) {
      const s = /s(\d+)/i.exec(line);
      this.spindleRpm = s ? Math.max(0, Math.min(13000, Number(s[1]))) : 10000;
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else if (/^m5\b/i.test(line)) {
      this.spindleRpm = 0;
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else if (/^m490\.2\b/i.test(line)) {
      const t = /t(\d+)/i.exec(line);
      if (t) this.toolNum = Number(t[1]);
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else if (/^m4(6[0-9]|91)\b/i.test(line)) {
      this.reply(MAKERA_FRAME_TYPE.TEXT, '[PRB:0.000,0.000,-14.220:1]');
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    } else {
      this.reply(MAKERA_FRAME_TYPE.TEXT, 'ok');
    }
  }

  private onCommand(raw: string): void {
    const line = raw.trim();
    if (line === '') return;
    this.received.push(line);
    const lower = line.toLowerCase();
    if (lower === 'echo echo') {
      if (this.wireMode === 'smoothie') this.reply(MAKERA_FRAME_TYPE.TEXT, 'echo');
    } else if (lower === 'model') this.reply(MAKERA_FRAME_TYPE.TEXT, 'CA1');
    else if (lower === 'version') this.reply(MAKERA_FRAME_TYPE.TEXT, `version = ${this.version}`);
    else if (lower === 'diagnose' || lower === 'm119') {
      for (const d of this.diagnose) this.reply(MAKERA_FRAME_TYPE.DIAGNOSE, d);
    } else if (line === '$X') this.state = 'Idle';
    else this.handleMotionOrHwCommand(line, lower);
  }

  write(bytes: Uint8Array): void {
    if (this.wireMode === 'makera') this.writeMakera(bytes);
    else this.writeSmoothie(bytes);
  }

  private writeMakera(bytes: Uint8Array): void {
    const joined = new Uint8Array(this.makeraRest.length + bytes.length);
    joined.set(this.makeraRest, 0);
    joined.set(bytes, this.makeraRest.length);
    const { frames, remainder } = decodeMakeraFrames(joined);
    this.makeraRest = remainder.length > 256 ? new Uint8Array(0) : remainder;
    for (const f of frames) {
      if (f.frameType === MAKERA_FRAME_TYPE.REALTIME) {
        for (const b of f.payload) this.onRealtime(b);
      } else if (f.frameType === MAKERA_FRAME_TYPE.COMMAND) {
        this.onCommand(TEXT_DECODER.decode(f.payload));
      }
    }
  }

  private writeSmoothie(bytes: Uint8Array): void {
    for (const b of bytes) {
      if (this.smoothieExpectKeepaliveOne) {
        this.smoothieExpectKeepaliveOne = false;
        if (b === 0x31) {
          this.keepalives += 1;
          continue;
        }
      }
      if (b === 0x3f || b === 0x21 || b === 0x7e || b === 0x18 || b === 0x19 || b === 0x1a) {
        this.onRealtime(b);
        if (b === 0x3f) this.smoothieExpectKeepaliveOne = true;
      } else if (b === 0x0a) {
        this.onCommand(this.smoothieLine);
        this.smoothieLine = '';
      } else this.smoothieLine += String.fromCharCode(b);
    }
  }
}

/**
 * Mock Carvera Air for CI and offline demos. Models only protocol-level behaviour (autodetect reply,
 * status, diagnose, hold, stop, unlock); no motion is simulated.
 */
export function createMockCarvera(
  args: {
    readonly wireMode?: CarveraWireMode | undefined;
    readonly version?: string | undefined;
  } = {},
): MockCarvera {
  const m = new MockMachine(args.wireMode ?? 'makera', args.version ?? '2.2.0c');
  const transport: MachineTransport = {
    kind: 'web-serial',
    open: () => {
      m.opened = true;
      return Promise.resolve();
    },
    close: () => {
      m.opened = false;
      return Promise.resolve();
    },
    write: (bytes) => {
      if (!m.opened) return Promise.reject(new Error('Mock Carvera port is closed.'));
      m.write(bytes);
      return Promise.resolve();
    },
    onBytes: (cb) => {
      m.listeners.add(cb);
      return () => {
        m.listeners.delete(cb);
      };
    },
  };
  return {
    transport,
    received: m.received,
    realtime: m.realtime,
    keepaliveCount: () => m.keepalives,
    isOpen: () => m.opened,
    setState: (next) => {
      m.state = next;
    },
    setPositions: (mpos, wpos) => {
      m.mpos = mpos;
      m.wpos = wpos;
    },
    setDiagnoseLines: (lines) => {
      m.diagnose = lines;
    },
    getState: () => m.state,
    getSpindleRpm: () => m.spindleRpm,
    getToolNum: () => m.toolNum,
  };
}
