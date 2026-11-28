import { describe, expect, it } from 'vitest';
import {
  formatDeviceInfoEntries,
  summarizePointerTrace,
  trimPointerTraceEvents,
  type PointerTraceEvent,
  type SpikeDeviceInfo,
} from './pointerTrace';

function makeMove(
  pointerId: number,
  pointerType: PointerTraceEvent['pointerType'],
  timestampMs: number,
  coalescedCount = 1,
): PointerTraceEvent {
  return {
    eventType: 'pointermove',
    pointerId,
    pointerType,
    x: 10,
    y: 20,
    pressure: 0.5,
    tiltX: 12,
    tiltY: -6,
    width: 1,
    height: 1,
    coalescedCount,
    timestampMs,
  };
}

describe('pointerTrace', () => {
  it('summarizes counts per pointerType, coalesced events, and sample rate', () => {
    const events: PointerTraceEvent[] = [
      { ...makeMove(1, 'pen', 100, 2), eventType: 'pointerdown' },
      makeMove(1, 'pen', 110, 3),
      makeMove(1, 'pen', 120, 2),
      makeMove(2, 'touch', 150, 1),
      makeMove(3, 'mouse', 200, 0),
    ];

    const summary = summarizePointerTrace(events);
    expect(summary.totalEvents).toBe(5);
    expect(summary.retainedEvents).toBe(5);
    expect(summary.truncated).toBe(false);
    expect(summary.countsByType).toEqual({ mouse: 1, touch: 1, pen: 3, unknown: 0 });
    expect(summary.coalescedTotal).toBe(8);
    expect(summary.approxSampleRateHz).toBe(100);
    expect(summary.durationMs).toBe(100);
  });

  it('trims recorded events to the newest maxEvents entries', () => {
    const events = Array.from({ length: 10 }, (_, index) => makeMove(1, 'touch', index * 10));
    const trimmed = trimPointerTraceEvents(events, 4);
    expect(trimmed).toHaveLength(4);
    expect(trimmed[0]?.timestampMs).toBe(60);
    expect(trimmed[3]?.timestampMs).toBe(90);

    const summary = summarizePointerTrace(trimmed, 10);
    expect(summary.totalEvents).toBe(10);
    expect(summary.retainedEvents).toBe(4);
    expect(summary.truncated).toBe(true);
  });

  it('formats device info rows cleanly', () => {
    const info: SpikeDeviceInfo = {
      userAgent: 'TestBrowser/1.0',
      screenWidth: 752,
      screenHeight: 835,
      devicePixelRatio: 3,
      hardwareConcurrency: 8,
      deviceMemoryGiB: 8,
      crossOriginIsolated: true,
    };

    const rows = formatDeviceInfoEntries(info);
    expect(rows.map((r) => r.label)).toEqual([
      'User Agent',
      'Screen Size',
      'Device Pixel Ratio',
      'Hardware Concurrency',
      'Device Memory',
      'Cross-Origin Isolated',
    ]);
    expect(rows[0]?.value).toBe('TestBrowser/1.0');
    expect(rows[5]?.value).toBe('true');
  });
});
