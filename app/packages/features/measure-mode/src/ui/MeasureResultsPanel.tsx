import type { ReactElement } from 'react';
import type { MeasureStore } from '../measureStore';
import { deleteMeasureEntry } from '../measureStore';
import type { MeasureSnap, MeasureUnit } from '../measureTypes';
import { formatMetric, type ResultRow } from './resultFormat';

export type MeasureResultsPanelProps = {
  readonly store: MeasureStore;
  readonly rows: readonly ResultRow[];
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
  readonly onCopy: () => void;
};

/** Right panel: the list of saved measurements with delete and copy. */
export function MeasureResultsPanel(props: MeasureResultsPanelProps): ReactElement {
  const { store, rows, unit, snap } = props;
  return (
    <aside
      className="meas-panel meas-panel--results"
      data-testid="measure-results"
      aria-label="Measurements"
    >
      <div className="meas-panel__hd">
        <h2 className="meas-panel__title">Results</h2>
        <span className="meas-panel__sub">{rows.length} saved</span>
      </div>
      {rows.length === 0 ? (
        <p className="meas-hint">Measurements appear here.</p>
      ) : (
        <ul className="meas-results">
          {rows.map((row) => (
            <li key={row.entry.id} className="meas-result" data-testid="measure-result-row">
              <div className="meas-result__hd">
                <strong>{row.build?.title ?? 'Measurement'}</strong>
                <button
                  type="button"
                  className="meas-icon"
                  aria-label="Delete measurement"
                  data-testid="measure-result-delete"
                  onClick={() => {
                    store.update((s) => deleteMeasureEntry(s, row.entry.id));
                  }}
                >
                  {'\u00d7'}
                </button>
              </div>
              {row.build ? (
                <dl className="meas-metrics">
                  {row.build.metrics.map((m) => (
                    <div key={m.label} className="meas-metric">
                      <dt>{m.label}</dt>
                      <dd data-testid="measure-metric-value">{formatMetric(m, unit, snap)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="meas-hint">
                  These points do not form a shape. Delete and pick again.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-copy"
          disabled={rows.length === 0}
          onClick={props.onCopy}
        >
          Copy
        </button>
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-clear"
          disabled={rows.length === 0}
          onClick={() => {
            store.update((s) => ({ ...s, entries: [], pending: [] }));
          }}
        >
          Clear all
        </button>
      </div>
    </aside>
  );
}
