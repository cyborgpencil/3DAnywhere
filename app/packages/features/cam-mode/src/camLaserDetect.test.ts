import { describe, expect, it, vi } from 'vitest';
import {
  XTOOL_D1_BAUD_RATE,
  XTOOL_D1_USB_PRODUCT_ID,
  XTOOL_D1_USB_VENDOR_ID,
  XTOOL_PORT_BUSY_HINT,
  XTOOL_READ_ONLY_QUERIES,
  XTOOL_UNSUPPORTED_BROWSER_NOTE,
  assertReadOnlyLaserQuery,
  classifyXtoolDetectError,
  detectXtoolD1OverUsb,
  parseXtoolDetectTranscript,
  type XtoolSerialApiLike,
  type XtoolSerialPortLike,
} from './index';

function makeMockPort(opts: {
  readonly greeting?: string;
  readonly replyOnQuery?: Record<string, string>;
  readonly openError?: Error;
}): {
  readonly port: XtoolSerialPortLike;
  readonly writes: string[];
  readonly openSpy: ReturnType<typeof vi.fn>;
  readonly setSignalsSpy: ReturnType<typeof vi.fn>;
  readonly closeSpy: ReturnType<typeof vi.fn>;
} {
  const enc = new TextEncoder();
  const writes: string[] = [];
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;

  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
      if (opts.greeting) {
        controller.enqueue(enc.encode(opts.greeting));
      }
    },
  });
  const writable = new WritableStream<Uint8Array>({
    write(chunk) {
      const text = new TextDecoder().decode(chunk);
      writes.push(text);
      const reply = opts.replyOnQuery?.[text.trim()];
      if (reply && controllerRef) {
        controllerRef.enqueue(enc.encode(reply));
      }
    },
  });

  const openSpy = opts.openError
    ? vi.fn().mockRejectedValue(opts.openError)
    : vi.fn().mockResolvedValue(undefined);
  const setSignalsSpy = vi.fn().mockResolvedValue(undefined);
  const closeSpy = vi.fn().mockResolvedValue(undefined);

  const port: XtoolSerialPortLike = {
    open: openSpy,
    setSignals: setSignalsSpy,
    close: closeSpy,
    readable,
    writable,
    getInfo: () => ({
      usbVendorId: XTOOL_D1_USB_VENDOR_ID,
      usbProductId: XTOOL_D1_USB_PRODUCT_ID,
    }),
  };

  return { port, writes, openSpy, setSignalsSpy, closeSpy };
}

