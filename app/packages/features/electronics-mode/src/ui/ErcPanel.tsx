import { useState, type ReactElement } from 'react';
import type { ErcFinding, ErcReport } from '../model/ercEngine';

export type ErcPanelProps = {
  readonly report: ErcReport | null;
  readonly onRunErc: () => void;
  readonly onFocusFinding: (finding: ErcFinding) => void;
};

/** Electrical Rules Check panel with severity filter and clickable sheet/pin jump rows. */
export function ErcPanel(props: ErcPanelProps): ReactElement {
  const [filter, setFilter] = useState<'all' | 'error' | 'warning'>('all');
  const findings = props.report
    ? props.report.findings.filter((f) => filter === 'all' || f.severity === filter)
    : [];

  return (
    <div className="elec-panel__body" data-testid="elec-erc-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">ERC</h2>
        <span className="elec-panel__sub" data-testid="elec-erc-summary">
          {props.report
            ? `${String(props.report.errorCount)} err · ${String(props.report.warningCount)} warn`
            : 'Not run'}
        </span>
      </div>
      <button
        type="button"
        data-testid="elec-erc-run"
        className="elec-btn elec-btn--primary"
        onClick={props.onRunErc}
      >
        Run ERC
      </button>
      <div className="elec-unit-row" role="tablist" aria-label="ERC severity filter">
        {(['all', 'error', 'warning'] as const).map((sev) => (
          <button
            key={sev}
            type="button"
            role="tab"
            aria-selected={filter === sev}
            data-testid={`elec-erc-filter-${sev}`}
            className={`elec-btn elec-btn--sm${filter === sev ? ' elec-btn--on' : ''}`}
            onClick={() => {
              setFilter(sev);
            }}
          >
            {sev === 'all' ? 'All' : sev === 'error' ? 'Errors' : 'Warn'}
          </button>
        ))}
      </div>
      {!props.report ? (
        <p className="elec-hint">
          Run ERC to check unconnected pins, output shorts, missing power flags, duplicate RefDes,
          single-pin nets, and missing values.
        </p>
      ) : findings.length === 0 ? (
        <p className="elec-hint" data-testid="elec-erc-clean">
          No matching ERC findings.
        </p>
      ) : (
        <ul className="elec-net-list" data-testid="elec-erc-list">
          {findings.map((f, idx) => (
            <li key={f.id}>
              <button
                type="button"
                data-testid={`elec-erc-item-${String(idx)}`}
                data-erc-code={f.code}
                className={`elec-erc-row elec-erc-row--${f.severity}`}
                onClick={() => {
                  props.onFocusFinding(f);
                }}
              >
                <span className="elec-erc-row__badge">
                  {f.severity === 'error' ? 'ERR' : 'WARN'} · {f.code}
                </span>
                <span className="elec-erc-row__msg">{f.message}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
