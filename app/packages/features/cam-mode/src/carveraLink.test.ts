import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags } from '@3da/core';
import { describeCarveraHaltReasons, parseCarveraDiagnose } from './carveraDiagnose';
import { CarveraLink, type CarveraLinkTransport } from './carveraLink';
import { createMockCarvera } from './carveraMockTransport';
import {
  createWebSerialCarveraTransport,
  type CarveraSerialApi,
  type CarveraSerialPort,
} from './carveraWebSerialTransport';

const FAST = { probeWaitMs: 2, replyWindowMs: 3, pollHz: 50 } as const;

function makeLink(
  wire: 'makera' | 'smoothie',
  extra: Partial<ConstructorParameters<typeof CarveraLink>[0]> = {},
): { link: CarveraLink; mock: ReturnType<typeof createMockCarvera> } {
  const mock = createMockCarvera({ wireMode: wire });
  const link = new CarveraLink({ transport: mock.transport, ...FAST, ...extra });
  return { link, mock };
}

describe('Carvera diagnose parser', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('reads end stops, cover, probe, E-stop, temperatures and lists halt reasons', () => {
    const report = parseCarveraDiagnose([
      'X_min:0 Y_min:0 Z_min:1 A_min:0',
      'cover:open probe:0 estop:released front_button:up',
      'spindle_temp:38C psu_temp=31',
    ]);
    expect(report.endstops).toEqual({ x: false, y: false, z: true, a: false });
    expect(report.coverOpen).toBe(true);
    expect(report.probeTriggered).toBe(false);
    expect(report.estopPressed).toBe(false);
    expect(report.frontButtonDown).toBe(false);
    expect(report.spindleTempC).toBe(38);
    expect(report.psuTempC).toBe(31);
    expect(describeCarveraHaltReasons(report)).toEqual(['Z end stop hit', 'Cover open']);
    expect(parseCarveraDiagnose(['nothing useful here']).endstops.x).toBeNull();
  });
});

describe('CarveraLink over the mock Carvera', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('connects with makera autodetect, reads identity, and polls the DRO without camDirectSend', async () => {
    const { link, mock } = makeLink('makera', { wireMode: 'auto' });
    await link.connect();
    const snap = link.getSnapshot();
    expect(snap.state).toBe('connected');
    expect(snap.wireMode).toBe('makera');
    expect(snap.model).toBe('CA1');
    expect(snap.version).toBe('2.2.0c');
    expect(Object.values(snap.steps)).toEqual(['done', 'done', 'done', 'done']);
    expect(mock.received.filter((l) => l === 'echo echo')).toHaveLength(0);

    await vi.waitFor(() => {
      expect(link.getSnapshot().status?.wpos[0]).toBeCloseTo(12.5, 3);
    });
    expect(link.getSnapshot().status?.state).toBe('Idle');
    expect(mock.realtime).toContain(0x3f);
    await link.disconnect();
    expect(link.getSnapshot().state).toBe('disconnected');
    expect(link.autoStartOnReconnect).toBe(false);
  });

  it('autodetects smoothie text mode from the echo reply and parses text status lines', async () => {
    const { link, mock } = makeLink('smoothie', { wireMode: 'auto' });
    await link.connect();
    expect(link.getSnapshot().wireMode).toBe('smoothie');
    expect(mock.received[0]).toBe('echo echo');
    await vi.waitFor(() => {
      expect(link.getSnapshot().status?.model).toBe('CA1');
    });
    await link.disconnect();
  });

  it('runs diagnose and M119 read-only and refuses every other command', async () => {
    const { link, mock } = makeLink('makera');
    mock.setDiagnoseLines(['X_min:0 Y_min:0 Z_min:1 A_min:0', 'cover:open spindle_temp:40C']);
    await link.connect();
    const report = await link.runDiagnose();
    expect(report.endstops.z).toBe(true);
    expect(report.coverOpen).toBe(true);
    expect(report.spindleTempC).toBe(40);
    await link.runM119();
    expect(mock.received).toContain('diagnose');
    expect(mock.received).toContain('M119');

    for (const cmd of ['$J X10 F1000', 'M3 S12000', 'play /sd/gcodes/a.nc', 'G0 X10', 'M5']) {
      await expect(link.readOnlyCommand(cmd)).rejects.toThrow(/not a read-only command/);
    }
    expect(mock.received.some((l) => l.startsWith('$J') || l.startsWith('M3'))).toBe(false);
    await link.disconnect();
  });

  it('Hold, STOP and Unlock really reach the machine in makera and smoothie modes', async () => {
    for (const wire of ['makera', 'smoothie'] as const) {
      const { link, mock } = makeLink(wire);
      await link.connect();
      await link.holdFeed();
      expect(mock.getState()).toBe('Hold');
      await link.emergencyStop();
      expect(mock.getState()).toBe('Alarm');
      await vi.waitFor(() => {
        expect(link.getSnapshot().status?.halted).toBe(true);
      });
      await link.unlock();
      expect(mock.getState()).toBe('Idle');
      expect(mock.realtime).toEqual(expect.arrayContaining([0x21, 0x18]));
      expect(mock.received).toContain('$X');
      await link.disconnect();
    }
  });

  it('reports a lost link when the port disappears and never restarts a job on reconnect', async () => {
    const mock = createMockCarvera();
    const closer: { cb: (() => void) | null } = { cb: null };
    const transport: CarveraLinkTransport = {
      ...mock.transport,
      onClosed: (cb) => {
        closer.cb = cb;
        return () => undefined;
      },
    };
    const link = new CarveraLink({ transport, wireMode: 'makera', ...FAST });
    await link.connect();
    expect(link.getSnapshot().state).toBe('connected');
    closer.cb?.();
    expect(link.getSnapshot().state).toBe('lost');
    expect(link.getSnapshot().error).toMatch(/lost/i);

    const writesBefore = mock.received.length;
    await link.disconnect();
    await link.connect();
    expect(link.getSnapshot().state).toBe('connected');
    expect(mock.received.slice(writesBefore).every((l) => ['model', 'version'].includes(l))).toBe(
      true,
    );
    await link.disconnect();
  });

  it('marks the link lost when the machine stops answering (stale status)', async () => {
    const { link, mock } = makeLink('makera', { staleAfterMs: 40 });
    await link.connect();
    mock.setState('Idle');
    await mock.transport.close();
    await vi.waitFor(
      () => {
        expect(link.getSnapshot().state).toBe('lost');
      },
      { timeout: 1500 },
    );
    await link.disconnect();
  });

  it('opt-in baud boost sends baud, reopens the transport, and is skipped without support', async () => {
    const mock = createMockCarvera();
    const reopen = vi.fn(() => Promise.resolve());
    const boosted = new CarveraLink({
      transport: { ...mock.transport, reopenAtBaud: reopen },
      wireMode: 'makera',
      boostBaud: 1500000,
      ...FAST,
    });
    await boosted.connect();
    expect(mock.received).toContain('baud 1500000');
    expect(reopen).toHaveBeenCalledWith(1500000);
    await boosted.disconnect();

    const plain = makeLink('makera', { boostBaud: 1500000 });
    await plain.link.connect();
    expect(plain.link.getSnapshot().consoleLines.join(' ')).toMatch(/not available/);
    await plain.link.disconnect();
  });
});

