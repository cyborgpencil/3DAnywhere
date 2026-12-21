import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import {
  XTOOL_D1_BAUD_RATE,
  XTOOL_D1_HTTP_PORT,
  XTOOL_D1_USB_PRODUCT_ID,
  XTOOL_D1_USB_VENDOR_ID,
  XTOOL_D1_WS_PORT,
  buildXtoolWifiUploadSpec,
  defaultLaserSafetyChecklist,
  isLaserDirectSendAllowed,
  parseXtoolStatusMessage,
  sendLaserEmergencyCommand,
  streamLaserGcodeOverSerial,
  uploadToXtoolWifi,
  validateLaserSafetyChecklist,
} from './index';

describe('CAM Mode Q-089 xTool D1 Pro Connect & Safety', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('keeps direct send gated OFF by default and exposes CH340 230400 + HTTP 8080 constants', () => {
    expect(XTOOL_D1_USB_VENDOR_ID).toBe(0x1a86);
    expect(XTOOL_D1_USB_PRODUCT_ID).toBe(0x7523);
    expect(XTOOL_D1_BAUD_RATE).toBe(230400);
    expect(XTOOL_D1_HTTP_PORT).toBe(8080);
    expect(XTOOL_D1_WS_PORT).toBe(8081);
    expect(isLaserDirectSendAllowed()).toBe(false);
  });

  it('enforces safety checklist and never emits GET /read auto-start on Wi-Fi upload', async () => {
    const incomplete = { ...defaultLaserSafetyChecklist(), atMachine: true, gogglesOn: true };
    expect(validateLaserSafetyChecklist(incomplete)).toBe(false);

    const spec = buildXtoolWifiUploadSpec({
      host: 'http://xtool-d1-pro.local/',
      gcodeText: 'G21\nG90\nM5\n',
      kind: 'job',
    });
    expect(spec.url).toBe('http://xtool-d1-pro.local:8080/cnc/data?filetype=1');
    expect(spec.filename).toBe('tmp.gcode');
    expect(spec.url).not.toContain('/read');

    const frameSpec = buildXtoolWifiUploadSpec({
      host: 'xtool-d1-pro.local',
      gcodeText: 'M4 S20\nM5\n',
      kind: 'frame',
    });
    expect(frameSpec.url).toBe('http://xtool-d1-pro.local:8080/cnc/data?filetype=0');
    expect(frameSpec.filename).toBe('frame.gcode');

    const fullSafety = {
      atMachine: true,
      enclosureClosed: true,
      exhaustOn: true,
      gogglesOn: true,
    };
    expect(validateLaserSafetyChecklist(fullSafety)).toBe(true);

    const blockedDefault = await uploadToXtoolWifi({
      host: 'xtool-d1-pro.local',
      gcodeText: 'G21\nM5\n',
      kind: 'job',
      safety: fullSafety,
    });
    expect(blockedDefault.ok).toBe(false);

    setFeatureFlagOverride('camDirectSend', true);
    const blockedSafety = await uploadToXtoolWifi({
      host: 'xtool-d1-pro.local',
      gcodeText: 'G21\nM5\n',
      kind: 'job',
      safety: incomplete,
    });
    expect(blockedSafety.ok).toBe(false);

    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    const okUpload = await uploadToXtoolWifi({
      host: 'xtool-d1-pro.local',
      gcodeText: 'G21\nG0 X10 Y10\nM5\n',
      kind: 'job',
      safety: fullSafety,
      fetchFn: fetchMock,
    });
    expect(okUpload.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://xtool-d1-pro.local:8080/cnc/data?filetype=1');
  });

  it('streams USB serial when gated ON + safe, and always permits Hold / Stop emergency commands', async () => {
    const writes: string[] = [];
    const sent: string[] = [];
    const port = {
      write: (data: Uint8Array) => {
        writes.push(
          Array.from(data)
            .map((b) => `0x${b.toString(16)}`)
            .join(','),
        );
        return Promise.resolve();
      },
      readByte: () => Promise.resolve(0x06),
      sendCommand: (line: string) => {
        sent.push(line);
        return Promise.resolve();
      },
    };
    const fullSafety = {
      atMachine: true,
      enclosureClosed: true,
      exhaustOn: true,
      gogglesOn: true,
    };

    const gated = await streamLaserGcodeOverSerial({
      port,
      gcodeText: '; header\nG21\nG90\nM5\n',
      safety: fullSafety,
    });
    expect(gated.ok).toBe(false);

    setFeatureFlagOverride('camDirectSend', true);
    const streamed = await streamLaserGcodeOverSerial({
      port,
      gcodeText: '; header\nG21\nG90\nM5\n',
      safety: fullSafety,
    });
    expect(streamed.ok).toBe(true);
    expect(sent).toEqual(['G21', 'G90', 'M5']);

    await sendLaserEmergencyCommand({ action: 'hold', port });
    await sendLaserEmergencyCommand({ action: 'stop', port });
    expect(writes[0]).toBe('0x21');
    expect(writes[1]).toBe('0x18');
    expect(writes[2]).toContain('0x4d'); // M22 S2\nM5\n

    expect(parseXtoolStatusMessage('Unchecked').state).toBe('UNCHECKED');
    expect(parseXtoolStatusMessage('').state).toBe('UNCHECKED');
    expect(parseXtoolStatusMessage('ok:IDLE').state).toBe('IDLE');
    expect(parseXtoolStatusMessage('WORK_STOPPED').state).toBe('WORK_STOPPED');
    expect(parseXtoolStatusMessage('err:flameCheck')).toEqual({
      state: 'ERROR',
      raw: 'err:flameCheck',
      alarmCode: 'err:flameCheck',
    });
  });
});
