import {
  EMPTY_CARVERA_DIAGNOSE,
  parseCarveraDiagnose,
  type CarveraDiagnoseReport,
} from './carveraDiagnose';
import {
  MAKERA_FRAME_TYPE,
  decodeMakeraFrames,
  encodeMakeraFrame,
  parseCarveraStatusReport,
  type CarveraStatusReport,
} from './carveraProtocol';
import type { CarveraWireMode, MachineTransport } from './carveraTransport';

export type CarveraLinkTransport = MachineTransport & {
  readonly reopenAtBaud?: ((baud: number) => Promise<void>) | undefined;
  readonly onClosed?: ((cb: () => void) => () => void) | undefined;
};

export type CarveraLinkState = 'disconnected' | 'connecting' | 'connected' | 'lost' | 'error';
export type CarveraHandshakeStepId = 'port' | 'dtr' | 'protocol' | 'identity';
export type CarveraStepState = 'pending' | 'active' | 'done';

export type CarveraLinkSnapshot = {
  readonly state: CarveraLinkState;
  readonly steps: Readonly<Record<CarveraHandshakeStepId, CarveraStepState>>;
  readonly wireMode: CarveraWireMode | null;
  readonly status: CarveraStatusReport | null;
  readonly lastReplyAt: number | null;
  readonly model: string | null;
  readonly version: string | null;
  readonly diagnose: CarveraDiagnoseReport | null;
  readonly consoleLines: readonly string[];
  readonly error: string | null;
};

export type CarveraLinkOptions = {
  readonly transport: CarveraLinkTransport;
  /** `auto` runs the `echo echo` probe; a fixed mode skips it. */
  readonly wireMode?: 'auto' | CarveraWireMode | undefined;
  readonly pollHz?: number | undefined;
  readonly probeAttempts?: number | undefined;
  readonly probeWaitMs?: number | undefined;
  readonly replyWindowMs?: number | undefined;
  readonly staleAfterMs?: number | undefined;
  /** Opt-in baud boost (Community firmware 2.1.0c or newer); needs `reopenAtBaud` on the transport. */
  readonly boostBaud?: number | undefined;
  readonly now?: (() => number) | undefined;
};

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();
const CONSOLE_CAP = 40;
const RX_CAP_BYTES = 16384;

/** Commands that only read machine state; these run without `camDirectSend`. */
const READ_ONLY_COMMAND = /^(diagnose|m119|model|version|m485|echo echo)$/i;

const IDLE_STEPS: Readonly<Record<CarveraHandshakeStepId, CarveraStepState>> = {
  port: 'pending',
  dtr: 'pending',
  protocol: 'pending',
  identity: 'pending',
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Unknown connection error.';
}

/**
 * Clean-room Carvera Air link: handshake, wire-mode autodetect, receive loop, status polling,
 * read-only diagnose and the always-allowed Hold / STOP / Unlock. It never moves the machine and
 * never starts a job (`autoStartOnReconnect` stays false).
 */
export class CarveraLink {
  readonly autoStartOnReconnect = false;
  private snap: CarveraLinkSnapshot = {
    state: 'disconnected',
    steps: IDLE_STEPS,
    wireMode: null,
    status: null,
    lastReplyAt: null,
    model: null,
    version: null,
    diagnose: null,
    consoleLines: [],
    error: null,
  };
  private readonly listeners = new Set<() => void>();
  private rx: Uint8Array = new Uint8Array(0);
  private textBuf = '';
  private probeText = '';
  private collector: string[] | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private offBytes: (() => void) | null = null;
  private offClosed: (() => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly opts: CarveraLinkOptions) {}

