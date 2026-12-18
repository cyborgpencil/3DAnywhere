import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { CarveraLink } from './carveraLink';
import { md5Hex } from './carveraMd5';
import { createMockCarvera } from './carveraMockTransport';
import { escapeCarveraPath, sanitizeSdGcodePath, unescapeCarveraPath } from './carveraProtocol';
import {
  CARVERA_USB_CHUNK_BYTES,
  CARVERA_WIFI_CHUNK_BYTES,
  emptyPlayPresenceChecklist,
  encodeQuickLzFrame,
  isPlayPresenceChecklistComplete,
  parseCarveraSdList,
  selectCarveraChunkBytes,
  uploadCarveraFile,
} from './carveraTransfer';

const FAST = { probeWaitMs: 2, replyWindowMs: 5, pollHz: 50 } as const;

describe('Carvera Air Phase 3 file transfer and SD job workflow', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('computes RFC 1321 MD5 digests, escapes backslash and special chars, and encodes opt-in QuickLZ', () => {
    expect(md5Hex(new Uint8Array(0))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5Hex(new TextEncoder().encode('abc'))).toBe('900150983cd24fb0d6963f7d28e17f72');

    const raw = '\\sd\\gcodes\\my part?1&2!~.nc';
    const escaped = escapeCarveraPath(raw);
    expect(escaped).toBe('/sd/gcodes/my\x01part\x021\x032\x04\x05.nc');
    expect(unescapeCarveraPath(escaped)).toBe('/sd/gcodes/my part?1&2!~.nc');
    expect(sanitizeSdGcodePath('Test Bracket v2!')).toBe('/sd/gcodes/test_bracket_v2.nc');

    expect(selectCarveraChunkBytes('web-serial')).toBe(CARVERA_USB_CHUNK_BYTES);
    expect(selectCarveraChunkBytes('web-usb-ftdi')).toBe(CARVERA_USB_CHUNK_BYTES);
    expect(selectCarveraChunkBytes('ws-bridge')).toBe(CARVERA_WIFI_CHUNK_BYTES);

    const payload = new TextEncoder().encode('G90\nG0 X1\n');
    const lz = encodeQuickLzFrame(payload);
    expect(lz[0]).toBe(0x00);
    expect(lz[1]).toBe(0x00);
    expect(lz[2]).toBe(0x02);
    expect(lz.slice(11)).toEqual(payload);
  });

  it('runs real 0xB0-0xB6 handshake with MD5, VIEW, 128 B / 8192 B chunks, 0xB6 RETRY, and opt-in .lz', async () => {
    const body = Array.from({ length: 40 }, (_, i) => `G1 X${String(i)} F600`).join('\n');
    const mock = createMockCarvera({ wireMode: 'makera', failOnceAtSeq: 2 });
    await mock.transport.open();

    const stages: string[] = [];
    const res = await uploadCarveraFile({
      transport: mock.transport,
      wireMode: 'makera',
      remotePath: '/sd/gcodes/multi chunk.nc',
      content: body,
      onProgress: (p) => {
        stages.push(p.stage);
      },
    });
    expect(res.ok).toBe(true);
    expect(res.chunkBytes).toBe(128);
    expect(res.packetsSent).toBeGreaterThan(1);
    expect(res.retries).toBe(1);
    expect(res.compressedLz).toBe(false);
    expect(stages).toContain('view');
    expect(stages).toContain('done');
    expect(
      new TextDecoder().decode(mock.getSdFileBytes('/sd/gcodes/multi chunk.nc') ?? undefined),
    ).toBe(body);

    const wifiRes = await uploadCarveraFile({
      transport: mock.transport,
      wireMode: 'makera',
      remotePath: '/sd/gcodes/wifi_job.nc',
      content: body,
      chunkBytes: 8192,
      useQuickLz: true,
    });
    expect(wifiRes.ok).toBe(true);
    expect(wifiRes.chunkBytes).toBe(8192);
    expect(wifiRes.remotePath).toBe('/sd/gcodes/wifi_job.nc.lz');
    const storedLz = mock.getSdFileBytes('/sd/gcodes/wifi_job.nc.lz');
    expect(storedLz?.[0]).toBe(0x00);
    expect(storedLz?.[1]).toBe(0x00);
    await mock.transport.close();
  });

  it('falls back to Smoothie XMODEM-CRC (128 B SOH and 8192 B STX with NAK retry) and handles CAN abort', async () => {
    const body = 'G90\nG0 X10 Y10\nM30\n';
    const mock = createMockCarvera({ wireMode: 'smoothie', failOnceAtSeq: 1 });
    await mock.transport.open();

    const okRes = await uploadCarveraFile({
      transport: mock.transport,
      wireMode: 'smoothie',
      remotePath: '/sd/gcodes/smoothie_op.nc',
      content: body,
      chunkBytes: 128,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.retries).toBe(1);
    expect(
      new TextDecoder().decode(mock.getSdFileBytes('/sd/gcodes/smoothie_op.nc') ?? undefined),
    ).toBe(body);

    const ac = new AbortController();
    ac.abort();
    const aborted = await uploadCarveraFile({
      transport: mock.transport,
      wireMode: 'makera',
      remotePath: '/sd/gcodes/aborted.nc',
      content: body,
      signal: ac.signal,
    });
    expect(aborted.ok).toBe(false);
    expect(aborted.cancelled).toBe(true);
    await mock.transport.close();
  });

  it('pauses ? status polling during upload, lists/deletes SD jobs, and enforces 3-check Play gate', async () => {
    const mock = createMockCarvera({ wireMode: 'makera' });
    const link = new CarveraLink({ transport: mock.transport, wireMode: 'makera', ...FAST });
    await link.connect();
    await vi.waitFor(() => {
      expect(link.getSnapshot().status).not.toBeNull();
    });

    const listed = await link.listSdFiles();
    expect(listed.some((f) => f.name === 'facing_100x60.nc')).toBe(true);
    expect(parseCarveraSdList(['sub/', 'a\x01b.nc 42', 'ok'], '/sd/gcodes/')[0]).toEqual({
      name: 'a b.nc',
      path: '/sd/gcodes/a b.nc',
      sizeBytes: 42,
    });

    await expect(
      link.uploadFile({ remotePath: '/sd/gcodes/gated.nc', content: 'G0 X0\n' }),
    ).rejects.toThrow(/camDirectSend=false/);

    setFeatureFlagOverride('camDirectSend', true);
    let sawPaused = false;
    const off = link.subscribe(() => {
      if (link.getSnapshot().pollingPaused) sawPaused = true;
    });
    const up = await link.uploadFile({
      remotePath: '/sd/gcodes/part_a.nc',
      content: 'G90\nG0 X5\nM30\n',
    });
    off();
    expect(up.ok).toBe(true);
    expect(sawPaused).toBe(true);
    expect(link.getSnapshot().pollingPaused).toBe(false);
    expect(mock.getPlayingFile()).toBeNull();

    const chk = emptyPlayPresenceChecklist();
    expect(isPlayPresenceChecklistComplete(chk)).toBe(false);
    await expect(link.playSdFile('/sd/gcodes/part_a.nc', chk)).rejects.toThrow(
      /physical presence/i,
    );

    await link.playSdFile('/sd/gcodes/part_a.nc', {
      physicallyPresent: true,
      setupVerified: true,
      clearAndEstopReady: true,
    });
    expect(mock.getPlayingFile()).toBe('/sd/gcodes/part_a.nc');
    expect(mock.getState()).toBe('Run');

    await link.emergencyStop();
    await link.unlock();
    await link.deleteSdFile('/sd/gcodes/part_a.nc');
    expect(link.getSnapshot().sdFiles.some((f) => f.name === 'part_a.nc')).toBe(false);
    await link.disconnect();
  });
});
