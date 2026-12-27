import type { ReactElement } from 'react';
import type {
  ScanExportFormat,
  ScanExportResolution,
  ScanExportUnits,
  ScanValidateChromeProps,
  ScanValidateExportTab,
  ScanValidationChecklistSummary,
} from '../scanValidationTypes';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';
import './scanPanels.css';

const TABS: readonly { readonly id: ScanValidateExportTab; readonly label: string }[] = [
  { id: 'check', label: 'Check' },
  { id: 'history', label: 'History' },
  { id: 'export', label: 'Export' },
];

const FORMATS: readonly { readonly id: ScanExportFormat; readonly label: string }[] = [
  { id: '3mf', label: '3MF' },
  { id: 'stl', label: 'STL' },
  { id: 'step', label: 'STEP' },
];

const UNITS: readonly { readonly id: ScanExportUnits; readonly label: string }[] = [
  { id: 'mm', label: 'mm' },
  { id: 'in', label: 'in' },
];

const RESOLUTIONS: readonly { readonly id: ScanExportResolution; readonly label: string }[] = [
  { id: 'draft', label: 'Draft' },
  { id: 'standard', label: 'Std' },
  { id: 'fine', label: 'Fine' },
];

function CheckBadge(props: {
  readonly testId: string;
  readonly label: string;
  readonly ok: boolean;
  readonly detail: string;
}): ReactElement {
  return (
    <div
      data-testid={props.testId}
      className={props.ok ? 'scan-panel__badge' : 'scan-panel__warn'}
      style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}
    >
      <span>{props.label}</span>
      <strong>{props.detail}</strong>
    </div>
  );
}

function CheckSummaryList(props: {
  readonly summary: ScanValidationChecklistSummary;
  readonly activeIssueId: string | null;
  readonly onZoomToIssue: ScanValidateChromeProps['onZoomToIssue'];
}): ReactElement {
  const s = props.summary;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <CheckBadge
        testId="scan-val-closed"
        label="Closed (watertight)"
        ok={s.closed}
        detail={s.closed ? 'PASS' : 'FAIL'}
      />
      <CheckBadge
        testId="scan-val-manifold"
        label="Manifold"
        ok={s.manifold}
        detail={s.manifold ? 'PASS' : 'FAIL'}
      />
      <CheckBadge
        testId="scan-val-oriented"
        label="Consistent orientation"
        ok={s.consistentlyOriented}
        detail={s.consistentlyOriented ? 'PASS' : 'FAIL'}
      />
      <CheckBadge
        testId="scan-val-bodies"
        label="Body count"
        ok={s.bodyCountOk}
        detail={`${String(s.bodyCount)} / ${String(s.expectedBodyCount)}`}
      />
      <div
        data-testid="scan-val-step-msg"
        className={s.stepExportKind === 'brep' ? 'scan-panel__badge' : 'scan-panel__warn'}
        style={{ fontSize: '11px' }}
      >
        {s.stepMessage}
      </div>
      {s.issues.slice(0, 6).map((issue) => (
        <button
          key={issue.id}
          type="button"
          data-testid={`scan-val-issue-${issue.kind}`}
          className={
            props.activeIssueId === issue.id
              ? 'scan-panel__btn scan-panel__btn--primary'
              : 'scan-panel__btn'
          }
          style={{
            justifyContent: 'space-between',
            textAlign: 'left',
            fontSize: '11px',
            padding: '4px 8px',
            gap: '8px',
          }}
          onClick={() => {
            props.onZoomToIssue(issue);
          }}
        >
          <span>{issue.message}</span>
          <span>{issue.focusPointMm ? 'Zoom' : ''}</span>
        </button>
      ))}
    </div>
  );
}

