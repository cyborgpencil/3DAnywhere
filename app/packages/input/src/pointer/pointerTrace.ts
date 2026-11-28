import type { Unsubscribe } from '@3da/core';

export type PointerTraceEventKind = 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel';

export type PointerTraceDeviceKind = 'mouse' | 'touch' | 'pen' | 'unknown';

export type PointerTraceEvent = {
  readonly eventType: PointerTraceEventKind;
  readonly pointerId: number;
  readonly pointerType: PointerTraceDeviceKind;
  readonly x: number;
  readonly y: number;
  readonly pressure: number;
  readonly tiltX: number;
  readonly tiltY: number;
  readonly width: number;
  readonly height: number;
  readonly coalescedCount: number;
  readonly timestampMs: number;
};

export type PointerTraceCounts = {
  readonly mouse: number;
  readonly touch: number;
  readonly pen: number;
  readonly unknown: number;
};

export type PointerTraceSummary = {
  readonly totalEvents: number;
  readonly retainedEvents: number;
  readonly truncated: boolean;
  readonly countsByType: PointerTraceCounts;
  readonly coalescedTotal: number;
  readonly approxSampleRateHz: number | null;
  readonly durationMs: number;
};

export type SpikeDeviceInfo = {
  readonly userAgent: string;
  readonly screenWidth: number;
  readonly screenHeight: number;
  readonly devicePixelRatio: number;
  readonly hardwareConcurrency: number | null;
  readonly deviceMemoryGiB: number | null;
  readonly crossOriginIsolated: boolean;
};

export type DeviceInfoRow = {
  readonly label: string;
  readonly value: string;
};

export const DEFAULT_MAX_POINTER_TRACE_EVENTS = 3000;

function normalizePointerType(raw: string): PointerTraceDeviceKind {
  if (raw === 'mouse' || raw === 'touch' || raw === 'pen') {
    return raw;
  }
  return 'unknown';
}

/**
 * Purely trims recorded pointer trace events to the newest `maxEvents` entries.
 */
export function trimPointerTraceEvents(
  events: readonly PointerTraceEvent[],
  maxEvents: number = DEFAULT_MAX_POINTER_TRACE_EVENTS,
): readonly PointerTraceEvent[] {
  if (maxEvents <= 0) {
    return [];
  }
  if (events.length <= maxEvents) {
    return events.slice();
  }
  return events.slice(events.length - maxEvents);
}

/**
 * Purely summarizes pointer trace counts by pointerType, coalesced event totals,
 * duration, and approximate move sample rate in Hz.
 */
export function summarizePointerTrace(
  events: readonly PointerTraceEvent[],
  totalRecorded: number = events.length,
): PointerTraceSummary {
  let mouse = 0;
  let touch = 0;
  let pen = 0;
  let unknown = 0;
  let coalescedTotal = 0;

  const lastMoveByPointer = new Map<number, number>();
  const moveIntervalsMs: number[] = [];

  for (const event of events) {
    if (event.pointerType === 'mouse') {
      mouse += 1;
    } else if (event.pointerType === 'touch') {
      touch += 1;
    } else if (event.pointerType === 'pen') {
      pen += 1;
    } else {
      unknown += 1;
    }
    coalescedTotal += event.coalescedCount;

    if (event.eventType === 'pointermove') {
      const prevTimestamp = lastMoveByPointer.get(event.pointerId);
      if (prevTimestamp !== undefined) {
        const deltaMs = event.timestampMs - prevTimestamp;
        if (deltaMs > 0 && deltaMs < 250) {
          moveIntervalsMs.push(deltaMs);
        }
      }
      lastMoveByPointer.set(event.pointerId, event.timestampMs);
    }
  }

  let approxSampleRateHz: number | null = null;
  if (moveIntervalsMs.length > 0) {
    const avgDeltaMs =
      moveIntervalsMs.reduce((acc, value) => acc + value, 0) / moveIntervalsMs.length;
    if (avgDeltaMs > 0) {
      approxSampleRateHz = Math.round((1000 / avgDeltaMs) * 10) / 10;
    }
  }

  const firstTs = events[0]?.timestampMs ?? 0;
  const lastTs = events[events.length - 1]?.timestampMs ?? 0;
  const durationMs = events.length > 1 ? Math.max(0, lastTs - firstTs) : 0;

  return {
    totalEvents: Math.max(totalRecorded, events.length),
    retainedEvents: events.length,
    truncated: totalRecorded > events.length,
    countsByType: { mouse, touch, pen, unknown },
    coalescedTotal,
    approxSampleRateHz,
    durationMs,
  };
}

