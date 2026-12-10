import { useRef, useState, type ReactElement } from 'react';
import type { CamPostFlavor } from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type {
  LaserImageMode,
  LaserPowerMode,
  LaserToolpathOutput,
  LaserVectorMode,
} from './camLaserEngine';
import type { LaserSimulationResult } from './camLaserSim';
import { CamLaserConnectPanel } from './CamLaserConnectPanel';
import { LaserSimulateTab } from './CamLaserSimulateTab';
import './camMode.css';

export type CamLaserPanelTab = 'generate' | 'simulate' | 'connect';

export type CamLaserDraft = {
  readonly tab: CamLaserPanelTab;
  readonly machine: CamPostFlavor;
  readonly jobKind: 'vector' | 'image';
  readonly vectorMode: LaserVectorMode;
  readonly imageMode: LaserImageMode;
  readonly powerMode: LaserPowerMode;
  readonly powerPct: number;
  readonly speedMmMin: number;
  readonly passes: number;
  readonly zStepMm: number;
  readonly kerfMm: number;
  readonly lineIntervalMm: number;
  readonly dpi: number;
  readonly imageWidthMm: number;
  readonly imageHeightMm: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly grayscale: readonly number[];
};

const LASER_MACHINES: ReadonlyArray<{ readonly id: CamPostFlavor; readonly label: string }> = [
  { id: 'xtool-d1-pro', label: 'xTool D1 Pro 20W (430x390)' },
  { id: 'xtool-d1-pro-ext', label: 'xTool D1 Pro Ext (430x930)' },
  { id: 'diode-laser-grbl', label: 'Diode Laser GRBL (400x400)' },
];

function LaserTabSwitcher(props: {
  readonly tab: CamLaserPanelTab;
  readonly onChange: (t: CamLaserPanelTab) => void;
}): ReactElement {
  const tabs: ReadonlyArray<{ readonly id: CamLaserPanelTab; readonly label: string }> = [
    { id: 'generate', label: 'Generate' },
    { id: 'simulate', label: 'Simulate' },
    { id: 'connect', label: 'Connect' },
  ];
  return (
    <div className="cam-seg">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`cam-seg__btn${props.tab === t.id ? ' cam-seg__btn--on' : ''}`}
          data-testid={`cam-laser-tab-${t.id}`}
          onClick={() => {
            props.onChange(t.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function LaserJobKindSwitch(props: {
  readonly jobKind: 'vector' | 'image';
  readonly onChange: (patch: Partial<CamLaserDraft>) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">Job Kind</span>
      <div className="cam-seg" style={{ marginBottom: 0 }}>
        <button
          type="button"
          className={`cam-seg__btn${props.jobKind === 'vector' ? ' cam-seg__btn--on' : ''}`}
          data-testid="cam-laser-kind-vector"
          onClick={() => {
            props.onChange({ jobKind: 'vector' });
          }}
        >
          Vector
        </button>
        <button
          type="button"
          className={`cam-seg__btn${props.jobKind === 'image' ? ' cam-seg__btn--on' : ''}`}
          data-testid="cam-laser-kind-image"
          onClick={() => {
            props.onChange({ jobKind: 'image' });
          }}
        >
          Image
        </button>
      </div>
    </div>
  );
}

function LaserModeSelectors(props: {
  readonly draft: CamLaserDraft;
  readonly onChange: (patch: Partial<CamLaserDraft>) => void;
}): ReactElement {
  const { draft } = props;
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Machine</span>
        <select
          className="cam-sel"
          data-testid="cam-laser-machine"
          value={draft.machine}
          onChange={(e) => {
            props.onChange({ machine: e.target.value as CamPostFlavor });
          }}
        >
          {LASER_MACHINES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <LaserJobKindSwitch jobKind={draft.jobKind} onChange={props.onChange} />
      {draft.jobKind === 'vector' ? (
        <div className="dlg-row">
          <span className="dlg-row__label">Vector</span>
          <select
            className="cam-sel"
            data-testid="cam-laser-vector-mode"
            value={draft.vectorMode}
            onChange={(e) => {
              props.onChange({ vectorMode: e.target.value as LaserVectorMode });
            }}
          >
            <option value="line">Line (Cut / Score)</option>
            <option value="fill">Fill (Scanline)</option>
            <option value="offset-fill">Offset Fill</option>
          </select>
        </div>
      ) : (
        <div className="dlg-row">
          <span className="dlg-row__label">Raster</span>
          <select
            className="cam-sel"
            data-testid="cam-laser-image-mode"
            value={draft.imageMode}
            onChange={(e) => {
              props.onChange({ imageMode: e.target.value as LaserImageMode });
            }}
          >
            <option value="grayscale">Grayscale (M4 S)</option>
            <option value="halftone">Halftone (Dither)</option>
          </select>
        </div>
      )}
    </>
  );
}

function LaserPassGridRow(props: {
  readonly draft: CamLaserDraft;
  readonly onChange: (patch: Partial<CamLaserDraft>) => void;
}): ReactElement {
  const { draft } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Passes</span>
        <input
          type="number"
          min={1}
          max={20}
          className="cam-inp cam-inp--sm"
          data-testid="cam-laser-passes"
          value={draft.passes}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 1) props.onChange({ passes: Math.round(v) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Z Step mm</span>
        <input
          type="number"
          min={0}
          max={3}
          step={0.1}
          className="cam-inp cam-inp--sm"
          data-testid="cam-laser-zstep"
          value={draft.zStepMm}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 0) props.onChange({ zStepMm: v });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Kerf mm</span>
        <input
          type="number"
          min={0}
          max={1}
          step={0.01}
          className="cam-inp cam-inp--sm"
          data-testid="cam-laser-kerf"
          value={draft.kerfMm}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 0) props.onChange({ kerfMm: v });
          }}
        />
      </label>
    </div>
  );
}

