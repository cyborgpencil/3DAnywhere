import { describe, expect, it } from 'vitest';
import { CARVERA_MAX_PROBE_FEED_MM_MIN, generateCamProbeMacroGcode } from './camProbing';
import {
  XMODEM_8K_PAYLOAD_BYTES,
  XMODEM_ACK,
  XMODEM_STX,
  crc16Ccitt,
  encodeXmodem8kPacket,
  isDirectUsbSendAllowed,
  uploadFileXmodem8k,
  type CamSerialPortLike,
} from './camSerialTransport';
import { lintCamGcode } from './gcodeLinter';

describe('CAM-PROBE-SEND probing macros & Web Serial XMODEM 8k transport', () => {
  it('generates safe Carvera probing macros (T0/T999990, M460-M469, M495 R) and passes linter', () => {
    const wiredCorner = generateCamProbeMacroGcode({
      machine: 'carvera-air',
      wcsCode: 'G54',
      macroKind: 'corner-xyz',
      probeToolMode: 'wired-z',
      probeFeedMmMin: 250, // Clamped to <= 100 mm/min
    });
    expect(wiredCorner).toContain('M6 T0');
    expect(wiredCorner).toContain('M460');
    expect(wiredCorner).toContain('M463');
    expect(wiredCorner).toContain(`F${String(CARVERA_MAX_PROBE_FEED_MM_MIN)}`);
    expect(wiredCorner).not.toContain('G20');
    expect(wiredCorner).not.toContain('G28.1');
    expect(lintCamGcode(wiredCorner, { dialect: 'carvera-air' }).ok).toBe(true);

    const rotaryAuto = generateCamProbeMacroGcode({
      machine: 'carvera-air',
      wcsCode: 'G54',
      macroKind: 'rotary-level',
      probeToolMode: '3d-probe',
      rotaryDiameterMm: 60,
      rotaryLengthMm: 140,
    });
    expect(rotaryAuto).toContain('M6 T999990');
    expect(rotaryAuto).toContain('M469.1 D60');
    expect(rotaryAuto).toContain('M495 R X140');
    expect(lintCamGcode(rotaryAuto, { dialect: 'carvera-air' }).ok).toBe(true);

    expect(() =>
      generateCamProbeMacroGcode({
        machine: 'grbl',
        wcsCode: 'G54',
        macroKind: 'auto-level',
        probeToolMode: 'wired-z',
      }),
    ).toThrow(/GRBL 1\.1/);
  });

  it('frames XMODEM 8K packets with valid CRC16-CCITT and keeps direct USB send OFF by default', async () => {
    expect(isDirectUsbSendAllowed()).toBe(false);

    const payload = new TextEncoder().encode('G21 G90 G17 G94\nM30\n');
    const pkt = encodeXmodem8kPacket(1, payload);
    expect(pkt.length).toBe(3 + XMODEM_8K_PAYLOAD_BYTES + 2);
    expect(pkt[0]).toBe(XMODEM_STX);
    expect(pkt[1]).toBe(1);
    expect(pkt[2]).toBe(254);
    const expectedCrc = crc16Ccitt(pkt.subarray(3, 3 + XMODEM_8K_PAYLOAD_BYTES));
    expect(
      ((pkt[3 + XMODEM_8K_PAYLOAD_BYTES] ?? 0) << 8) | (pkt[4 + XMODEM_8K_PAYLOAD_BYTES] ?? 0),
    ).toBe(expectedCrc);

    const commands: string[] = [];
    const writes: Uint8Array[] = [];
    const mockPort: CamSerialPortLike = {
      sendCommand: (line) => {
        commands.push(line);
        return Promise.resolve();
      },
      write: (data) => {
        writes.push(data);
        return Promise.resolve();
      },
      readByte: () => Promise.resolve(XMODEM_ACK),
    };
    const res = await uploadFileXmodem8k({
      port: mockPort,
      remotePath: '/sd/gcodes/test.nc',
      content: 'G21 G90\nM30\n',
    });
    expect(res.ok).toBe(true);
    expect(res.blocksSent).toBe(1);
    expect(commands).toEqual(['upload /sd/gcodes/test.nc']);
    expect(writes.length).toBe(2); // 1 block + EOT
  });
});
