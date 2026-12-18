import { useRef, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { DialogSegmentedRow, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import { CARVERA_AIR_4AXIS_MM, type CamRotaryToolpathResult } from './cam4Axis';
import type { CylinderSimulationResult } from './camCylinderSim';
import { CamSimSpeedControl } from './CamSimSpeedControl';
import { SIM_SPEED_DEFAULT } from './camSimPlayback';
import './camMode.css';

const ROTARY_MODES = [
  { value: '3plus1', label: '3+1 Index', testId: 'cam-4axis-mode-3plus1' },
  { value: 'wrap-g93', label: 'Wrap G93', testId: 'cam-4axis-mode-wrap' },
] as const;

const PASS_KINDS = [
  { value: 'rough', label: 'Rough', testId: 'cam-4axis-pass-rough' },
  { value: 'finish', label: 'Finish', testId: 'cam-4axis-pass-finish' },
] as const;

export type Cam4AxisDraft = {
  readonly mode: '3plus1' | 'wrap-g93';
  readonly passKind?: 'rough' | 'finish' | undefined;
  readonly toolId: string;
  readonly diameterMm: number;
  readonly lengthMm: number;
  readonly chuckKeepOutMm: number;
  readonly tailstockEnabled: boolean;
  readonly tailstockKeepOutMm: number;
  readonly squareStock?: boolean | undefined;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm?: number | undefined;
  readonly shrinkA: boolean;
};

function RotaryNumField(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly onChange: (v: number) => void;
}): ReactElement {
  return (
    <label className="cam-fixed-cell">
      <span>{props.label}</span>
      <input
        type="number"
        min={props.min}
        max={props.max}
        step={props.step}
        className="cam-inp cam-inp--sm"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n >= props.min && n <= props.max) props.onChange(n);
        }}
      />
    </label>
  );
}

