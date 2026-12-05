import { useRef, type ReactElement } from 'react';
import { DialogSegmentedRow, UiIcon, useDialogAutoFocus } from '@3da/ui';
import {
  CNC_SIM_MAX_LISTED_FLAGS,
  formatCutTimeLabel,
  type CncSimState,
  type CncSimulationAnalysis,
  type SimRunFlag,
} from './cncSimulation';
import type { SimShowMode } from './useCncSimulation';
import './cnc-simulation.css';

export type CncSimulationPanelProps = {
  readonly fileName: string;
  readonly loading: boolean;
  readonly progress: number;
  readonly error: string | null;
  readonly analysis: CncSimulationAnalysis | null;
  readonly simState: CncSimState | null;
  readonly showMode: SimShowMode;
  readonly onShowModeChange: (mode: SimShowMode) => void;
  readonly onJumpToMove: (moveIndex: number) => void;
  readonly onBack: () => void;
  readonly onExport: () => void;
};

function formatLineRange(firstLine: number, lastLine: number): string {
  if (firstLine === lastLine) return `Line ${String(firstLine)}`;
  return `Lines ${String(firstLine)}–${String(lastLine)}`;
}

function formatFlagLineText(flag: SimRunFlag): string {
  const prefix = formatLineRange(flag.firstLine, flag.lastLine);
  if (flag.kind === 'below-bottom') {
    return `${prefix} · through cut, ${flag.worstValue.toFixed(2)} mm into the spoilboard`;
  }
  return `${prefix} · rapid move inside material`;
}

function FlagListRows(props: {
  readonly flags: readonly SimRunFlag[];
  readonly kind: SimRunFlag['kind'];
  readonly onJump: (moveIndex: number) => void;
}): ReactElement {
  return (
    <>
      {props.flags.map((flag, idx) => {
        if (flag.kind !== props.kind) return null;
        const toneClass =
          flag.severity === 'warning'
            ? 'machine-sim__flag-btn--warn'
            : 'machine-sim__flag-btn--note';
        return (
          <button
            key={`sim-flag-${String(idx)}`}
            type="button"
            className={`machine-sim__flag-btn ${toneClass}`}
            data-testid={`machine-sim-flag-${String(idx)}`}
            data-tooltip="Jump to the start of this run"
            onClick={() => {
              props.onJump(flag.moveIndex);
            }}
          >
            {formatFlagLineText(flag)}
          </button>
        );
      })}
    </>
  );
}

function SimulationChecksRows(props: {
  readonly analysis: CncSimulationAnalysis;
  readonly listedFlags: readonly SimRunFlag[];
  readonly onJumpToMove: (moveIndex: number) => void;
}): ReactElement {
  const { analysis, listedFlags, onJumpToMove } = props;
  const bottomClass =
    analysis.belowBottomCount === 0
      ? 'machine-sim__status--ok'
      : analysis.belowBottomSeverity === 'warning'
        ? 'machine-sim__status--warn'
        : 'machine-sim__status--note';
  const rapidClass =
    analysis.rapidInMaterialCount === 0 ? 'machine-sim__status--ok' : 'machine-sim__status--warn';
  const extraCount = Math.max(0, analysis.flags.length - CNC_SIM_MAX_LISTED_FLAGS);

  return (
    <>
      <div className={`dlg-row ${bottomClass}`}>
        <span>Cut below stock bottom</span>
        <span data-testid="machine-sim-checks-bottom">
          {analysis.belowBottomCount === 0
            ? '✓ none'
            : `⚠ ${analysis.belowBottomSeverity ?? 'note'} · ${analysis.deepestBelowMm.toFixed(2)} mm`}
        </span>
      </div>
      <FlagListRows flags={listedFlags} kind="below-bottom" onJump={onJumpToMove} />
      <div className={`dlg-row ${rapidClass}`}>
        <span>Rapid inside material</span>
        <span data-testid="machine-sim-checks-rapid">
          {analysis.rapidInMaterialCount === 0
            ? '✓ none'
            : `⚠ ${String(analysis.rapidInMaterialCount)} ${analysis.rapidInMaterialCount === 1 ? 'run' : 'runs'}`}
        </span>
      </div>
      <FlagListRows flags={listedFlags} kind="rapid-in-material" onJump={onJumpToMove} />
      {extraCount > 0 ? (
        <div className="machine-sim__more" data-testid="machine-sim-flags-more">
          +{String(extraCount)} more
        </div>
      ) : null}
    </>
  );
}

