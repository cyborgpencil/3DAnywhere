import {
  XTOOL_D1_BAUD_RATE,
  XTOOL_D1_USB_PRODUCT_ID,
  XTOOL_D1_USB_VENDOR_ID,
} from './camLaserConnect';

export const XTOOL_READ_ONLY_QUERIES = ['?', '$I'] as const;
export const XTOOL_UNSUPPORTED_BROWSER_NOTE =
  'Web Serial is unavailable in this browser. Use Desktop Chrome or Edge over HTTPS for USB detection. Android Chrome has no Web Serial support — use Offline TF Card tmp.gcode on mobile.';
export const XTOOL_PORT_BUSY_HINT =
  'Close xTool Creative Space (XCS), LightBurn, or another browser tab holding the serial port, then retry.';

/** Minimal Web Serial port contract for read-only xTool D1 Pro detection (structurally typed for tests). */
export type XtoolSerialPortLike = {
  readonly open: (options: {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: 'none';
    flowControl?: 'none';
  }) => Promise<void>;
  readonly close: () => Promise<void>;
  readonly setSignals?: ((signals: { dataTerminalReady?: boolean }) => Promise<void>) | undefined;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  readonly getInfo?: (() => { usbVendorId?: number; usbProductId?: number }) | undefined;
};

export type XtoolSerialApiLike = {
  readonly requestPort: (options?: {
    filters?: ReadonlyArray<{ usbVendorId?: number; usbProductId?: number }>;
  }) => Promise<XtoolSerialPortLike>;
};

export type XtoolUsbDetectStatus =
  | 'unchecked'
  | 'detecting'
  | 'detected'
  | 'port-busy'
  | 'timeout'
  | 'cancelled'
  | 'unsupported'
  | 'error';

export type XtoolParsedGreeting = {
  readonly matched: boolean;
  readonly model: string | null;
  readonly firmwareVersion: string | null;
  readonly machineState: string | null;
  readonly rawGreeting: string | null;
};

export type XtoolUsbDetectResult = {
  readonly status: XtoolUsbDetectStatus;
  readonly firmwareVersion: string | null;
  readonly machineState: string | null;
  readonly rawGreeting: string | null;
  readonly portLabel: string | null;
  readonly message: string;
  readonly hint: string | null;
  readonly queriesSent: readonly string[];
};

export type DetectXtoolUsbOptions = {
  readonly serialApi?: XtoolSerialApiLike | null | undefined;
  readonly greetingTimeoutMs?: number | undefined;
  readonly queryTimeoutMs?: number | undefined;
};

/** Hard allowlist guard ensuring USB detection never sends motion, homing, framing, or laser-fire commands. */
export function assertReadOnlyLaserQuery(cmd: string): void {
  const trimmed = cmd.trim();
  if (!(XTOOL_READ_ONLY_QUERIES as readonly string[]).includes(trimmed)) {
    throw new Error(`Blocked non-read-only laser query: ${trimmed}`);
  }
}

export function getBrowserSerialApi(): XtoolSerialApiLike | null {
  if (typeof navigator === 'undefined') return null;
  const serial = (navigator as { serial?: unknown }).serial;
  return serial && typeof (serial as { requestPort?: unknown }).requestPort === 'function'
    ? (serial as XtoolSerialApiLike)
    : null;
}

function formatPortLabel(port: XtoolSerialPortLike): string {
  const info = port.getInfo?.();
  if (!info?.usbVendorId) return 'USB serial port';
  const hex = (n: number): string => n.toString(16).padStart(4, '0').toUpperCase();
  return `CH340/USB ${hex(info.usbVendorId)}:${hex(info.usbProductId ?? 0)}`;
}

function isErrorNamed(err: unknown, name: string): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === name
  );
}

/** Parses xTool D1 Pro startup greeting, GRBL `[VER:...]`, `<Idle|...>`, and `ok:*` / `err:*` lines. */
export function parseXtoolDetectTranscript(rawText: string): XtoolParsedGreeting {
  const text = rawText.replace(/\r/g, '\n');
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let rawGreeting: string | null = null;
  let model: string | null = null;
  let firmwareVersion: string | null = null;
  let machineState: string | null = null;

  for (const line of lines) {
    const xtoolMatch = /\[(xTool\s*D1\s*Pro?)\s*:\s*ver\s+([^\]]+)\]/i.exec(line);
    if (xtoolMatch) {
      rawGreeting = line;
      model = 'xTool D1 Pro';
      firmwareVersion = (xtoolMatch[2] ?? '').trim() || null;
      machineState = machineState ?? 'IDLE';
      continue;
    }
    const verMatch = /^\[VER:([^\]]+)\]$/i.exec(line);
    if (verMatch) {
      rawGreeting = rawGreeting ?? line;
      firmwareVersion = firmwareVersion ?? ((verMatch[1] ?? '').trim() || null);
      continue;
    }
    const grblState = /^<([A-Za-z]+)[^>|]*(?:\||>)/.exec(line);
    if (grblState) {
      rawGreeting = rawGreeting ?? line;
      machineState = (grblState[1] ?? '').toUpperCase();
      continue;
    }
    if (line.startsWith('err:')) {
      rawGreeting = rawGreeting ?? line;
      machineState = line;
      continue;
    }
    if (line.startsWith('ok:')) {
      rawGreeting = rawGreeting ?? line;
      machineState = line.slice(3).trim() || 'IDLE';
    }
  }

  return {
    matched: rawGreeting !== null,
    model,
    firmwareVersion,
    machineState,
    rawGreeting,
  };
}