function CheckTabBody(props: ScanValidateChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Expected bodies</span>
        <ScanDraftNumberInput
          testId="scan-val-expected-bodies"
          ariaLabel="Expected finished body count"
          value={props.expectedBodyCount}
          min={1}
          max={64}
          step={1}
          onCommit={props.onChangeExpectedBodyCount}
        />
      </div>
      {props.summary ? (
        <CheckSummaryList
          summary={props.summary}
          activeIssueId={props.activeIssueId}
          onZoomToIssue={props.onZoomToIssue}
        />
      ) : (
        <div className="scan-panel__hint">Run Recheck to validate finished part bodies.</div>
      )}
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-val-recheck"
          onClick={props.onRecheck}
        >
          Recheck
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-val-to-export"
          onClick={() => {
            props.onChangeTab('export');
          }}
        >
          Export…
        </button>
      </div>
    </>
  );
}

function HistoryList(props: {
  readonly entries: ScanValidateChromeProps['historyEntries'];
  readonly onEditParam: ScanValidateChromeProps['onEditHistoryParam'];
}): ReactElement {
  if (props.entries.length === 0) {
    return (
      <div className="scan-panel__hint" data-testid="scan-val-history-empty">
        No linked Scan RE or Parts features yet.
      </div>
    );
  }
  return (
    <div
      data-testid="scan-val-history-list"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '5px',
        maxHeight: '220px',
        overflowY: 'auto',
      }}
    >
      {props.entries.map((entry) => (
        <div
          key={entry.id}
          data-testid={`scan-val-history-row-${entry.id}`}
          style={{
            border: '1px solid var(--border-subtle, #363c44)',
            borderRadius: '6px',
            padding: '5px 7px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            fontSize: '11px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <strong>{entry.name}</strong>
            <span>{entry.source === 'scan-re' ? 'Scan RE' : 'Parts'}</span>
          </div>
          {entry.paramKey && entry.paramValue !== undefined ? (
            <div className="scan-panel__row">
              <span>
                {entry.paramLabel ?? entry.paramKey} ({entry.paramUnit ?? 'mm'})
              </span>
              <ScanDraftNumberInput
                testId={`scan-val-history-param-${entry.id}`}
                ariaLabel={`${entry.name} ${entry.paramLabel ?? entry.paramKey}`}
                value={entry.paramValue}
                min={entry.paramMin ?? -500}
                max={entry.paramMax ?? 500}
                onCommit={(val) => {
                  props.onEditParam(entry, val);
                }}
              />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function HistoryTabBody(props: ScanValidateChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-val-history-toggle"
          onClick={props.onToggleHistoryExpanded}
        >
          {props.historyExpanded
            ? `Hide history (${String(props.historyEntries.length)})`
            : `Show history (${String(props.historyEntries.length)})`}
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-val-rebuild"
          onClick={props.onRebuildHistory}
        >
          Rebuild
        </button>
      </div>
      {props.lastRebuildNote ? (
        <div className="scan-panel__badge" data-testid="scan-val-rebuild-note">
          {props.lastRebuildNote}
        </div>
      ) : null}
      {props.historyExpanded ? (
        <HistoryList entries={props.historyEntries} onEditParam={props.onEditHistoryParam} />
      ) : null}
    </>
  );
}

function ExportSegRow<T extends string>(props: {
  readonly label: string;
  readonly options: readonly { readonly id: T; readonly label: string }[];
  readonly value: T;
  readonly testPrefix: string;
  readonly onSelect: (next: T) => void;
}): ReactElement {
  return (
    <div className="scan-panel__row">
      <span>{props.label}</span>
      <div className="scan-panel__seg">
        {props.options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            data-testid={`${props.testPrefix}-${opt.id}`}
            className={
              props.value === opt.id
                ? 'scan-panel__btn scan-panel__btn--primary'
                : 'scan-panel__btn'
            }
            aria-pressed={props.value === opt.id}
            onClick={() => {
              props.onSelect(opt.id);
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const LAYOUT_OPTIONS = [
  { id: 'on', label: 'Lay flat' },
  { id: 'off', label: 'Assembly' },
] as const;

const SCOPE_OPTIONS = [
  { id: 'on', label: 'Part only' },
  { id: 'off', label: '+Scans' },
] as const;

function ExportOptionRows(props: {
  readonly options: ScanValidateChromeProps['exportOptions'];
  readonly onPatch: (patch: Partial<ScanValidateChromeProps['exportOptions']>) => void;
}): ReactElement {
  const o = props.options;
  return (
    <>
      <ExportSegRow
        label="Format"
        options={FORMATS}
        value={o.format}
        testPrefix="scan-exp-fmt"
        onSelect={(format) => {
          props.onPatch({ format });
        }}
      />
      <ExportSegRow
        label="Units"
        options={UNITS}
        value={o.units}
        testPrefix="scan-exp-unit"
        onSelect={(units) => {
          props.onPatch({ units });
        }}
      />
      <ExportSegRow
        label="Res"
        options={RESOLUTIONS}
        value={o.resolution}
        testPrefix="scan-exp-res"
        onSelect={(resolution) => {
          props.onPatch({ resolution });
        }}
      />
      {o.format !== 'step' ? (
        <ExportSegRow
          label="Layout"
          options={LAYOUT_OPTIONS}
          value={o.layFlat ? 'on' : 'off'}
          testPrefix="scan-exp-layflat"
          onSelect={(v) => {
            props.onPatch({ layFlat: v === 'on' });
          }}
        />
      ) : null}
      <ExportSegRow
        label="Scope"
        options={SCOPE_OPTIONS}
        value={o.finishedPartOnly ? 'on' : 'off'}
        testPrefix="scan-exp-partonly"
        onSelect={(v) => {
          props.onPatch({ finishedPartOnly: v === 'on' });
        }}
      />
    </>
  );
}

function ExportTabBody(props: ScanValidateChromeProps): ReactElement {
  const o = props.exportOptions;
  const stepWarn =
    o.format === 'step' && props.summary && props.summary.stepExportKind !== 'brep'
      ? props.summary.stepMessage
      : null;
  return (
    <>
      <ExportOptionRows
        options={o}
        onPatch={(patch) => {
          props.onChangeExportOptions({ ...o, ...patch });
        }}
      />
      {stepWarn ? (
        <div className="scan-panel__warn" data-testid="scan-exp-step-warn">
          {stepWarn}
        </div>
      ) : null}
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-exp-download"
          disabled={props.exporting}
          onClick={props.onDownloadExport}
        >
          {props.exporting ? 'Exporting…' : 'Download'}
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-exp-share"
          disabled={props.exporting}
          onClick={props.onShareExport}
        >
          Share…
        </button>
      </div>
    </>
  );
}

/**
 * Scan Mode Phase 5 Validation, Linked Parametric History & CAD/Print Export panel (F6.3, F6.4).
 * Crease-safe (< 376 px) with >= 44 px touch targets on inner screens via `scanPanels.css`.
 */
export function ScanValidateExportPanel(props: ScanValidateChromeProps): ReactElement {
  return (
    <section
      className="scan-panel"
      data-testid="scan-validate-panel"
      aria-label="Scan validate and export"
    >
      <header className="scan-panel__hd">
        <span>Scan · Validate</span>
        <span className="scan-panel__tag">F6.3 / F6.4</span>
      </header>
      <div className="scan-panel__seg" role="tablist" aria-label="Validate and export tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={props.tab === t.id}
            data-testid={`scan-val-tab-${t.id}`}
            className={
              props.tab === t.id ? 'scan-panel__btn scan-panel__btn--primary' : 'scan-panel__btn'
            }
            onClick={() => {
              props.onChangeTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {props.tab === 'check' ? (
        <CheckTabBody {...props} />
      ) : props.tab === 'history' ? (
        <HistoryTabBody {...props} />
      ) : (
        <ExportTabBody {...props} />
      )}
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-val-undo"
          disabled={!props.canUndo}
          onClick={props.onUndo}
        >
          Undo
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-val-redo"
          disabled={!props.canRedo}
          onClick={props.onRedo}
        >
          Redo
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-val-parts"
          onClick={props.onOpenInParts}
        >
          Parts
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-val-close"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>
    </section>
  );
}
