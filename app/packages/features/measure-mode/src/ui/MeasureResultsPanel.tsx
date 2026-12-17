import { useEffect, useState, type ReactElement } from 'react';
import type { PhotoCalibration } from '../../../photo-calibration/src/index';
import type { MeasureHostPorts, NamedParameter, SavedMeasureSet } from '../hostPorts';
import { deleteMeasureEntry, type MeasureStore } from '../measureStore';
import type { MeasurePhoto, MeasureSnap, MeasureUnit } from '../measureTypes';
import { MeasureExportMenu } from './MeasureExportMenu';
import { MeasureSavedSetsSection } from './MeasureSavedSetsSection';
import { formatMetric, type ResultRow } from './resultFormat';

export type MeasureResultsPanelProps = {
  readonly store: MeasureStore;
  readonly rows: readonly ResultRow[];
  readonly photo: MeasurePhoto | null;
  readonly calibration: PhotoCalibration | null;
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
  readonly activeSetId: string | null;
  readonly activeSetName: string;
  readonly ports?: MeasureHostPorts | undefined;
  readonly onCopy: () => void;
  readonly onSendToDraw: () => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function primaryLengthMm(row: ResultRow): number | null {
  const m = row.build?.metrics.find((metric) => metric.kind === 'length');
  return m && Number.isFinite(m.value) && m.value > 0 ? m.value : null;
}

function defaultParamName(row: ResultRow): string {
  const raw = row.entry.text?.trim() || `${row.entry.tool}_${row.entry.id.toString()}`;
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '') || `m_${row.entry.id.toString()}`
  );
}

type ResultRowCardProps = {
  readonly row: ResultRow;
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
  readonly paramName: string;
  readonly hasPorts: boolean;
  readonly onParamNameChange: (val: string) => void;
  readonly onSendToParam: () => void;
  readonly onDelete: () => void;
};

function ResultRowCard(props: ResultRowCardProps): ReactElement {
  const { row, unit, snap, paramName, hasPorts, onParamNameChange, onSendToParam, onDelete } =
    props;
  const lenMm = primaryLengthMm(row);
  return (
    <li className="meas-result" data-testid="measure-result-row">
      <div className="meas-result__hd">
        <strong>{row.build?.title ?? 'Measurement'}</strong>
        <button
          type="button"
          className="meas-icon"
          aria-label="Delete measurement"
          data-testid="measure-result-delete"
          onClick={onDelete}
        >
          {'\u00d7'}
        </button>
      </div>
      {row.entry.text ? (
        <p className="meas-hint" data-testid="measure-result-note">
          {row.entry.text}
        </p>
      ) : null}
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
        <p className="meas-hint">These points do not form a shape. Delete and pick again.</p>
      )}
      {hasPorts && lenMm !== null ? (
        <div className="meas-param-row">
          <input
            type="text"
            aria-label="Parameter name"
            className="meas-input"
            data-testid="measure-param-name"
            value={paramName}
            onChange={(e) => {
              onParamNameChange(e.target.value);
            }}
          />
          <button
            type="button"
            className="meas-btn"
            data-testid="measure-send-param"
            onClick={onSendToParam}
          >
            To Params
          </button>
        </div>
      ) : null}
    </li>
  );
}

function usePortsLists(ports: MeasureHostPorts | undefined) {
  const [savedSets, setSavedSets] = useState<readonly SavedMeasureSet[]>(
    () => ports?.sets.list() ?? [],
  );
  const [params, setParams] = useState<readonly NamedParameter[]>(() => ports?.params.list() ?? []);
  useEffect(() => {
    if (!ports) return;
    setSavedSets(ports.sets.list());
    setParams(ports.params.list());
    const u1 = ports.sets.subscribe(() => {
      setSavedSets(ports.sets.list());
    });
    const u2 = ports.params.subscribe(() => {
      setParams(ports.params.list());
    });
    return () => {
      u1();
      u2();
    };
  }, [ports]);
  return { savedSets, params };
}

function sendRowToParam(
  row: ResultRow,
  customName: string | undefined,
  ports: MeasureHostPorts | undefined,
  onToast: MeasureResultsPanelProps['onToast'],
): void {
  if (!ports) return;
  const valueMm = primaryLengthMm(row);
  if (valueMm === null) {
    onToast('This measurement has no length value.', 'warn');
    return;
  }
  const name = (customName ?? defaultParamName(row)).trim() || 'param';
  ports.params.set(name, valueMm);
  onToast(`Saved parameter ${name} = ${valueMm.toFixed(2)} mm`, 'success');
}

function ResultsActionsFooter(props: {
  readonly rows: readonly ResultRow[];
  readonly photo: MeasurePhoto | null;
  readonly calibration: PhotoCalibration | null;
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
  readonly hasPorts: boolean;
  readonly onCopy: () => void;
  readonly onClear: () => void;
  readonly onSendToDraw: () => void;
  readonly onToast: MeasureResultsPanelProps['onToast'];
}): ReactElement {
  const { rows, photo, calibration, unit, snap, hasPorts, onCopy, onClear, onSendToDraw, onToast } =
    props;
  const empty = rows.length === 0;
  return (
    <>
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-copy"
          disabled={empty}
          onClick={onCopy}
        >
          Copy
        </button>
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-clear"
          disabled={empty}
          onClick={onClear}
        >
          Clear all
        </button>
      </div>
      <div className="meas-actions">
        <MeasureExportMenu
          rows={rows}
          photo={photo}
          calibration={calibration}
          unit={unit}
          snap={snap}
          onToast={onToast}
        />
        {hasPorts ? (
          <button
            type="button"
            className="meas-btn meas-btn--primary"
            data-testid="measure-send-draw"
            disabled={!photo || !calibration}
            onClick={onSendToDraw}
          >
            Send to Draw
          </button>
        ) : null}
      </div>
    </>
  );
}

/** Right panel: measurements, exports, Send to Params / Draw, saved sets, and project params. */
export function MeasureResultsPanel(props: MeasureResultsPanelProps): ReactElement {
  const { store, rows, photo, calibration, unit, snap, ports, onCopy, onSendToDraw, onToast } =
    props;
  const [paramNames, setParamNames] = useState<Readonly<Record<number, string>>>({});
  const { savedSets, params } = usePortsLists(ports);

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
            <ResultRowCard
              key={row.entry.id}
              row={row}
              unit={unit}
              snap={snap}
              paramName={paramNames[row.entry.id] ?? defaultParamName(row)}
              hasPorts={Boolean(ports)}
              onParamNameChange={(v) => {
                setParamNames((prev) => ({ ...prev, [row.entry.id]: v }));
              }}
              onSendToParam={() => {
                sendRowToParam(row, paramNames[row.entry.id], ports, onToast);
              }}
              onDelete={() => {
                store.update((s) => deleteMeasureEntry(s, row.entry.id));
              }}
            />
          ))}
        </ul>
      )}
      <ResultsActionsFooter
        rows={rows}
        photo={photo}
        calibration={calibration}
        unit={unit}
        snap={snap}
        hasPorts={Boolean(ports)}
        onCopy={onCopy}
        onClear={() => {
          store.update((s) => ({ ...s, entries: [], pending: [] }));
        }}
        onSendToDraw={onSendToDraw}
        onToast={onToast}
      />
      {ports ? (
        <MeasureSavedSetsSection {...props} savedSets={savedSets} params={params} ports={ports} />
      ) : null}
    </aside>
  );
}