describe('xTool D1 Pro read-only USB detection', () => {
  it('enforces a strict read-only query allowlist', () => {
    expect(XTOOL_READ_ONLY_QUERIES).toEqual(['?', '$I']);
    expect(() => {
      assertReadOnlyLaserQuery('?');
    }).not.toThrow();
    expect(() => {
      assertReadOnlyLaserQuery('$I');
    }).not.toThrow();
    for (const forbidden of [
      'G0 X10',
      'G1 Y5 F300',
      'G28',
      '$H',
      '$J=X1 F100',
      'M3 S500',
      'M4 S100',
      'M17 S1',
      'M106 S1',
    ]) {
      expect(() => {
        assertReadOnlyLaserQuery(forbidden);
      }).toThrow(/Blocked non-read-only/);
    }
  });

  it('parses xTool D1 Pro greeting, GRBL VER, status, and err prefixes', () => {
    const d1 = parseXtoolDetectTranscript('ok [xTool D1Pro:ver 40.31.006.01 B2]\r\n');
    expect(d1).toEqual({
      matched: true,
      model: 'xTool D1 Pro',
      firmwareVersion: '40.31.006.01 B2',
      machineState: 'IDLE',
      rawGreeting: 'ok [xTool D1Pro:ver 40.31.006.01 B2]',
    });

    const grbl = parseXtoolDetectTranscript('<Idle|MPos:0,0,0>\r\n[VER:1.1h.20190825:]\r\n');
    expect(grbl.matched).toBe(true);
    expect(grbl.machineState).toBe('IDLE');
    expect(grbl.firmwareVersion).toBe('1.1h.20190825:');

    const err = parseXtoolDetectTranscript('err:tiltCheck\n');
    expect(err.matched).toBe(true);
    expect(err.machineState).toBe('err:tiltCheck');

    expect(parseXtoolDetectTranscript('noise without banner').matched).toBe(false);
  });

  it('opens CH340 at 230400 baud with DTR ON, parses greeting with zero writes, and closes cleanly', async () => {
    const mock = makeMockPort({ greeting: 'ok [xTool D1Pro:ver 40.31.006.01 B2]\r\n' });
    const requestPort = vi.fn().mockResolvedValue(mock.port);
    const api: XtoolSerialApiLike = { requestPort };

    const res = await detectXtoolD1OverUsb({
      serialApi: api,
      greetingTimeoutMs: 60,
      queryTimeoutMs: 40,
    });

    expect(requestPort).toHaveBeenCalledTimes(1);
    expect(requestPort).toHaveBeenCalledWith({
      filters: [{ usbVendorId: 0x1a86, usbProductId: 0x7523 }],
    });
    expect(mock.openSpy).toHaveBeenCalledWith({
      baudRate: XTOOL_D1_BAUD_RATE,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
      flowControl: 'none',
    });
    expect(mock.setSignalsSpy).toHaveBeenCalledWith({ dataTerminalReady: true });
    expect(mock.writes).toEqual([]);
    expect(mock.closeSpy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe('detected');
    expect(res.firmwareVersion).toBe('40.31.006.01 B2');
    expect(res.machineState).toBe('IDLE');
    expect(res.queriesSent).toEqual([]);
  });

  it('falls back to unfiltered port list on NotFoundError and sends only ? / $I when silent', async () => {
    const mock = makeMockPort({
      replyOnQuery: {
        '?': '<Idle|MPos:0.0,0.0,0.0,0.0>\r\n',
        $I: '[VER:xTool D1Pro 40.31.006]\r\n',
      },
    });
    const notFound = Object.assign(new Error('No CH340'), { name: 'NotFoundError' });
    const requestPort = vi.fn().mockRejectedValueOnce(notFound).mockResolvedValueOnce(mock.port);
    const api: XtoolSerialApiLike = { requestPort };

    const res = await detectXtoolD1OverUsb({
      serialApi: api,
      greetingTimeoutMs: 30,
      queryTimeoutMs: 50,
    });

    expect(requestPort).toHaveBeenCalledTimes(2);
    expect(requestPort.mock.calls[1]?.[0]).toEqual({});
    expect(mock.writes.map((w) => w.trim())).toEqual(['?', '$I']);
    expect(mock.closeSpy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe('detected');
    expect(res.queriesSent).toEqual(['?', '$I']);
  });

  it('reports port-busy error with XCS/LightBurn hint and closes cleanly', async () => {
    const busyErr = Object.assign(new Error('Failed to open serial port'), {
      name: 'NetworkError',
    });
    const mock = makeMockPort({ openError: busyErr });
    const res = await detectXtoolD1OverUsb({
      serialApi: { requestPort: vi.fn().mockResolvedValue(mock.port) },
      greetingTimeoutMs: 25,
      queryTimeoutMs: 25,
    });

    expect(res.status).toBe('port-busy');
    expect(res.hint).toBe(XTOOL_PORT_BUSY_HINT);
    expect(mock.closeSpy).toHaveBeenCalledTimes(1);
    expect(classifyXtoolDetectError(busyErr).status).toBe('port-busy');
  });

  it('reports timeout when no banner or query response arrives and closes port', async () => {
    const mock = makeMockPort({});
    const res = await detectXtoolD1OverUsb({
      serialApi: { requestPort: vi.fn().mockResolvedValue(mock.port) },
      greetingTimeoutMs: 25,
      queryTimeoutMs: 25,
    });

    expect(res.status).toBe('timeout');
    expect(res.hint).toContain('230400');
    expect(res.queriesSent.every((q) => q === '?' || q === '$I')).toBe(true);
    expect(mock.closeSpy).toHaveBeenCalledTimes(1);
  });

  it('reports unsupported browser with Android Chrome note when Web Serial is absent', async () => {
    const res = await detectXtoolD1OverUsb({ serialApi: null });
    expect(res.status).toBe('unsupported');
    expect(res.hint).toBe(XTOOL_UNSUPPORTED_BROWSER_NOTE);
    expect(res.hint).toContain('Android Chrome');
  });
});
