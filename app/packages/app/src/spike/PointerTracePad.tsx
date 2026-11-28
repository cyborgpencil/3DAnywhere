import { useEffect, useRef } from 'react';
import { attachPointerTrace, summarizePointerTrace, type PointerTraceEvent } from '@3da/input';

export type PointerTracePadProps = {
  readonly events: readonly PointerTraceEvent[];
  readonly totalRecorded: number;
  readonly onRecordEvent: (event: PointerTraceEvent) => void;
  readonly onClear: () => void;
};

export function PointerTracePad({
  events,
  totalRecorded,
  onRecordEvent,
  onClear,
}: PointerTracePadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onRecordEvent);

  useEffect(() => {
    callbackRef.current = onRecordEvent;
  }, [onRecordEvent]);

  useEffect(() => {
    const element = padRef.current;
    if (element === null) {
      return undefined;
    }
    return attachPointerTrace(element, (event) => {
      callbackRef.current(event);
    });
  }, []);

  const summary = summarizePointerTrace(events, totalRecorded);
  const sampleRateLabel =
    summary.approxSampleRateHz === null ? '—' : `${String(summary.approxSampleRateHz)} Hz`;

  return (
    <section className="spike-card">
      <div className="spike-card-header">
        <h2>Pointer trace</h2>
        <button
          type="button"
          className="spike-button spike-button-secondary"
          data-testid="spike-clear-pointer"
          onClick={onClear}
        >
          Clear
        </button>
      </div>
      <div
        ref={padRef}
        className="spike-pointer-pad"
        data-testid="spike-pointer-pad"
        role="region"
        aria-label="Pointer trace pad"
      >
        <span>Draw or tap here with finger, pen, or mouse</span>
        <span className="spike-muted">
          Captures type, pressure, tiltX/Y, width/height, coalesced count, timestamps
        </span>
      </div>
      <div className="spike-stats-grid" data-testid="spike-pointer-counts">
        <div className="spike-stat">
          <span className="spike-stat-label">Pen</span>
          <span className="spike-stat-value">{String(summary.countsByType.pen)}</span>
        </div>
        <div className="spike-stat">
          <span className="spike-stat-label">Touch</span>
          <span className="spike-stat-value">{String(summary.countsByType.touch)}</span>
        </div>
        <div className="spike-stat">
          <span className="spike-stat-label">Mouse</span>
          <span className="spike-stat-value">{String(summary.countsByType.mouse)}</span>
        </div>
        <div className="spike-stat">
          <span className="spike-stat-label">Sample rate</span>
          <span className="spike-stat-value">{sampleRateLabel}</span>
        </div>
        <div className="spike-stat">
          <span className="spike-stat-label">Coalesced</span>
          <span className="spike-stat-value">{String(summary.coalescedTotal)}</span>
        </div>
        <div className="spike-stat">
          <span className="spike-stat-label">Recorded / Kept</span>
          <span className="spike-stat-value">
            {String(summary.totalEvents)} / {String(summary.retainedEvents)}
          </span>
        </div>
      </div>
    </section>
  );
}
