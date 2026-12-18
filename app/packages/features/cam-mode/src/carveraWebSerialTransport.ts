import { CARVERA_DEFAULT_BAUD, CARVERA_FTDI_VID } from './carveraProtocol';
import type { MachineTransport } from './carveraTransport';

/** Minimal Web Serial port surface used by the Carvera link (structurally typed for tests). */
export type CarveraSerialPort = {
  readonly open: (options: {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: 'none';
    flowControl?: 'none';
  }) => Promise<void>;
  readonly close: () => Promise<void>;
  readonly setSignals: (signals: {
    dataTerminalReady?: boolean;
    requestToSend?: boolean;
  }) => Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  readonly getInfo?: (() => { usbVendorId?: number; usbProductId?: number }) | undefined;
};

export type CarveraSerialApi = {
  readonly requestPort: (options?: {
    filters?: ReadonlyArray<{ usbVendorId?: number }>;
  }) => Promise<CarveraSerialPort>;
  readonly getPorts: () => Promise<readonly CarveraSerialPort[]>;
};

export type CarveraSerialTransport = MachineTransport & {
  /** Opens a new connection at `baud` with DTR and RTS low (used after the `baud <rate>` boost command). */
  readonly reopenAtBaud: (baud: number) => Promise<void>;
  /** Registers a callback fired when the port stops delivering data (cable unplugged). */
  readonly onClosed: (cb: () => void) => () => void;
  /** Asks the user to pick the USB serial port (browser permission prompt). */
  readonly choosePort: () => Promise<string>;
};

export type WebSerialCarveraOptions = {
  readonly api?: CarveraSerialApi | null | undefined;
  readonly baudRate?: number | undefined;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
};

const FTDI_FILTER = { filters: [{ usbVendorId: CARVERA_FTDI_VID }] } as const;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function browserSerial(): CarveraSerialApi | null {
  if (typeof navigator === 'undefined') return null;
  const serial = (navigator as { serial?: unknown }).serial;
  return serial && typeof (serial as { requestPort?: unknown }).requestPort === 'function'
    ? (serial as CarveraSerialApi)
    : null;
}

function describePort(port: CarveraSerialPort): string {
  const info = port.getInfo?.();
  if (!info?.usbVendorId) return 'USB serial port';
  const hex = (n: number): string => n.toString(16).padStart(4, '0').toUpperCase();
  return `USB ${hex(info.usbVendorId)}:${hex(info.usbProductId ?? 0)}`;
}

/** Real Carvera Air USB transport: FTDI 115200 8N1, DTR low then high handshake, then a newline probe. */
class WebSerialCarveraTransport implements CarveraSerialTransport {
  readonly kind = 'web-serial' as const;
  private readonly listeners = new Set<(bytes: Uint8Array) => void>();
  private readonly closedListeners = new Set<() => void>();
  private readonly baudRate: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private port: CarveraSerialPort | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private discard = false;
  private intentionalClose = false;

  constructor(private readonly opts: WebSerialCarveraOptions) {
    this.baudRate = opts.baudRate ?? CARVERA_DEFAULT_BAUD;
    this.sleep = opts.sleep ?? defaultSleep;
  }

  private api(): CarveraSerialApi {
    const found = this.opts.api === undefined ? browserSerial() : this.opts.api;
    if (!found) throw new Error('Web Serial is not available in this browser.');
    return found;
  }

  private async pickRemembered(): Promise<CarveraSerialPort | null> {
    const known = (await this.api().getPorts()).filter(
      (p) => p.getInfo?.().usbVendorId === CARVERA_FTDI_VID,
    );
    return known.length === 1 ? (known[0] ?? null) : null;
  }

  private startReadLoop(p: CarveraSerialPort): void {
    if (!p.readable) return;
    const r = p.readable.getReader();
    this.reader = r;
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await r.read();
          if (done) break;
          if (!this.discard) for (const cb of [...this.listeners]) cb(value);
        }
      } catch {
        // port removed or errored: reported below
      }
      if (this.reader === r) this.reader = null;
      if (!this.intentionalClose) for (const cb of [...this.closedListeners]) cb();
    })();
  }

  private async stopReadLoop(): Promise<void> {
    const r = this.reader;
    this.reader = null;
    if (r) await r.cancel().catch(() => undefined);
  }

  async choosePort(): Promise<string> {
    this.port = await this.api().requestPort(FTDI_FILTER);
    return describePort(this.port);
  }

  async open(): Promise<void> {
    this.intentionalClose = false;
    this.port ??= (await this.pickRemembered()) ?? (await this.api().requestPort(FTDI_FILTER));
    const port = this.port;
    await port.open({
      baudRate: this.baudRate,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
      flowControl: 'none',
    });
    this.discard = true;
    this.startReadLoop(port);
    await port.setSignals({ dataTerminalReady: false });
    await this.sleep(500);
    this.discard = false;
    await port.setSignals({ dataTerminalReady: true });
    await this.sleep(500);
    await this.write(new TextEncoder().encode('\n;\n'));
  }

  async close(): Promise<void> {
    this.intentionalClose = true;
    await this.stopReadLoop();
    const p = this.port;
    this.port = null;
    if (p) await p.close().catch(() => undefined);
  }

  async write(bytes: Uint8Array): Promise<void> {
    const writable = this.port?.writable;
    if (!writable) throw new Error('Carvera USB port is not open.');
    const writer = writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
  }

  onBytes(cb: (bytes: Uint8Array) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  onClosed(cb: () => void): () => void {
    this.closedListeners.add(cb);
    return () => {
      this.closedListeners.delete(cb);
    };
  }

  async reopenAtBaud(baud: number): Promise<void> {
    const p = this.port;
    if (!p) throw new Error('Carvera USB port is not open.');
    this.intentionalClose = true;
    await this.stopReadLoop();
    await p.close();
    this.intentionalClose = false;
    await p.open({ baudRate: baud, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
    await p.setSignals({ dataTerminalReady: false, requestToSend: false });
    this.startReadLoop(p);
  }
}

export function createWebSerialCarveraTransport(
  opts: WebSerialCarveraOptions = {},
): CarveraSerialTransport {
  return new WebSerialCarveraTransport(opts);
}