export function classifyXtoolDetectError(err: unknown): {
  readonly status: 'port-busy' | 'cancelled' | 'error';
  readonly message: string;
  readonly hint: string;
} {
  if (isErrorNamed(err, 'NotFoundError')) {
    return {
      status: 'cancelled',
      message: 'No USB serial port selected.',
      hint: 'Click Detect D1 (USB) and choose the CH340 serial port.',
    };
  }
  const msg = err instanceof Error ? err.message : String(err);
  const busy =
    isErrorNamed(err, 'NetworkError') ||
    isErrorNamed(err, 'InvalidStateError') ||
    /busy|in use|already open|access denied|failed to open/i.test(msg);
  if (busy) {
    return {
      status: 'port-busy',
      message: `Could not open CH340 at ${String(XTOOL_D1_BAUD_RATE)} baud (port busy).`,
      hint: XTOOL_PORT_BUSY_HINT,
    };
  }
  return {
    status: 'error',
    message: msg || `USB detection failed at ${String(XTOOL_D1_BAUD_RATE)} baud.`,
    hint: `Check the USB cable, power on the D1 Pro, and confirm ${String(XTOOL_D1_BAUD_RATE)} baud.`,
  };
}

async function requestPortWithFallback(api: XtoolSerialApiLike): Promise<XtoolSerialPortLike> {
  try {
    return await api.requestPort({
      filters: [{ usbVendorId: XTOOL_D1_USB_VENDOR_ID, usbProductId: XTOOL_D1_USB_PRODUCT_ID }],
    });
  } catch (err) {
    if (!isErrorNamed(err, 'NotFoundError')) throw err;
    return api.requestPort({});
  }
}

type ReaderState = {
  readonly reader: ReadableStreamDefaultReader<Uint8Array>;
  pending: Promise<ReadableStreamReadResult<Uint8Array>> | null;
};

async function readChunkWithTimeout(
  state: ReaderState,
  timeoutMs: number,
): Promise<ReadableStreamReadResult<Uint8Array> | null> {
  if (!state.pending) {
    state.pending = state.reader.read();
  }
  const readPromise = state.pending;
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      readPromise,
      new Promise<null>((resolve) => {
        timerId = setTimeout(
          () => {
            resolve(null);
          },
          Math.max(10, timeoutMs),
        );
      }),
    ]);
    if (result !== null) {
      state.pending = null;
    }
    return result;
  } finally {
    clearTimeout(timerId);
  }
}

async function readTranscriptWindow(
  state: ReaderState,
  decoder: TextDecoder,
  existing: string,
  timeoutMs: number,
): Promise<string> {
  let transcript = existing;
  const deadline = Date.now() + Math.max(10, timeoutMs);
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    const res = await readChunkWithTimeout(state, remaining);
    if (!res || res.done) break;
    if (res.value.length > 0) {
      transcript += decoder.decode(res.value, { stream: true });
      const parsed = parseXtoolDetectTranscript(transcript);
      if (parsed.matched && parsed.firmwareVersion) break;
    }
  }
  return transcript;
}

async function writeReadOnlyQuery(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  query: string,
  queriesSent: string[],
): Promise<void> {
  assertReadOnlyLaserQuery(query);
  const wire = query.trim() === '?' ? '?' : `${query.trim()}\n`;
  await writer.write(new TextEncoder().encode(wire));
  queriesSent.push(query.trim());
}

