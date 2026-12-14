import { BenchmarkDetails } from './BenchmarkDetails';
import { GateSummary } from './GateSummary';
import { PointerTracePad } from './PointerTracePad';
import { SpikeActions } from './SpikeActions';
import { useSpikeController } from './useSpikeController';
import { FrameLedgerCard } from './FrameLedgerCard';
import { WasmFeatureCard } from './WasmFeatureCard';

export function SpikeApp() {
  const ctrl = useSpikeController();

  return (
    <main className="spike-page">
      <header className="spike-header">
        <h1>3DAnywhere · Phase 0 Spike</h1>
        <p className="spike-status-line" data-testid="spike-status" data-state={ctrl.runState}>
          {ctrl.stageText}
        </p>
      </header>
      <SpikeActions
        running={ctrl.runState === 'running'}
        onRunAll={ctrl.runAll}
        onSendResults={ctrl.sendResults}
        onDownloadJson={ctrl.downloadJson}
        onCopyJson={ctrl.copyJson}
      />
      {ctrl.sendStatus !== null ? (
        <div
          className={`spike-banner spike-banner-${ctrl.sendStatus.tone}`}
          data-testid="spike-send-status"
          role="status"
        >
          {ctrl.sendStatus.message}
        </div>
      ) : null}
      <WasmFeatureCard report={ctrl.wasmFeatures} />
      <FrameLedgerCard />
      <GateSummary report={ctrl.payload.gates} />
      <BenchmarkDetails benchmark={ctrl.benchmark} />
      <PointerTracePad
        events={ctrl.pointerEvents}
        totalRecorded={ctrl.totalPointerEvents}
        onRecordEvent={ctrl.recordPointer}
        onClear={ctrl.clearPointer}
      />
      <section className="spike-card" data-testid="spike-device-info">
        <h2>Device info</h2>
        <dl className="spike-dl">
          {ctrl.deviceRows.map((row) => (
            <div key={row.label} className="spike-dl-row">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="spike-card">
        <h2>Result JSON</h2>
        <pre className="spike-json" data-testid="spike-json">
          {ctrl.jsonText}
        </pre>
      </section>
    </main>
  );
}