function fakePort(): {
  readonly port: CarveraSerialPort;
  readonly signals: Array<{ dataTerminalReady?: boolean; requestToSend?: boolean }>;
  readonly written: Uint8Array[];
  readonly opens: number[];
  readonly push: (bytes: Uint8Array) => void;
} {
  const signals: Array<{ dataTerminalReady?: boolean; requestToSend?: boolean }> = [];
  const written: Uint8Array[] = [];
  const opens: number[] = [];
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  const makeReadable = (): ReadableStream<Uint8Array> =>
    new ReadableStream<Uint8Array>({
      start: (c) => {
        controller = c;
      },
    });
  const state = { readable: makeReadable() };
  const writable = new WritableStream<Uint8Array>({
    write: (chunk) => {
      written.push(chunk);
    },
  });
  const port: CarveraSerialPort = {
    open: (o) => {
      opens.push(o.baudRate);
      state.readable = makeReadable();
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
    setSignals: (s) => {
      signals.push(s);
      return Promise.resolve();
    },
    get readable() {
      return state.readable;
    },
    writable,
    getInfo: () => ({ usbVendorId: 0x0403, usbProductId: 0x6001 }),
  };
  return {
    port,
    signals,
    written,
    opens,
    push: (bytes) => {
      controller?.enqueue(bytes);
    },
  };
}

describe('Web Serial Carvera transport', () => {
  it('opens FTDI at 115200 with the DTR low then high handshake, newline probe, and delivers bytes', async () => {
    const fake = fakePort();
    const requestPort = vi.fn(() => Promise.resolve(fake.port));
    const api: CarveraSerialApi = { requestPort, getPorts: () => Promise.resolve([]) };
    const sleeps: number[] = [];
    const transport = createWebSerialCarveraTransport({
      api,
      sleep: (ms) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
    });
    const got: string[] = [];
    transport.onBytes((b) => got.push(new TextDecoder().decode(b)));
    await transport.open();
    expect(requestPort).toHaveBeenCalledWith({ filters: [{ usbVendorId: 0x0403 }] });
    expect(fake.opens).toEqual([115200]);
    expect(fake.signals).toEqual([{ dataTerminalReady: false }, { dataTerminalReady: true }]);
    expect(sleeps).toEqual([500, 500]);
    expect(new TextDecoder().decode(fake.written[0])).toBe('\n;\n');

    fake.push(new TextEncoder().encode('hello'));
    await vi.waitFor(() => {
      expect(got).toEqual(['hello']);
    });
    await transport.reopenAtBaud(1500000);
    expect(fake.opens).toEqual([115200, 1500000]);
    expect(fake.signals.at(-1)).toEqual({ dataTerminalReady: false, requestToSend: false });
    await transport.close();
  });

  it('reuses a single remembered FTDI port and throws a clear error without Web Serial', async () => {
    const fake = fakePort();
    const requestPort = vi.fn(() => Promise.resolve(fake.port));
    const transport = createWebSerialCarveraTransport({
      api: { requestPort, getPorts: () => Promise.resolve([fake.port]) },
      sleep: () => Promise.resolve(),
    });
    await transport.open();
    expect(requestPort).not.toHaveBeenCalled();
    await transport.close();

    const missing = createWebSerialCarveraTransport({ api: null });
    await expect(missing.open()).rejects.toThrow(/Web Serial is not available/);
  });
});