function readPointerSample(
  eventType: PointerTraceEventKind,
  event: PointerEvent,
  rect: DOMRect,
): PointerTraceEvent {
  const coalesced =
    typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents().length : 0;
  return {
    eventType,
    pointerId: event.pointerId,
    pointerType: normalizePointerType(event.pointerType),
    x: Math.round((event.clientX - rect.left) * 100) / 100,
    y: Math.round((event.clientY - rect.top) * 100) / 100,
    pressure: Math.round(event.pressure * 1000) / 1000,
    tiltX: event.tiltX,
    tiltY: event.tiltY,
    width: Math.round(event.width * 100) / 100,
    height: Math.round(event.height * 100) / 100,
    coalescedCount: coalesced,
    timestampMs: Math.round(event.timeStamp * 100) / 100,
  };
}

/**
 * Attaches Pointer Events listeners to the spike trace pad to capture raw pointer
 * telemetry (pointerType, pressure, tilt, dimensions, coalesced count, timestamps).
 */
export function attachPointerTrace(
  element: HTMLElement,
  onEvent: (event: PointerTraceEvent) => void,
): Unsubscribe {
  const handle = (eventType: PointerTraceEventKind) => (event: PointerEvent) => {
    if (eventType === 'pointerdown') {
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic or detached capture errors.
      }
    } else if (eventType === 'pointerup' || eventType === 'pointercancel') {
      try {
        if (element.hasPointerCapture(event.pointerId)) {
          element.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore uncaptured pointer release errors.
      }
    }
    const rect = element.getBoundingClientRect();
    onEvent(readPointerSample(eventType, event, rect));
  };

  const onDown = handle('pointerdown');
  const onMove = handle('pointermove');
  const onUp = handle('pointerup');
  const onCancel = handle('pointercancel');

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onCancel);

  return () => {
    element.removeEventListener('pointerdown', onDown);
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', onUp);
    element.removeEventListener('pointercancel', onCancel);
  };
}

/**
 * Collects non-personal browser capability and display info for the spike payload.
 */
export function collectDeviceInfo(): SpikeDeviceInfo {
  const nav = globalThis.navigator as Navigator & { readonly deviceMemory?: number };
  const scr = globalThis.screen;
  const rawMemory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const rawConcurrency =
    typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;

  return {
    userAgent: nav.userAgent,
    screenWidth: scr.width,
    screenHeight: scr.height,
    devicePixelRatio: globalThis.devicePixelRatio || 1,
    hardwareConcurrency: rawConcurrency,
    deviceMemoryGiB: rawMemory,
    crossOriginIsolated: globalThis.crossOriginIsolated,
  };
}

/**
 * Formats collected device info into label/value rows without exposing `.userAgent`
 * property access outside `packages/input`.
 */
export function formatDeviceInfoEntries(info: SpikeDeviceInfo): readonly DeviceInfoRow[] {
  return [
    { label: 'User Agent', value: info.userAgent },
    { label: 'Screen Size', value: `${String(info.screenWidth)} x ${String(info.screenHeight)}` },
    { label: 'Device Pixel Ratio', value: String(info.devicePixelRatio) },
    {
      label: 'Hardware Concurrency',
      value: info.hardwareConcurrency === null ? 'Unavailable' : String(info.hardwareConcurrency),
    },
    {
      label: 'Device Memory',
      value: info.deviceMemoryGiB === null ? 'Unavailable' : `${String(info.deviceMemoryGiB)} GiB`,
    },
    { label: 'Cross-Origin Isolated', value: info.crossOriginIsolated ? 'true' : 'false' },
  ];
}
