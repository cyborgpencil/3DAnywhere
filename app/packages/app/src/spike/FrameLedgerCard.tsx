import { useRef } from 'react';
import { useFrameLedger } from './useFrameLedger';

function LedgerButtons({ ledger }: { readonly ledger: ReturnType<typeof useFrameLedger> }) {
  return (
    <div className="spike-actions">
      <button
        type="button"
        className="spike-button spike-button-primary"
        data-testid="frame-ledger-run"
        disabled={ledger.running}
        title="Orbit, pan and zoom at 10k, 50k, 100k and 500k triangles"
        onClick={() => {
          ledger.runGestures();
        }}
      >
        Run gesture ledger
      </button>
      <button
        type="button"
        className="spike-button spike-button-secondary"
        data-testid="frame-ledger-sustain"
        disabled={ledger.running}
        title="Orbit a 100k triangle sphere for 5 minutes"
        onClick={() => {
          ledger.runSustain();
        }}
      >
        Run 5-minute sustain
      </button>
      <button
        type="button"
        className="spike-button spike-button-secondary"
        data-testid="frame-ledger-stop"
        disabled={!ledger.running}
        title="Stop the frame ledger"
        onClick={() => {
          ledger.stop();
        }}
      >
        Stop
      </button>
      <button
        type="button"
        className="spike-button spike-button-secondary"
        data-testid="frame-ledger-copy-json"
        disabled={!ledger.canCopy}
        title="Copy the ledger as JSON"
        onClick={() => {
          ledger.copyJson();
        }}
      >
        Copy JSON
      </button>
      <button
        type="button"
        className="spike-button spike-button-secondary"
        data-testid="frame-ledger-copy-csv"
        disabled={!ledger.canCopy}
        title="Copy the ledger as CSV"
        onClick={() => {
          ledger.copyCsv();
        }}
      >
        Copy CSV
      </button>
    </div>
  );
}

export function FrameLedgerCard() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ledger = useFrameLedger(canvasRef);

  return (
    <section className="spike-card" data-testid="frame-ledger-card">
      <h2>Frame-time ledger</h2>
      <p className="spike-help">
        Orbit, pan and zoom at 10k, 50k, 100k and 500k triangles, then an optional 5-minute orbit at
        100k. A frame over 16.7 ms counts as dropped. Copy the JSON or CSV when it finishes. Esc
        stops the run.
      </p>
      <canvas
        ref={canvasRef}
        className="spike-ledger-canvas"
        data-testid="frame-ledger-canvas"
        aria-label="Frame-time preview"
      />
      <p
        className="spike-status-line"
        data-testid="frame-ledger-status"
        data-state={ledger.runState}
      >
        {ledger.status}
      </p>
      <LedgerButtons ledger={ledger} />
      {ledger.copyNote !== null ? (
        <p className="spike-help" data-testid="frame-ledger-copy-note">
          {ledger.copyNote}
        </p>
      ) : null}
      <pre className="spike-json" data-testid="frame-ledger-json">
        {ledger.jsonText}
      </pre>
    </section>
  );
}