function SimulationPanelBody(props: {
  readonly loading: boolean;
  readonly progress: number;
  readonly error: string | null;
  readonly analysis: CncSimulationAnalysis | null;
  readonly removedRounded: number;
  readonly listedFlags: readonly SimRunFlag[];
  readonly onJumpToMove: (moveIndex: number) => void;
}): ReactElement | null {
  const { loading, progress, error, analysis, removedRounded, listedFlags, onJumpToMove } = props;
  if (error) {
    return (
      <div className="machine-sim__info machine-sim__info--error" data-testid="machine-sim-error">
        {error}
      </div>
    );
  }
  if (loading) {
    const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
    return (
      <div className="machine-sim__info">
        <div data-testid="machine-sim-loading">Reading the file...</div>
        <div
          className="machine-sim__progress"
          role="progressbar"
          aria-label="Reading G-code"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clampedProgress}
          data-testid="machine-sim-progress"
        >
          <div
            className="machine-sim__progress-fill"
            style={{ width: `${String(clampedProgress)}%` }}
          />
        </div>
      </div>
    );
  }
  if (analysis?.tooLong) {
    return (
      <div className="machine-sim__warn-box" data-testid="machine-sim-too-long">
        G-code too long to simulate
      </div>
    );
  }
  if (!analysis) return null;
  const skipped = analysis.parsed.skippedLines;
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Material removed</span>
        <span
          className="machine-sim__val"
          data-testid="machine-sim-removed"
          data-removed-mm3={String(removedRounded)}
        >
          {removedRounded.toLocaleString('en-US')} mm³
        </span>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Cut time</span>
        <span className="machine-sim__val" data-testid="machine-sim-cut-time">
          {formatCutTimeLabel(analysis.totalCutTimeSec)}
        </span>
      </div>
      <SimulationChecksRows
        analysis={analysis}
        listedFlags={listedFlags}
        onJumpToMove={onJumpToMove}
      />
      {skipped > 0 ? (
        <div className="machine-sim__note-box" data-testid="machine-sim-skipped">
          {String(skipped)} {skipped === 1 ? 'arc line' : 'arc lines'} (G2/G3) skipped
        </div>
      ) : null}
    </>
  );
}

function SimulationPanelActions(props: {
  readonly onBack: () => void;
  readonly onExport: () => void;
}): ReactElement {
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-tooltip="Back (Esc)"
        data-testid="machine-sim-back"
        onClick={props.onBack}
      >
        <span>Back</span>
      </button>
      <button
        type="button"
        className="dlg-btn dlg-btn--ok dlg-btn--ok-glow"
        data-tooltip="Export .nc file"
        data-testid="machine-sim-export"
        onClick={props.onExport}
      >
        <UiIcon name="check" size={14} strokeWidth={2.5} />
        <span>Export</span>
      </button>
    </div>
  );
}

/** 2.5D CNC simulation status and checks panel matching frame svg-out-06. */
export function CncSimulationPanel(props: CncSimulationPanelProps): ReactElement {
  const {
    fileName,
    loading,
    progress,
    error,
    analysis,
    simState,
    showMode,
    onShowModeChange,
    onJumpToMove,
  } = props;
  const panelRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(panelRef, {
    initialFocusRef: panelRef,
    trapFocus: false,
    onEscape: props.onBack,
  });

  const removedRounded = Math.round(simState?.removedVolumeMm3 ?? 0);
  const listedFlags = analysis ? analysis.flags.slice(0, CNC_SIM_MAX_LISTED_FLAGS) : [];

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="2.5D simulation"
      className="machine-dlg machine-sim-panel"
      data-testid="machine-sim-panel"
      data-removed-mm3={String(removedRounded)}
    >
      <div className="machine-dlg__hd">
        <h2 className="machine-dlg__title">2.5D simulation</h2>
        <span className="machine-dlg__sub">{fileName} · Carvera Air</span>
      </div>
      <SimulationPanelBody
        loading={loading}
        progress={progress}
        error={error}
        analysis={analysis}
        removedRounded={removedRounded}
        listedFlags={listedFlags}
        onJumpToMove={onJumpToMove}
      />
      <DialogSegmentedRow
        label="Show"
        testId="machine-sim-show-row"
        selectedValue={showMode}
        options={[
          { value: 'stock', label: 'Stock', testId: 'machine-sim-show-stock' },
          { value: 'paths', label: 'Paths', testId: 'machine-sim-show-paths' },
          { value: 'both', label: 'Both', testId: 'machine-sim-show-both' },
        ]}
        onSelect={(val) => {
          onShowModeChange(val as SimShowMode);
        }}
      />
      <SimulationPanelActions onBack={props.onBack} onExport={props.onExport} />
    </section>
  );
}
