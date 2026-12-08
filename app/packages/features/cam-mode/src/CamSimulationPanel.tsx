import { useRef, type ReactElement } from 'react';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { StockSimulationResult } from './stockSim';
import './camMode.css';

function SimStatsSummary(props: {
  readonly hasToolpath: boolean;
  readonly simResult: StockSimulationResult | null;
}): ReactElement {
  if (!props.simResult) {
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
      Removed: {props.simResult.removedPct.toFixed(1)}% | Steps: {props.simResult.stepsSimulated} |
      Gouges: {props.simResult.gouges} | Rapids: {props.simResult.rapidCollisions}
    </div>
  );
}

function SimActionsRow(props: {
  readonly playing: boolean;
  readonly hasToolpath: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onTogglePlay: () => void;
  readonly onRunSim: () => void;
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

/** 3D Material-Removal Stock Simulation Player (`C21`, `cam-mode-05-simulation-post`). */
export function CamSimulationPanel(props: {
  readonly progress01: number;
  readonly playing: boolean;
  readonly hasToolpath: boolean;
  readonly busy: boolean;
  readonly simResult: StockSimulationResult | null;
  readonly onScrub: (p01: number) => void;
  readonly onTogglePlay: () => void;
  readonly onRunSim: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const pct = Math.round(props.progress01 * 100);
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
      <SimStatsSummary hasToolpath={props.hasToolpath} simResult={props.simResult} />
      <SimActionsRow
        playing={props.playing}
        hasToolpath={props.hasToolpath}
        busy={props.busy}
        onClose={props.onClose}
        onTogglePlay={props.onTogglePlay}
        onRunSim={props.onRunSim}
      />
    </div>
  );
}
