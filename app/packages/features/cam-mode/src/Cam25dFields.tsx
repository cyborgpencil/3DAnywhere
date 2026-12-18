import type { ReactElement } from 'react';
import type { Cam25dKind } from './cam25dOps';
import type { CamThreadKind } from './camThreadMill';

export type Cam25dDraft = {
  readonly kind: Cam25dKind;
  readonly toolId: string;
  readonly cutDepthMm: number;
  readonly startZMm: number;
  readonly stepdownMm: number;
  readonly stepoverMm: number;
  readonly side: 'outside' | 'inside' | 'on';
  readonly climb: boolean;
  readonly pocketStrategy: 'offset-in' | 'offset-out' | 'raster';
  readonly leadInArcMm: number;
  readonly rampAngleDeg: number;
  readonly tabsEnabled: boolean;
  readonly tabCount: number;
  readonly tabWidthMm: number;
  readonly tabHeightMm: number;
  readonly optimalLoadPct?: number | undefined;
  readonly restPriorToolDiaMm?: number | undefined;
  readonly chamferWidthMm?: number | undefined;
  readonly chamferBottomClearanceMm?: number | undefined;
  readonly threadKind?: CamThreadKind | undefined;
  readonly threadMajorDiaMm?: number | undefined;
  readonly threadPitchMm?: number | undefined;
  readonly threadDepthMm?: number | undefined;
  readonly threadEndZMm?: number | undefined;
  readonly threadPasses?: number | undefined;
  readonly threadCenterXMm?: number | undefined;
  readonly threadCenterYMm?: number | undefined;
  readonly targetSketchId?: string | undefined;
  readonly pcbTraceWidthMm?: number | undefined;
  readonly pcbIsolationPasses?: number | undefined;
  readonly customGcode: string;
};