function RotaryKeepOutCheckboxes(props: {
  readonly draft: Cam4AxisDraft;
  readonly onChange: (patch: Partial<Cam4AxisDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <div className="cam-inline-pair">
      <label className="cam-check">
        <input
          type="checkbox"
          data-testid="cam-4axis-square-stock"
          checked={Boolean(draft.squareStock)}
          onChange={(e) => {
            onChange({ squareStock: e.target.checked });
          }}
        />
        Square blank
      </label>
      <label className="cam-check">
        <input
          type="checkbox"
          data-testid="cam-4axis-tailstock"
          checked={draft.tailstockEnabled}
          onChange={(e) => {
            onChange({ tailstockEnabled: e.target.checked });
          }}
        />
        Tailstock ({draft.tailstockKeepOutMm} mm)
      </label>
      <label className="cam-check">
        <input
          type="checkbox"
          data-testid="cam-4axis-shrink-a"
          checked={draft.shrinkA}
          onChange={(e) => {
            onChange({ shrinkA: e.target.checked });
          }}
        />
        G92.4 A0 S0
      </label>
    </div>
  );
}

function RotaryStockSizeGrid(props: {
  readonly draft: Cam4AxisDraft;
  readonly onChange: (patch: Partial<Cam4AxisDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <RotaryNumField
        label="Ø Dia mm"
        testId="cam-4axis-dia"
        value={draft.diameterMm}
        min={10}
        max={CARVERA_AIR_4AXIS_MM.maxDiameterMm}
        step={2}
        onChange={(v) => {
          onChange({ diameterMm: v });
        }}
      />
      <RotaryNumField
        label="Length mm"
        testId="cam-4axis-len"
        value={draft.lengthMm}
        min={20}
        max={CARVERA_AIR_4AXIS_MM.maxLengthMm}
        step={5}
        onChange={(v) => {
          onChange({ lengthMm: v });
        }}
      />
      <RotaryNumField
        label="Chuck keep"
        testId="cam-4axis-chuck"
        value={draft.chuckKeepOutMm}
        min={0}
        max={60}
        step={1}
        onChange={(v) => {
          onChange({ chuckKeepOutMm: v });
        }}
      />
      <RotaryNumField
        label="Stepover mm"
        testId="cam-4axis-stepover"
        value={draft.stepoverMm}
        min={0.3}
        max={20}
        step={0.1}
        onChange={(v) => {
          onChange({ stepoverMm: v });
        }}
      />
      <RotaryNumField
        label="Stepdown mm"
        testId="cam-4axis-stepdown"
        value={draft.stepdownMm}
        min={0.3}
        max={10}
        step={0.2}
        onChange={(v) => {
          onChange({ stepdownMm: v });
        }}
      />
    </div>
  );
}

function RotaryConfigFields(props: {
  readonly draft: Cam4AxisDraft;
  readonly tools: readonly CamTool[];
  readonly onChange: (patch: Partial<Cam4AxisDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Cutter</span>
        <select
          className="cam-sel"
          data-testid="cam-4axis-tool"
          value={draft.toolId}
          onChange={(e) => {
            onChange({ toolId: e.target.value });
          }}
        >
          {props.tools.map((t) => (
            <option key={t.id} value={t.id}>
              T{t.toolNumber} {t.name}
            </option>
          ))}
        </select>
      </div>
      <RotaryStockSizeGrid draft={draft} onChange={onChange} />
      <RotaryKeepOutCheckboxes draft={draft} onChange={onChange} />
    </>
  );
}

function RotaryStatusBanners(props: {
  readonly result: CamRotaryToolpathResult | null;
  readonly cylSimResult: CylinderSimulationResult | null;
}): ReactElement {
  return (
    <>
      {props.result ? (
        <div className="cam-summary" data-testid="cam-4axis-summary">
          {props.result.segments.length} segs | {props.result.cutLengthMm.toFixed(0)} mm |{' '}
          {props.result.collisions.length} keep-out warn(s)
        </div>
      ) : null}
      {props.cylSimResult ? (
        <div className="cam-summary" data-testid="cam-4axis-sim-stats">
          Cyl R({props.cylSimResult.nTheta}×{props.cylSimResult.nX}) | Removed:{' '}
          {props.cylSimResult.removedPct.toFixed(1)}%
        </div>
      ) : null}
    </>
  );
}

/** Cylinder simulation progress slider plus the shared speed control. */
function RotarySimPlayback(props: {
  readonly progress01: number;
  readonly speed: number;
  readonly disabled: boolean;
  readonly onScrub: (p01: number) => void;
  readonly onChangeSpeed: (speed: number) => void;
}): ReactElement {
  const pct = Math.round(props.progress01 * 100);
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Progress ({pct}%)</span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          data-testid="cam-4axis-scrub"
          value={pct}
          disabled={props.disabled}
          onChange={(e) => {
            props.onScrub(Number(e.target.value) / 100);
          }}
        />
      </div>
      <CamSimSpeedControl
        speed={props.speed}
        onChange={props.onChangeSpeed}
        testIdPrefix="cam-4axis"
      />
    </>
  );
}

function RotaryActionsRow(props: {
  readonly busy: boolean;
  readonly hasResult: boolean;
  readonly playing: boolean;
  readonly onTogglePlay?: (() => void) | undefined;
  readonly onRunCylinderSim: () => void;
  readonly onGenerate: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-testid="cam-4axis-close"
        onClick={props.onClose}
      >
        Close
      </button>
      {props.onTogglePlay ? (
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-4axis-play"
          disabled={!props.hasResult}
          onClick={props.onTogglePlay}
        >
          {props.playing ? 'Pause' : 'Play'}
        </button>
      ) : null}
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        data-testid="cam-4axis-sim-btn"
        disabled={props.busy || !props.hasResult}
        onClick={props.onRunCylinderSim}
      >
        Sim Cyl
      </button>
      <button
        type="button"
        className="dlg-btn dlg-btn--ok"
        data-testid="cam-4axis-generate-btn"
        disabled={props.busy}
        onClick={props.onGenerate}
      >
        {props.busy ? 'Working…' : 'Generate'}
      </button>
    </div>
  );
}

/** 4th-Axis Rotary & Cylindrical Stock Sim panel (`cam-v3-02`, `cam-v3-04`). */
export function Cam4AxisPanel(props: {
  readonly draft: Cam4AxisDraft;
  readonly tools: readonly CamTool[];
  readonly busy: boolean;
  readonly result: CamRotaryToolpathResult | null;
  readonly cylSimResult: CylinderSimulationResult | null;
  readonly onChange: (patch: Partial<Cam4AxisDraft>) => void;
  readonly onGenerate: () => void;
  readonly onRunCylinderSim: () => void;
  readonly progress01?: number | undefined;
  readonly playing?: boolean | undefined;
  readonly speed?: number | undefined;
  readonly onScrub?: ((p01: number) => void) | undefined;
  readonly onTogglePlay?: (() => void) | undefined;
  readonly onChangeSpeed?: ((speed: number) => void) | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="4th-Axis Rotary"
      className="dlg-card cam-card cam-card--v1"
      data-testid="cam-4axis-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, props.busy, props.onGenerate);
      }}
    >
      <div className="cam-sec-hdr">
        <span>4th-Axis Rotary</span>
        <span className="cam-tag">Ø92 × 200 mm max</span>
      </div>
      <DialogSegmentedRow
        label="Mode"
        options={ROTARY_MODES}
        selectedValue={props.draft.mode}
        onSelect={(m) => {
          props.onChange({ mode: m as Cam4AxisDraft['mode'] });
        }}
      />
      <DialogSegmentedRow
        label="Pass"
        options={PASS_KINDS}
        selectedValue={props.draft.passKind ?? 'rough'}
        onSelect={(p) => {
          const passKind = p === 'finish' ? 'finish' : 'rough';
          props.onChange({ passKind, stockToLeaveMm: passKind === 'rough' ? 0.5 : 0 });
        }}
      />
      <RotaryConfigFields draft={props.draft} tools={props.tools} onChange={props.onChange} />
      <RotaryStatusBanners result={props.result} cylSimResult={props.cylSimResult} />
      {props.onScrub && props.onChangeSpeed ? (
        <RotarySimPlayback
          progress01={props.progress01 ?? 1}
          speed={props.speed ?? SIM_SPEED_DEFAULT}
          disabled={!props.result}
          onScrub={props.onScrub}
          onChangeSpeed={props.onChangeSpeed}
        />
      ) : null}
      <RotaryActionsRow
        busy={props.busy}
        hasResult={Boolean(props.result)}
        playing={Boolean(props.playing)}
        onTogglePlay={props.onTogglePlay}
        onRunCylinderSim={props.onRunCylinderSim}
        onGenerate={props.onGenerate}
        onClose={props.onClose}
      />
    </div>
  );
}