function LaserNumericParams(props: {
  readonly draft: CamLaserDraft;
  readonly onChange: (patch: Partial<CamLaserDraft>) => void;
}): ReactElement {
  const { draft } = props;
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Power Mode</span>
        <select
          className="cam-sel"
          data-testid="cam-laser-power-mode"
          value={draft.powerMode}
          onChange={(e) => {
            props.onChange({ powerMode: e.target.value as LaserPowerMode });
          }}
        >
          <option value="m4">M4 Dynamic (Recommended)</option>
          <option value="m3">M3 Constant</option>
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Power %</span>
        <input
          type="number"
          min={1}
          max={100}
          step={1}
          className="cam-inp"
          data-testid="cam-laser-power-pct"
          value={draft.powerPct}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) props.onChange({ powerPct: Math.max(1, Math.min(100, v)) });
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Speed (mm/min)</span>
        <input
          type="number"
          min={30}
          max={18000}
          step={50}
          className="cam-inp"
          data-testid="cam-laser-speed"
          value={draft.speedMmMin}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v))
              props.onChange({ speedMmMin: Math.max(30, Math.min(18000, v)) });
          }}
        />
      </div>
      <LaserPassGridRow draft={draft} onChange={props.onChange} />
    </>
  );
}

function LaserGenerateTab(props: {
  readonly draft: CamLaserDraft;
  readonly busy: boolean;
  readonly result: LaserToolpathOutput | null;
  readonly onChange: (patch: Partial<CamLaserDraft>) => void;
  readonly onGenerate: () => void;
}): ReactElement {
  return (
    <>
      <LaserModeSelectors draft={props.draft} onChange={props.onChange} />
      <LaserNumericParams draft={props.draft} onChange={props.onChange} />
      {props.result ? (
        <div className="cam-summary" data-testid="cam-laser-gen-summary">
          {props.result.segments.length} moves · {props.result.cutLengthMm.toFixed(1)} mm · ~
          {props.result.estMinutes.toFixed(2)} min · Holes first ·{' '}
          {props.draft.powerMode.toUpperCase()}
        </div>
      ) : null}
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-laser-generate-btn"
          disabled={props.busy}
          onClick={props.onGenerate}
        >
          {props.busy ? 'Generating...' : 'Generate Laser'}
        </button>
      </div>
    </>
  );
}

