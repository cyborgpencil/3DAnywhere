import type { Phase0GateReport } from './gates';

export type GateSummaryProps = {
  readonly report: Phase0GateReport | null;
};

export function GateSummary({ report }: GateSummaryProps) {
  if (report === null) {
    return (
      <section className="spike-card">
        <h2>Phase 0 gates</h2>
        <p className="spike-muted">Press &ldquo;Run all&rdquo; to measure all five gates.</p>
      </section>
    );
  }

  return (
    <section className="spike-card" data-testid="spike-gates">
      <div className="spike-card-header">
        <h2>Phase 0 gates</h2>
        <span
          className={report.overallPassed ? 'spike-badge spike-pass' : 'spike-badge spike-fail'}
          data-testid="spike-overall-gate"
        >
          {report.overallPassed ? 'PASS' : 'FAIL'}
        </span>
      </div>
      <div className="spike-gate-list">
        {report.gates.map((gate) => (
          <div key={gate.id} className="spike-gate-row" data-testid={`spike-gate-${gate.id}`}>
            <div>
              <div className="spike-gate-label">{gate.label}</div>
              <div className="spike-muted">
                Actual: {gate.actualText} · Limit: {gate.limitText}
              </div>
            </div>
            <div className={gate.status === 'PASS' ? 'spike-verdict-pass' : 'spike-verdict-fail'}>
              {gate.status}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