export function Cam25dNumericGrid(props: {
  readonly draft: Cam25dDraft;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Depth (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-depth"
          min={0.05}
          step={0.05}
          value={draft.cutDepthMm}
          onChange={(e) => {
            onChange({ cutDepthMm: Math.max(0.05, Number(e.target.value) || 0.05) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Stepdown</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-stepdown"
          min={0.05}
          step={0.05}
          value={draft.stepdownMm}
          onChange={(e) => {
            onChange({ stepdownMm: Math.max(0.05, Number(e.target.value) || 0.05) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Stepover</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-stepover"
          min={0.05}
          step={0.05}
          value={draft.stepoverMm}
          onChange={(e) => {
            onChange({ stepoverMm: Math.max(0.05, Number(e.target.value) || 0.05) });
          }}
        />
      </label>
    </div>
  );
}

function ContourStrategyFields(props: {
  readonly draft: Cam25dDraft;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Side</span>
        <select
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-side"
          value={draft.side}
          onChange={(e) => {
            onChange({ side: e.target.value as Cam25dDraft['side'] });
          }}
        >
          <option value="outside">Outside</option>
          <option value="inside">Inside</option>
          <option value="on">On Line</option>
        </select>
      </label>
      <label className="cam-fixed-cell">
        <span>Lead-In (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          min={0}
          max={15}
          step={0.5}
          value={draft.leadInArcMm}
          onChange={(e) => {
            onChange({ leadInArcMm: Math.max(0, Number(e.target.value) || 0) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Ramp (deg)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          min={0}
          max={30}
          step={1}
          value={draft.rampAngleDeg}
          onChange={(e) => {
            onChange({ rampAngleDeg: Math.max(0, Number(e.target.value) || 0) });
          }}
        />
      </label>
    </div>
  );
}

function ChamferFields(props: {
  readonly draft: Cam25dDraft;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Width (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-chamfer-width"
          min={0.05}
          step={0.1}
          value={draft.chamferWidthMm ?? 0.5}
          onChange={(e) => {
            onChange({ chamferWidthMm: Math.max(0.05, Number(e.target.value) || 0.5) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Tip Clear (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-chamfer-clearance"
          min={0}
          step={0.05}
          value={draft.chamferBottomClearanceMm ?? 0.2}
          onChange={(e) => {
            onChange({ chamferBottomClearanceMm: Math.max(0, Number(e.target.value) || 0) });
          }}
        />
      </label>
    </div>
  );
}

function PcbIsolationFields(props: {
  readonly draft: Cam25dDraft;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Trace W (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-pcb-trace-w"
          min={0.2}
          step={0.1}
          value={draft.pcbTraceWidthMm ?? 0.8}
          onChange={(e) => {
            onChange({ pcbTraceWidthMm: Math.max(0.2, Number(e.target.value) || 0.8) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Iso Passes</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-pcb-passes"
          min={1}
          max={8}
          step={1}
          value={draft.pcbIsolationPasses ?? 2}
          onChange={(e) => {
            onChange({
              pcbIsolationPasses: Math.max(1, Math.min(8, Math.round(Number(e.target.value) || 2))),
            });
          }}
        />
      </label>
    </div>
  );
}

function ChamferAndRestFields(props: {
  readonly draft: Cam25dDraft;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  if (draft.kind === 'adaptive-2d') {
    return (
      <div className="dlg-row">
        <span className="dlg-row__label">Optimal Load %</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-optimal-load"
          min={2}
          max={60}
          step={1}
          value={draft.optimalLoadPct ?? 12}
          onChange={(e) => {
            onChange({ optimalLoadPct: Math.max(2, Number(e.target.value) || 12) });
          }}
        />
      </div>
    );
  }
  if (draft.kind === 'rest-2d') {
    return (
      <div className="dlg-row">
        <span className="dlg-row__label">Prior Tool Ø mm</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-rest-prior-dia"
          min={1}
          max={25}
          step={0.5}
          value={draft.restPriorToolDiaMm ?? 6}
          onChange={(e) => {
            onChange({ restPriorToolDiaMm: Math.max(1, Number(e.target.value) || 6) });
          }}
        />
      </div>
    );
  }
  if (draft.kind === 'chamfer-2d') return <ChamferFields draft={draft} onChange={onChange} />;
  if (draft.kind === 'pcb-isolation')
    return <PcbIsolationFields draft={draft} onChange={onChange} />;
  return <></>;
}

function Cam25dStrategyFields(props: {
  readonly draft: Cam25dDraft;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  if (draft.kind === 'contour-2d')
    return <ContourStrategyFields draft={draft} onChange={onChange} />;
  if (draft.kind === 'pocket-2d') {
    return (
      <div className="dlg-row">
        <span className="dlg-row__label">Strategy</span>
        <select
          className="cam-sel"
          data-testid="cam-25d-pocket-strategy"
          value={draft.pocketStrategy}
          onChange={(e) => {
            onChange({ pocketStrategy: e.target.value as Cam25dDraft['pocketStrategy'] });
          }}
        >
          <option value="offset-in">Offset (outside-in)</option>
          <option value="offset-out">Offset (inside-out)</option>
          <option value="raster">Raster Zigzag</option>
        </select>
      </div>
    );
  }
  if (draft.kind === 'custom-gcode') {
    return (
      <div className="cam-fixed-cell" style={{ marginBottom: 6 }}>
        <span>Custom G-code Block</span>
        <textarea
          className="cam-inp cam-inp--sm"
          rows={3}
          data-testid="cam-25d-custom-gcode"
          value={draft.customGcode}
          onChange={(e) => {
            onChange({ customGcode: e.target.value });
          }}
        />
      </div>
    );
  }
  return <ChamferAndRestFields draft={draft} onChange={onChange} />;
}

function Cam25dTabFields(props: {
  readonly draft: Cam25dDraft;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Tab #</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-tab-count"
          min={1}
          max={16}
          step={1}
          value={draft.tabCount}
          onChange={(e) => {
            onChange({
              tabCount: Math.max(1, Math.min(16, Math.round(Number(e.target.value) || 4))),
            });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Tab W (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-tab-width"
          min={0.5}
          step={0.5}
          value={draft.tabWidthMm}
          onChange={(e) => {
            onChange({ tabWidthMm: Math.max(0.5, Number(e.target.value) || 4) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Tab H (mm)</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-tab-height"
          min={0.2}
          step={0.2}
          value={draft.tabHeightMm}
          onChange={(e) => {
            onChange({ tabHeightMm: Math.max(0.2, Number(e.target.value) || 1.5) });
          }}
        />
      </label>
    </div>
  );
}

/** Standard numeric, strategy, climb, and holding-tab controls for 2.5D CAM operations. */
export function Cam25dStandardFields(props: {
  readonly draft: Cam25dDraft;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <>
      <Cam25dNumericGrid draft={draft} onChange={onChange} />
      <Cam25dStrategyFields draft={draft} onChange={onChange} />
      <div className="cam-checkbox-row">
        <label>
          <input
            type="checkbox"
            data-testid="cam-25d-climb"
            checked={draft.climb}
            onChange={(e) => {
              onChange({ climb: e.target.checked });
            }}
          />{' '}
          Climb
        </label>
        <label>
          <input
            type="checkbox"
            data-testid="cam-25d-tabs"
            checked={draft.tabsEnabled}
            onChange={(e) => {
              onChange({ tabsEnabled: e.target.checked });
            }}
          />{' '}
          Tabs ({draft.tabCount})
        </label>
      </div>
      {draft.tabsEnabled ? <Cam25dTabFields draft={draft} onChange={onChange} /> : null}
    </>
  );
}
