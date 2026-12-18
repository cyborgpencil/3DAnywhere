import { afterEach, describe, expect, it } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { createMockCarvera } from './carveraMockTransport';
import {
  MAKERA_MAX_PAYLOAD_BYTES,
  MAKERA_FRAME_TYPE,
  buildConfigSetCommand,
  buildJogCommand,
  buildProbeCommand,
  buildSetZeroCommand,
  buildSpindleCommand,
  buildToolChangeCommand,
  canExecuteMachineMotion,
  decodeMakeraFrames,
  encodeMakeraFrame,
  escapeSmoothiePath,
  parseCarveraDiscoveryLine,
  parseCarveraStatusReport,
} from './carveraProtocol';
import {
  CarveraControllerClient,
  isCarveraControlAllowed,
  type MachineTransport,
} from './carveraTransport';

function createMockTransport(): {
  readonly transport: MachineTransport;
  readonly writes: Uint8Array[];
} {
  const writes: Uint8Array[] = [];
  const transport: MachineTransport = {
    kind: 'web-serial',
    open: () => Promise.resolve(),
    close: () => Promise.resolve(),
    write: (bytes) => {
      writes.push(bytes);
      return Promise.resolve();
    },
    onBytes: () => () => undefined,
  };
  return { transport, writes };
}

describe('Carvera Air clean-room protocol & controller client (Q-090)', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('encodes & decodes Makera 0x8668..0x55AA frames, rejects bad CRC, and enforces 8200 B cap', () => {
    const f1 = encodeMakeraFrame(MAKERA_FRAME_TYPE.COMMAND, new TextEncoder().encode('$H'));
    const f2 = encodeMakeraFrame(MAKERA_FRAME_TYPE.REALTIME, new Uint8Array([0x21]));
    const stream = new Uint8Array(f1.length + f2.length);
    stream.set(f1, 0);
    stream.set(f2, f1.length);

    const decoded = decodeMakeraFrames(stream);
    expect(decoded.frames).toHaveLength(2);
    expect(decoded.frames[0]?.frameType).toBe(MAKERA_FRAME_TYPE.COMMAND);
    expect(new TextDecoder().decode(decoded.frames[0]?.payload)).toBe('$H');
    expect(decoded.frames[1]?.frameType).toBe(MAKERA_FRAME_TYPE.REALTIME);
    expect(decoded.remainder.length).toBe(0);

    const corrupted = f1.slice();
    corrupted[corrupted.length - 3] = (corrupted[corrupted.length - 3] ?? 0) ^ 0xff;
    expect(decodeMakeraFrames(corrupted).frames).toHaveLength(0);

    expect(() =>
      encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_DATA, new Uint8Array(MAKERA_MAX_PAYLOAD_BYTES + 1)),
    ).toThrow(/8200 byte limit/);
  });

  it('escapes Smoothie paths (incl. backslash -> slash), parses tolerant status lines (FW 2.2.0c & 2.3.0c), and discovery beacons', () => {
    expect(escapeSmoothiePath('\\sd\\gcodes\\my part?1&2!~.nc')).toBe(
      '/sd/gcodes/my\x01part\x021\x032\x04\x05.nc',
    );

    const s22 = parseCarveraStatusReport(
      '<Idle|MPos:1,2,3,4|WPos:10.5,-4.25,5,0|F:600,100|S:12000,1|T:3,0|C:CA1|G:G54|H:0>',
    );
    expect(s22?.model).toBe('CA1');
    expect(s22?.wpos).toEqual([10.5, -4.25, 5, 0]);
    expect(s22?.spindleRpm).toBe(12000);
    expect(s22?.halted).toBe(false);

    const s23 = parseCarveraStatusReport('<Alarm|MPos:0,0,0,0|WPos:0,0,0,0|P:120,45.5|H:1>');
    expect(s23?.state).toBe('Alarm');
    expect(s23?.progressPct).toBeCloseTo(45.5, 2);
    expect(s23?.halted).toBe(true);

    const beacon = parseCarveraDiscoveryLine('CarveraAir-Lab,carvera-air.local,2222,0');
    expect(beacon).toEqual({
      name: 'CarveraAir-Lab',
      host: 'carvera-air.local',
      port: 2222,
      busy: false,
    });
  });

  it('builds safe CA1 commands (clamped 13,000 RPM spindle, manual M6, probe cycles, config-set)', () => {
    expect(buildJogCommand('Y', 10, 1200)).toBe('$J Y10 F1200');
    expect(buildSpindleCommand(true, 18000)).toBe('M3 S13000');
    expect(buildSpindleCommand(false, 12000)).toBe('M5');
    expect(buildSetZeroCommand('XY')).toBe('G10 L20 P0 X0 Y0');
    expect(buildToolChangeCommand(2)).toBe('M6 T2');
    expect(buildProbeCommand('autolevel')).toContain('M495');
    expect(buildProbeCommand('clear-level')).toBe('M370');
    expect(buildConfigSetCommand('switch.beep.enable', 'false')).toBe(
      'config-set sd switch.beep.enable false',
    );
  });

  it('blocks motion, play, and upload when camDirectSend=false, halted, or presence unconfirmed; enables framed upload when opted in', async () => {
    const idle = parseCarveraStatusReport('<Idle|MPos:0,0,0,0|WPos:0,0,5,0|C:CA1|G:G54>');
    const halted = parseCarveraStatusReport('<Alarm|MPos:0,0,0,0|WPos:0,0,5,0|H:1>');
    expect(idle).not.toBeNull();
    expect(halted).not.toBeNull();
    if (!idle || !halted) return;

    expect(isCarveraControlAllowed()).toBe(false);
    expect(
      canExecuteMachineMotion({ directSendAllowed: false, presenceConfirmed: true, status: idle })
        .ok,
    ).toBe(false);

    const mock = createMockTransport();
    const client = new CarveraControllerClient(mock.transport, 'makera');
    expect(client.autoStartOnReconnect).toBe(false);

    expect(await client.sendCommand('$H', idle, true)).toBe(false);
    const blockedUpload = await client.uploadFramedFile({
      remotePath: '/sd/gcodes/op1.nc',
      content: 'G0 X0\n',
    });
    expect(blockedUpload.ok).toBe(false);
    expect(mock.writes).toHaveLength(0);

    setFeatureFlagOverride('camDirectSend', true);
    expect(await client.sendCommand('$H', halted, true)).toBe(false);
    expect((await client.playSdFile('/sd/gcodes/op1.nc', idle, false)).ok).toBe(false);

    const mockCarvera = createMockCarvera({ wireMode: 'makera' });
    await mockCarvera.transport.open();
    const liveClient = new CarveraControllerClient(mockCarvera.transport, 'makera');
    const okUpload = await liveClient.uploadFramedFile({
      remotePath: '/sd/gcodes/op1.nc',
      content: 'G90\nG0 X10 Y10\nM30\n',
      chunkBytes: 128,
    });
    expect(okUpload.ok).toBe(true);
    expect(okUpload.chunksSent).toBe(1);
    expect(okUpload.transfer?.md5).toHaveLength(32);

    const okPlay = await liveClient.playSdFile('/sd/gcodes/op1.nc', idle, true);
    expect(okPlay.ok).toBe(true);
    await liveClient.sendFeedHold();
    await liveClient.sendEmergencyStop();
    expect(mockCarvera.realtime).toEqual(expect.arrayContaining([0x21, 0x18]));
    await client.sendFeedHold();
    await client.sendEmergencyStop();
    expect(mock.writes.length).toBe(2);
  });
});
