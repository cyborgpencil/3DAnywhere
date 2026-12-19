import { useRef, type ReactElement } from 'react';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { CamSimWarning, StockSimulationResult } from './stockSim';
import { CamSimSpeedControl } from './CamSimSpeedControl';
import { SIM_SPEED_DEFAULT } from './camSimPlayback';
import './camMode.css';

function SimStatsSummary(props: {
  readonly hasToolpath: boolean;
  readonly simResult: StockSimulationResult | null;
}): ReactElement {
  const { simResult } = props;
  if (!simResult) {
    return (
      <div className="cam-summary" data-testid="cam-sim-stats">
        {props.hasToolpath
          ? 'Click Simulate or drag slider to preview stock cut'
          : 'Generate a roughing, finishing, or drilling toolpath first'}
      </div>
    );
  }
  return (
    <div className="cam-summary" data-testid="cam-sim-stats">
      Removed: {simResult.removedPct.toFixed(1)}% | Steps: {simResult.stepsSimulated} | Gouges:{' '}
      {simResult.gouges} | Rapids: {simResult.rapidCollisions} | Grid: {simResult.heightfield.nx}x
      {simResult.heightfield.ny}
      {simResult.downsampled ? ' (capped)' : ''}
    </div>
  );
}

function SimWarningsList(props: {
  readonly warnings: readonly CamSimWarning[];
}): ReactElement | null {
  if (props.warnings.length === 0) return null;
  return (
    <div className="cam-warn-bar" data-testid="cam-sim-warnings">
      {props.warnings.slice(0, 4).map((w, idx) => (
        <div key={`${w.kind}-${String(w.segmentIndex)}-${String(idx)}`}>
          [{w.kind}] {w.message}
        </div>
      ))}
    </div>
  );
}

function SimActionsRow(props: {
  readonly playing: boolean;
  readonly hasToolpath: boolean;
  readonly hasNc: boolean;
  readonly hasSimResult: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onTogglePlay: () => void;
  readonly onRunSim: () => void;
  readonly onRunSimNc?: (() => void) | undefined;
  readonly onCleanView?: (() => void) | undefined;
}): ReactElement {
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-testid="cam-sim-close"
        onPointerDown={(e) => {
          e.preventDefault();
        }}
        onClick={props.onClose}
      >
        Close
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        data-testid="cam-sim-play"
        disabled={!props.hasToolpath}
        onPointerDown={(e) => {
          e.preventDefault();
        }}
        onClick={props.onTogglePlay}
      >
        {props.playing ? 'Pause' : 'Play'}
      </button>
      {props.onCleanView ? (
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-sim-clean-view"
          disabled={!props.hasSimResult}
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={props.onCleanView}
        >
          Clean View
        </button>
      ) : null}
      {props.onRunSimNc ? (
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-sim-nc-btn"
          disabled={!props.hasNc || props.busy}
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={props.onRunSimNc}
        >
          Sim .nc
        </button>
      ) : null}
      <button
        type="button"
        className="dlg-btn dlg-btn--ok"
        data-testid="cam-sim-run-btn"
        disabled={!props.hasToolpath || props.busy}
        onPointerDown={(e) => {
          e.preventDefault();
        }}
        onClick={props.onRunSim}
      >
        {props.busy ? 'Running…' : 'Simulate'}
      </button>
    </div>
  );
}

function SimMillHeadToggleRow(props: {
  readonly showHead: boolean;
  readonly onToggle: (show: boolean) => void;
}): ReactElement {
  return (
    <label className="dlg-row cam-sim-toggle-row">
      <span className="cam-check">
        <input
          type="checkbox"
          data-testid="cam-sim-show-mill-head"
          checked={props.showHead}
          onChange={(e) => {
            props.onToggle(e.target.checked);
          }}
        />
        <span>Show mill head &amp; holder</span>
      </span>
      {!props.showHead ? (
        <span className="cam-sim-bit-badge" data-testid="cam-sim-bit-only-badge">
          Bit only
        </span>
      ) : null}
    </label>
  );
}

/** 3D Material-Removal Stock Simulation Player (`C21`, `cam-mode-05`, `cam-v2-01`). */
export function CamSimulationPanel(props: {
  readonly progress01: number;
  readonly playing: boolean;
  readonly hasToolpath: boolean;
  readonly hasNc?: boolean | undefined;
  readonly busy: boolean;
  readonly simResult: StockSimulationResult | null;
  readonly onScrub: (p01: number) => void;
  readonly onTogglePlay: () => void;
  readonly onRunSim: () => void;
  readonly onRunSimNc?: (() => void) | undefined;
  readonly onCleanView?: (() => void) | undefined;
  readonly speed?: number | undefined;
  readonly onChangeSpeed?: ((speed: number) => void) | undefined;
  readonly showMillHeadAndHolder?: boolean | undefined;
  readonly onToggleShowMillHead?: ((show: boolean) => void) | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const pct = Math.round(props.progress01 * 100);
  const showHead = props.showMillHeadAndHolder !== false;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="3D Stock Simulation"
      className="dlg-card cam-card"
      data-testid="cam-sim-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, !props.hasToolpath || props.busy, props.onRunSim);
      }}
    >
      <div className="dlg-row">
        <span className="dlg-row__label">Progress ({pct}%)</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          data-testid="cam-sim-scrub"
          value={pct}
          disabled={!props.hasToolpath}
          onChange={(e) => {
            props.onScrub(Number(e.target.value) / 100);
          }}
        />
      </div>
      {props.onChangeSpeed ? (
        <CamSimSpeedControl
          speed={props.speed ?? SIM_SPEED_DEFAULT}
          onChange={props.onChangeSpeed}
          testIdPrefix="cam-sim"
        />
      ) : null}
      {props.onToggleShowMillHead ? (
        <SimMillHeadToggleRow showHead={showHead} onToggle={props.onToggleShowMillHead} />
      ) : null}
      <SimStatsSummary hasToolpath={props.hasToolpath} simResult={props.simResult} />
      <SimWarningsList warnings={props.simResult?.warnings ?? []} />
      <SimActionsRow
        playing={props.playing}
        hasToolpath={props.hasToolpath}
        hasNc={Boolean(props.hasNc)}
        hasSimResult={Boolean(props.simResult)}
        busy={props.busy}
        onClose={props.onClose}
        onTogglePlay={props.onTogglePlay}
        onRunSim={props.onRunSim}
        onRunSimNc={props.onRunSimNc}
        onCleanView={props.onCleanView}
      />
    </div>
  );
}