function CamLaserPanelBody(props: {
  readonly draft: CamLaserDraft;
  readonly busy: boolean;
  readonly result: LaserToolpathOutput | null;
  readonly simResult: LaserSimulationResult | null;
  readonly simProgress: number;
  readonly lastExportLabel: string | null;
  readonly onChangeProgress: (p: number) => void;
  readonly onChange: (patch: Partial<CamLaserDraft>) => void;
  readonly onGenerate: () => void;
  readonly onSimulate: (progress01?: number) => void;
  readonly onDownloadTmpGcode: () => void;
  readonly onDownloadFrameGcode: () => void;
}): ReactElement {
  if (props.draft.tab === 'generate') {
    return (
      <LaserGenerateTab
        draft={props.draft}
        busy={props.busy}
        result={props.result}
        onChange={props.onChange}
        onGenerate={props.onGenerate}
      />
    );
  }
  if (props.draft.tab === 'simulate') {
    return (
      <LaserSimulateTab
        busy={props.busy}
        hasResult={Boolean(props.result)}
        simResult={props.simResult}
        simProgress={props.simProgress}
        onChangeProgress={props.onChangeProgress}
        onSimulate={props.onSimulate}
        onDownloadTmp={props.onDownloadTmpGcode}
      />
    );
  }
  return (
    <CamLaserConnectPanel
      machine={props.draft.machine}
      gcodeText={props.result?.gcodeText ?? null}
      frameGcodeText={props.result?.frameGcodeText ?? null}
      lastExportLabel={props.lastExportLabel}
      onDownloadTmpGcode={props.onDownloadTmpGcode}
      onDownloadFrameGcode={props.onDownloadFrameGcode}
    />
  );
}

/** CAM Laser panel: Generate vector/raster jobs, simulate burn from G-code, and connect to xTool D1 Pro. */
export function CamLaserPanel(props: {
  readonly draft: CamLaserDraft;
  readonly busy: boolean;
  readonly result: LaserToolpathOutput | null;
  readonly simResult: LaserSimulationResult | null;
  readonly lastExportLabel: string | null;
  readonly onChange: (patch: Partial<CamLaserDraft>) => void;
  readonly onGenerate: () => void;
  readonly onSimulate: (progress01?: number) => void;
  readonly onDownloadTmpGcode: () => void;
  readonly onDownloadFrameGcode: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const cardRef = useRef<HTMLDivElement>(null);
  const [simProgress, setSimProgress] = useState(1);
  useDialogAutoFocus(cardRef);

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="dialog"
      aria-label="CAM Laser Mode"
      className="dlg-card cam-card cam-card--v1"
      data-testid="cam-laser-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, props.busy, props.onGenerate);
      }}
    >
      <div className="dlg-hdr">
        <span className="dlg-hdr__dot" />
        Laser — xTool D1 Pro
      </div>
      <LaserTabSwitcher
        tab={props.draft.tab}
        onChange={(tab) => {
          props.onChange({ tab });
        }}
      />
      <CamLaserPanelBody
        draft={props.draft}
        busy={props.busy}
        result={props.result}
        simResult={props.simResult}
        simProgress={simProgress}
        lastExportLabel={props.lastExportLabel}
        onChangeProgress={setSimProgress}
        onChange={props.onChange}
        onGenerate={props.onGenerate}
        onSimulate={props.onSimulate}
        onDownloadTmpGcode={props.onDownloadTmpGcode}
        onDownloadFrameGcode={props.onDownloadFrameGcode}
      />
      <div className="dlg-btns" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="cam-laser-close"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>
    </div>
  );
}
