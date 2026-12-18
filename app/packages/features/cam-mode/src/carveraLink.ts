import {
  EMPTY_CARVERA_DIAGNOSE,
  mergeCarveraDiagnose,
  parseCarveraDiagnose,
  type CarveraDiagnoseReport,
} from './carveraDiagnose';
import {
  CARVERA_CONTINUOUS_JOG_KEEPALIVE_MS,
  CARVERA_RT,
  buildContinuousJogCommand,
  buildJogKeepaliveBytes,
  type CarveraAxis,
} from './carveraMotion';
import { MAKERA_FRAME_TYPE, encodeMakeraFrame, escapeCarveraPath } from './carveraProtocol';
import { createCarveraRxDecoder } from './carveraLinkIngest';
import {
  type CarveraPlayPresenceChecklist,
  type CarveraSdFileEntry,
  parseCarveraSdList,
  type CarveraTransferResult,
  uploadCarveraFile,
} from './carveraTransfer';
import {
  type CarveraHandshakeStepId,
  type CarveraLinkOptions,
  type CarveraLinkSnapshot,
  type CarveraStepState,
  IDLE_CARVERA_STEPS,
  INITIAL_CARVERA_SNAPSHOT,
  assertLinkMotionAllowed,
  assertLinkPlaySdAllowed,
  createLinkTransferTransport,
  linkDelay,
  linkErrorMessage,
} from './carveraLinkTypes';
import type { CarveraWireMode } from './carveraTransport';
import { CARVERA_WIFI_IDLE_TIMEOUT_MS, CARVERA_WIFI_KEEPALIVE_MS } from './carveraWifiDiscovery';

export type {
  CarveraHandshakeStepId,
  CarveraLinkOptions,
  CarveraLinkSnapshot,
  CarveraLinkState,
  CarveraLinkTransport,
  CarveraStepState,
} from './carveraLinkTypes';

const ENCODER = new TextEncoder();
const CONSOLE_CAP = 40;

const READ_ONLY_COMMAND = /^(diagnose|m119|model|version|m485|echo echo|ls(\s+.*)?|md5sum\s+.+)$/i;

/**
 * Clean-room Carvera Air link: handshake, wire-mode autodetect, receive loop, status polling,
 * read-only diagnose/SD list, gated motion/transfer/Play, and always-allowed Hold/STOP/Unlock.
 */