async function probeOpenPort(args: {
  readonly port: XtoolSerialPortLike;
  readonly greetingTimeoutMs: number;
  readonly queryTimeoutMs: number;
}): Promise<{ readonly transcript: string; readonly queriesSent: string[] }> {
  const queriesSent: string[] = [];
  const decoder = new TextDecoder();
  let transcript = '';
  let state: ReaderState | null = null;
  let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;

  try {
    if (args.port.readable) {
      state = { reader: args.port.readable.getReader(), pending: null };
      transcript = await readTranscriptWindow(state, decoder, transcript, args.greetingTimeoutMs);
    }
    let parsed = parseXtoolDetectTranscript(transcript);
    if ((!parsed.matched || !parsed.firmwareVersion) && args.port.writable && state) {
      writer = args.port.writable.getWriter();
      if (!parsed.matched) {
        await writeReadOnlyQuery(writer, '?', queriesSent);
        transcript = await readTranscriptWindow(state, decoder, transcript, args.queryTimeoutMs);
        parsed = parseXtoolDetectTranscript(transcript);
      }
      if (!parsed.firmwareVersion) {
        await writeReadOnlyQuery(writer, '$I', queriesSent);
        transcript = await readTranscriptWindow(state, decoder, transcript, args.queryTimeoutMs);
      }
    }
    return { transcript: transcript + decoder.decode(), queriesSent };
  } finally {
    if (writer) {
      try {
        writer.releaseLock();
      } catch {
        /* ignore release errors during teardown */
      }
    }
    if (state) {
      try {
        await state.reader.cancel();
      } catch {
        /* ignore cancel errors during teardown */
      }
      try {
        state.reader.releaseLock();
      } catch {
        /* ignore release errors during teardown */
      }
    }
  }
}

function formatDetectOutcome(
  transcript: string,
  queriesSent: readonly string[],
  portLabel: string,
): XtoolUsbDetectResult {
  const parsed = parseXtoolDetectTranscript(transcript);
  if (!parsed.matched) {
    return {
      status: 'timeout',
      firmwareVersion: null,
      machineState: null,
      rawGreeting: null,
      portLabel,
      message: `No D1 Pro reply received at ${String(XTOOL_D1_BAUD_RATE)} baud.`,
      hint: `Confirm the laser is powered on, check the USB cable, verify ${String(XTOOL_D1_BAUD_RATE)} baud, and close XCS or LightBurn.`,
      queriesSent,
    };
  }
  const label = parsed.model ?? 'Serial Laser';
  const verText = parsed.firmwareVersion ? ` v${parsed.firmwareVersion}` : '';
  return {
    status: 'detected',
    firmwareVersion: parsed.firmwareVersion,
    machineState: parsed.machineState ?? 'IDLE',
    rawGreeting: parsed.rawGreeting,
    portLabel,
    message: `Detected ${label}${verText} (${parsed.machineState ?? 'IDLE'}).`,
    hint: 'Port closed cleanly (read-only · 0 motion/fire writes).',
    queriesSent,
  };
}

/**
 * Strictly read-only xTool D1 Pro detection over Desktop Web Serial (CH340, 230400 baud, DTR ON).
 * Reads the startup greeting or sends only `?` / `$I`, then cleanly closes the port.
 * Independent of `camDirectSend`; never sends motion, homing, framing, or laser-fire commands.
 */
export async function detectXtoolD1OverUsb(
  opts?: DetectXtoolUsbOptions,
): Promise<XtoolUsbDetectResult> {
  const api = opts && 'serialApi' in opts ? (opts.serialApi ?? null) : getBrowserSerialApi();
  if (!api) {
    return {
      status: 'unsupported',
      firmwareVersion: null,
      machineState: null,
      rawGreeting: null,
      portLabel: null,
      message: 'Web Serial unavailable in this browser.',
      hint: XTOOL_UNSUPPORTED_BROWSER_NOTE,
      queriesSent: [],
    };
  }

  let port: XtoolSerialPortLike | null = null;
  let portLabel: string | null = null;
  try {
    port = await requestPortWithFallback(api);
    portLabel = formatPortLabel(port);
    await port.open({
      baudRate: XTOOL_D1_BAUD_RATE,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
      flowControl: 'none',
    });
    await port.setSignals?.({ dataTerminalReady: true });
    const { transcript, queriesSent } = await probeOpenPort({
      port,
      greetingTimeoutMs: opts?.greetingTimeoutMs ?? 900,
      queryTimeoutMs: opts?.queryTimeoutMs ?? 700,
    });
    return formatDetectOutcome(transcript, queriesSent, portLabel);
  } catch (err) {
    const info = classifyXtoolDetectError(err);
    return {
      status: info.status,
      firmwareVersion: null,
      machineState: null,
      rawGreeting: null,
      portLabel,
      message: info.message,
      hint: info.hint,
      queriesSent: [],
    };
  } finally {
    if (port) {
      try {
        await port.close();
      } catch {
        /* ignore close errors if port was never opened or already dropped */
      }
    }
  }
}