  getSnapshot(): CarveraLinkSnapshot {
    return this.snap;
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private set(patch: Partial<CarveraLinkSnapshot>): void {
    this.snap = { ...this.snap, ...patch };
    for (const cb of [...this.listeners]) cb();
  }

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  private step(id: CarveraHandshakeStepId, value: CarveraStepState): void {
    this.set({ steps: { ...this.snap.steps, [id]: value } });
  }

  private log(line: string): void {
    this.set({ consoleLines: [...this.snap.consoleLines, line].slice(-CONSOLE_CAP) });
  }

  // ---------------------------------------------------------------- connection

  async connect(): Promise<void> {
    if (this.snap.state === 'connecting' || this.snap.state === 'connected') return;
    const { transport } = this.opts;
    this.set({ state: 'connecting', steps: IDLE_STEPS, error: null, status: null, diagnose: null });
    this.offBytes?.();
    this.offBytes = transport.onBytes((bytes) => {
      this.ingest(bytes);
    });
    this.offClosed?.();
    this.offClosed =
      transport.onClosed?.(() => {
        this.markLost('USB connection lost. Plug the cable back in and press Reconnect.');
      }) ?? null;
    try {
      this.step('port', 'active');
      await transport.open();
      this.set({ steps: { ...this.snap.steps, port: 'done', dtr: 'done', protocol: 'active' } });
      const wire = await this.detectWireMode();
      this.rx = new Uint8Array(0);
      this.textBuf = '';
      this.set({
        wireMode: wire,
        steps: { ...this.snap.steps, protocol: 'done', identity: 'active' },
      });
      await this.readIdentity();
      this.step('identity', 'done');
      if (this.opts.boostBaud) await this.boostBaud(this.opts.boostBaud);
      this.set({ state: 'connected', lastReplyAt: this.now() });
      this.startPolling();
    } catch (err) {
      this.set({ state: 'error', error: messageOf(err) });
      await transport.close().catch(() => undefined);
    }
  }

  async disconnect(): Promise<void> {
    this.stopPolling();
    this.offBytes?.();
    this.offBytes = null;
    this.offClosed?.();
    this.offClosed = null;
    await this.opts.transport.close().catch(() => undefined);
    this.rx = new Uint8Array(0);
    this.textBuf = '';
    this.set({
      state: 'disconnected',
      steps: IDLE_STEPS,
      wireMode: null,
      status: null,
      error: null,
    });
  }

  private markLost(message: string): void {
    if (this.snap.state !== 'connected') return;
    this.stopPolling();
    this.set({ state: 'lost', error: message });
  }

  private async detectWireMode(): Promise<CarveraWireMode> {
    const fixed = this.opts.wireMode;
    if (fixed === 'makera' || fixed === 'smoothie') return fixed;
    const attempts = this.opts.probeAttempts ?? 3;
    this.probeText = '';
    for (let i = 0; i < attempts; i += 1) {
      await this.opts.transport.write(ENCODER.encode('echo echo\n'));
      await delay(this.opts.probeWaitMs ?? 100);
      if (this.probeText.toLowerCase().includes('echo')) return 'smoothie';
    }
    return 'makera';
  }

  private async readIdentity(): Promise<void> {
    const modelLines = await this.requestLines('model');
    const model = modelLines.find((l) => /^(CA1|C1|Z1|Z1PRO)$/i.test(l.trim()));
    const versionLines = await this.requestLines('version');
    const ver = versionLines.map((l) => /(\d+\.\d+\.\d+\w*)/.exec(l)?.[1]).find((v) => v);
    this.set({ model: model?.trim() ?? null, version: ver ?? null });
  }

  private async boostBaud(baud: number): Promise<void> {
    const { transport } = this.opts;
    if (!transport.reopenAtBaud) {
      this.log('Baud boost is not available on this transport.');
      return;
    }
    await this.writeLine(`baud ${String(baud)}`);
    await transport.reopenAtBaud(baud);
    this.log(`Baud boosted to ${String(baud)} (reverts after about 15 s of silence).`);
  }

  // ---------------------------------------------------------------- polling

  private startPolling(): void {
    this.stopPolling();
    const period = Math.max(20, Math.round(1000 / (this.opts.pollHz ?? 5)));
    this.pollTimer = setInterval(() => {
      this.pollOnce();
    }, period);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private pollOnce(): void {
    if (this.snap.state !== 'connected') return;
    const last = this.snap.lastReplyAt;
    if (last !== null && this.now() - last > (this.opts.staleAfterMs ?? 3000)) {
      this.markLost('The machine stopped answering. Check the cable and press Reconnect.');
      return;
    }
    this.sendRealtime(0x3f).catch((err: unknown) => {
      this.markLost(messageOf(err));
    });
  }

  // ---------------------------------------------------------------- sending

  private frame(frameType: number, bytes: Uint8Array): Uint8Array {
    return this.snap.wireMode === 'makera' ? encodeMakeraFrame(frameType, bytes) : bytes;
  }

  private async sendRealtime(byte: number): Promise<void> {
    await this.opts.transport.write(this.frame(MAKERA_FRAME_TYPE.REALTIME, new Uint8Array([byte])));
  }

  private async writeLine(line: string): Promise<void> {
    const text = line.trim();
    const bytes = ENCODER.encode(this.snap.wireMode === 'smoothie' ? `${text}\n` : text);
    await this.opts.transport.write(this.frame(MAKERA_FRAME_TYPE.COMMAND, bytes));
  }

  /** Feed Hold `!`; always allowed while a port is open. */
  holdFeed(): Promise<void> {
    return this.sendRealtime(0x21);
  }

  /** Reset / STOP (Ctrl-X); always allowed while a port is open. */
  emergencyStop(): Promise<void> {
    return this.sendRealtime(0x18);
  }

  /** Unlock `$X` after an alarm; always allowed while a port is open. */
  unlock(): Promise<void> {
    return this.writeLine('$X');
  }

  private requestLines(command: string, windowMs?: number): Promise<string[]> {
    const run = async (): Promise<string[]> => {
      this.collector = [];
      try {
        await this.writeLine(command);
        await delay(windowMs ?? this.opts.replyWindowMs ?? 300);
        return this.collector;
      } finally {
        this.collector = null;
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Sends one read-only command and returns its reply lines; anything else throws. */
  readOnlyCommand(command: string): Promise<string[]> {
    if (!READ_ONLY_COMMAND.test(command.trim())) {
      return Promise.reject(new Error(`"${command}" is not a read-only command.`));
    }
    return this.requestLines(command);
  }

  async runDiagnose(): Promise<CarveraDiagnoseReport> {
    return this.collectDiagnose('diagnose');
  }

  async runM119(): Promise<CarveraDiagnoseReport> {
    return this.collectDiagnose('M119');
  }

  private async collectDiagnose(command: string): Promise<CarveraDiagnoseReport> {
    const lines = await this.requestLines(command);
    const next = parseCarveraDiagnose(lines);
    const merged = mergeDiagnose(this.snap.diagnose ?? EMPTY_CARVERA_DIAGNOSE, next);
    this.set({ diagnose: merged });
    return merged;
  }

  // ---------------------------------------------------------------- receiving

  private ingest(bytes: Uint8Array): void {
    if (this.snap.wireMode === 'makera') {
      const joined = new Uint8Array(this.rx.length + bytes.length);
      joined.set(this.rx, 0);
      joined.set(bytes, this.rx.length);
      const { frames, remainder } = decodeMakeraFrames(joined);
      this.rx = remainder.length > RX_CAP_BYTES ? new Uint8Array(0) : remainder;
      for (const f of frames) this.ingestFrame(f.frameType, DECODER.decode(f.payload));
      return;
    }
    this.ingestText(DECODER.decode(bytes));
  }

  private ingestFrame(frameType: number, text: string): void {
    if (frameType === MAKERA_FRAME_TYPE.STATUS || frameType === MAKERA_FRAME_TYPE.DIAGNOSE) {
      for (const line of text.split('\n')) this.handleLine(line);
    } else if (frameType === MAKERA_FRAME_TYPE.TEXT) {
      this.ingestText(text);
    }
  }

  private ingestText(text: string): void {
    if (this.snap.wireMode === null) this.probeText += text;
    this.textBuf += text;
    let idx = this.textBuf.indexOf('\n');
    while (idx >= 0) {
      this.handleLine(this.textBuf.slice(0, idx));
      this.textBuf = this.textBuf.slice(idx + 1);
      idx = this.textBuf.indexOf('\n');
    }
    if (this.textBuf.trimEnd().endsWith('>') && this.textBuf.includes('<')) {
      this.handleLine(this.textBuf);
      this.textBuf = '';
    }
    if (this.textBuf.length > RX_CAP_BYTES) this.textBuf = '';
  }

  private handleLine(raw: string): void {
    const line = raw.replace(/\r/g, '').trim();
    if (line === '') return;
    const status = line.includes('<') ? parseCarveraStatusReport(line) : null;
    if (status) {
      this.set({ status, lastReplyAt: this.now() });
      return;
    }
    this.set({ lastReplyAt: this.now() });
    this.log(line);
    this.collector?.push(line);
  }
}

function mergeDiagnose(
  prev: CarveraDiagnoseReport,
  next: CarveraDiagnoseReport,
): CarveraDiagnoseReport {
  const pick = <T>(a: T | null, b: T | null): T | null => b ?? a;
  return {
    endstops: {
      x: pick(prev.endstops.x, next.endstops.x),
      y: pick(prev.endstops.y, next.endstops.y),
      z: pick(prev.endstops.z, next.endstops.z),
      a: pick(prev.endstops.a, next.endstops.a),
    },
    coverOpen: pick(prev.coverOpen, next.coverOpen),
    probeTriggered: pick(prev.probeTriggered, next.probeTriggered),
    estopPressed: pick(prev.estopPressed, next.estopPressed),
    frontButtonDown: pick(prev.frontButtonDown, next.frontButtonDown),
    spindleTempC: pick(prev.spindleTempC, next.spindleTempC),
    psuTempC: pick(prev.psuTempC, next.psuTempC),
    raw: [...prev.raw, ...next.raw].slice(-CONSOLE_CAP),
  };
}