export class CarveraLink {
  readonly autoStartOnReconnect = false;
  private snap: CarveraLinkSnapshot = INITIAL_CARVERA_SNAPSHOT;
  private readonly listeners = new Set<() => void>();
  private collector: string[] | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private jogTimer: ReturnType<typeof setInterval> | null = null;
  private transferByteListener: ((bytes: Uint8Array) => void) | null = null;
  private uploadAbort: AbortController | null = null;
  private offBytes: (() => void) | null = null;
  private offClosed: (() => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly decoder = createCarveraRxDecoder({
    getWireMode: () => this.snap.wireMode,
    onStatus: (status) => {
      this.set({ status, lastReplyAt: this.now() });
    },
    onLine: (line) => {
      this.set({ lastReplyAt: this.now() });
      this.log(line);
      this.collector?.push(line);
    },
  });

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

  async connect(): Promise<void> {
    if (this.snap.state === 'connecting' || this.snap.state === 'connected') return;
    const { transport } = this.opts;
    this.set({
      state: 'connecting',
      steps: IDLE_CARVERA_STEPS,
      transportKind: transport.kind,
      wifiTarget: this.opts.targetLabel ?? null,
      keepaliveLimitMs: transport.kind === 'ws-bridge' ? CARVERA_WIFI_IDLE_TIMEOUT_MS : null,
      error: null,
      status: null,
      diagnose: null,
    });
    this.offBytes?.();
    this.offBytes = transport.onBytes((bytes) => {
      this.ingest(bytes);
    });
    this.offClosed?.();
    this.offClosed =
      transport.onClosed?.(() => {
        this.markLost(
          transport.kind === 'ws-bridge'
            ? 'Wi-Fi TCP 2222 connection closed (idle > 10 s or machine disconnected). Press Reconnect.'
            : 'USB connection lost. Plug the cable back in and press Reconnect.',
        );
      }) ?? null;
    try {
      this.step('port', 'active');
      await transport.open();
      this.set({ steps: { ...this.snap.steps, port: 'done', dtr: 'done', protocol: 'active' } });
      const wire = await this.detectWireMode();
      this.decoder.reset();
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
      this.set({ state: 'error', error: linkErrorMessage(err) });
      await transport.close().catch(() => undefined);
    }
  }

  async disconnect(): Promise<void> {
    this.uploadAbort?.abort();
    this.uploadAbort = null;
    this.transferByteListener = null;
    this.clearJogTimer();
    this.stopPolling();
    this.offBytes?.();
    this.offBytes = null;
    this.offClosed?.();
    this.offClosed = null;
    await this.opts.transport.close().catch(() => undefined);
    this.decoder.reset();
    this.set(INITIAL_CARVERA_SNAPSHOT);
  }

  private markLost(message: string): void {
    if (this.snap.state !== 'connected') return;
    this.uploadAbort?.abort();
    this.uploadAbort = null;
    this.transferByteListener = null;
    this.clearJogTimer();
    this.stopPolling();
    this.set({ state: 'lost', continuousJogActive: false, pollingPaused: false, error: message });
  }

  private async detectWireMode(): Promise<CarveraWireMode> {
    const fixed = this.opts.wireMode;
    if (fixed === 'makera' || fixed === 'smoothie') return fixed;
    const attempts = this.opts.probeAttempts ?? 3;
    this.decoder.reset();
    for (let i = 0; i < attempts; i += 1) {
      await this.opts.transport.write(ENCODER.encode('echo echo\n'));
      await linkDelay(this.opts.probeWaitMs ?? 100);
      if (this.decoder.getProbeText().toLowerCase().includes('echo')) return 'smoothie';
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

  private startPolling(): void {
    this.stopPolling();
    if (this.snap.pollingPaused) return;
    const rawPeriod = Math.max(20, Math.round(1000 / (this.opts.pollHz ?? 5)));
    const period =
      this.opts.transport.kind === 'ws-bridge'
        ? Math.min(rawPeriod, CARVERA_WIFI_KEEPALIVE_MS)
        : rawPeriod;
    this.pollTimer = setInterval(() => {
      this.pollOnce();
    }, period);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private pollOnce(): void {
    if (this.snap.state !== 'connected' || this.snap.pollingPaused) return;
    const last = this.snap.lastReplyAt;
    const staleLimit =
      this.opts.staleAfterMs ??
      (this.opts.transport.kind === 'ws-bridge' ? CARVERA_WIFI_IDLE_TIMEOUT_MS : 3000);
    if (last !== null && this.now() - last > staleLimit) {
      this.markLost(
        this.opts.transport.kind === 'ws-bridge'
          ? 'Wi-Fi session timed out (> 10 s idle limit). Press Reconnect.'
          : 'The machine stopped answering. Check the cable and press Reconnect.',
      );
      return;
    }
    this.sendRealtime(0x3f).catch((err: unknown) => {
      this.markLost(linkErrorMessage(err));
    });
  }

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

  private clearJogTimer(): void {
    if (this.jogTimer !== null) clearInterval(this.jogTimer);
    this.jogTimer = null;
  }

  holdFeed(): Promise<void> {
    this.clearJogTimer();
    if (this.snap.continuousJogActive) this.set({ continuousJogActive: false });
    return this.sendRealtime(CARVERA_RT.HOLD);
  }

  resumeCycle(): Promise<void> {
    return this.sendRealtime(CARVERA_RT.RESUME);
  }

  cancelAction(): Promise<void> {
    this.clearJogTimer();
    if (this.snap.continuousJogActive) this.set({ continuousJogActive: false });
    return this.sendRealtime(CARVERA_RT.CANCEL);
  }

  emergencyStop(): Promise<void> {
    this.uploadAbort?.abort();
    this.clearJogTimer();
    if (this.snap.continuousJogActive) this.set({ continuousJogActive: false });
    if (this.snap.activeJobPath !== null) this.set({ activeJobPath: null });
    return this.sendRealtime(CARVERA_RT.ESTOP);
  }

  unlock(): Promise<void> {
    return this.writeLine('$X');
  }

  private assertDirectMotionAllowed(opts?: {
    readonly directSendAllowed?: boolean | undefined;
    readonly allowWhileHold?: boolean | undefined;
  }): void {
    assertLinkMotionAllowed(this.snap, this.uploadAbort !== null, opts);
  }

  sendDirectCommand(
    command: string,
    opts?: {
      readonly directSendAllowed?: boolean | undefined;
      readonly allowWhileHold?: boolean | undefined;
      readonly windowMs?: number | undefined;
    },
  ): Promise<string[]> {
    try {
      this.assertDirectMotionAllowed(opts);
    } catch (err) {
      return Promise.reject(err instanceof Error ? err : new Error(linkErrorMessage(err)));
    }
    return this.requestLines(command, opts?.windowMs);
  }

  async startContinuousJog(
    axis: CarveraAxis,
    direction: 1 | -1,
    feedMmMin = 600,
    opts?: {
      readonly directSendAllowed?: boolean | undefined;
      readonly keepaliveMs?: number | undefined;
    },
  ): Promise<void> {
    this.assertDirectMotionAllowed(opts);
    this.clearJogTimer();
    await this.writeLine(buildContinuousJogCommand(axis, direction, feedMmMin));
    this.set({ continuousJogActive: true });
    const period = Math.min(
      350,
      Math.max(50, opts?.keepaliveMs ?? CARVERA_CONTINUOUS_JOG_KEEPALIVE_MS),
    );
    this.jogTimer = setInterval(() => {
      if (this.snap.state !== 'connected') {
        this.clearJogTimer();
        return;
      }
      this.opts.transport
        .write(buildJogKeepaliveBytes(this.snap.wireMode ?? 'makera'))
        .catch((err: unknown) => {
          this.markLost(linkErrorMessage(err));
        });
    }, period);
  }

  async stopContinuousJog(): Promise<void> {
    const wasActive = this.snap.continuousJogActive || this.jogTimer !== null;
    this.clearJogTimer();
    if (this.snap.continuousJogActive) this.set({ continuousJogActive: false });
    if (wasActive && this.snap.state === 'connected') await this.sendRealtime(CARVERA_RT.CANCEL);
  }

  /** Lists SD card jobs (`ls -e -s <dir>`); read-only and allowed while connected. */
  async listSdFiles(dir = '/sd/gcodes/'): Promise<readonly CarveraSdFileEntry[]> {
    if (this.snap.state !== 'connected') throw new Error('Connect to the Carvera Air first.');
    const cleanDir = escapeCarveraPath(dir);
    const lines = await this.requestLines(`ls -e -s ${cleanDir}`);
    const sdFiles = parseCarveraSdList(lines, dir);
    this.set({ sdFiles });
    return sdFiles;
  }

  /** Deletes an SD file via `rm <escapedPath>` and refreshes the directory listing. */
  async deleteSdFile(
    remotePath: string,
    opts?: { readonly directSendAllowed?: boolean | undefined },
  ): Promise<void> {
    this.assertDirectMotionAllowed(opts);
    await this.requestLines(`rm ${escapeCarveraPath(remotePath)}`);
    await this.listSdFiles();
  }

  /** Starts an SD job (`play <escapedPath>`) only when Idle, direct send ON, and 3 presence checks pass. */
  async playSdFile(
    remotePath: string,
    checklist: CarveraPlayPresenceChecklist,
    opts?: { readonly directSendAllowed?: boolean | undefined },
  ): Promise<void> {
    assertLinkPlaySdAllowed(
      this.snap,
      this.uploadAbort !== null,
      checklist,
      opts?.directSendAllowed,
    );
    await this.requestLines(`play ${escapeCarveraPath(remotePath)}`);
    this.set({ activeJobPath: remotePath });
  }

  cancelUpload(): void {
    this.uploadAbort?.abort();
  }

  /** Uploads a file using `0xB0`-`0xB6` (Makera) or `XMODEM-CRC` (Smoothie) while pausing `?` polling. */
  async uploadFile(args: {
    readonly remotePath: string;
    readonly content: string | Uint8Array;
    readonly useQuickLz?: boolean | undefined;
    readonly chunkBytes?: number | undefined;
    readonly timeoutMs?: number | undefined;
    readonly directSendAllowed?: boolean | undefined;
  }): Promise<CarveraTransferResult> {
    this.assertDirectMotionAllowed({ directSendAllowed: args.directSendAllowed });
    const controller = new AbortController();
    this.uploadAbort = controller;
    this.clearJogTimer();
    this.stopPolling();
    this.set({ pollingPaused: true, transfer: null });
    const wrapper = createLinkTransferTransport(this.opts.transport, (cb) => {
      this.transferByteListener = cb;
    });
    try {
      const result = await uploadCarveraFile({
        ...args,
        transport: wrapper,
        wireMode: this.snap.wireMode ?? 'makera',
        signal: controller.signal,
        onProgress: (p) => {
          this.set({ transfer: p });
        },
      });
      if (result.ok) this.log(result.message);
      return result;
    } finally {
      this.transferByteListener = null;
      this.uploadAbort = null;
      this.decoder.reset();
      this.set({ pollingPaused: false, lastReplyAt: this.now() });
      if (this.snap.state === 'connected') this.startPolling();
    }
  }

  private requestLines(command: string, windowMs?: number): Promise<string[]> {
    const run = async (): Promise<string[]> => {
      this.collector = [];
      try {
        await this.writeLine(command);
        await linkDelay(windowMs ?? this.opts.replyWindowMs ?? 300);
        return this.collector;
      } finally {
        this.collector = null;
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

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
    const merged = mergeCarveraDiagnose(
      this.snap.diagnose ?? EMPTY_CARVERA_DIAGNOSE,
      parseCarveraDiagnose(lines),
    );
    this.set({ diagnose: merged });
    return merged;
  }

  private ingest(bytes: Uint8Array): void {
    if (this.transferByteListener) {
      this.transferByteListener(bytes);
      return;
    }
    this.decoder.ingest(bytes);
  }
}
