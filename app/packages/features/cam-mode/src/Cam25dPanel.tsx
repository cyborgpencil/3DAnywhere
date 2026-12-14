import { useRef, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { Cam25dKind } from './cam25dOps';
import type { CamThreadKind } from './camThreadMill';
import { CamThreadMillFields, resolveThreadMillBlockingError } from './CamThreadMillFields';
import type { CamToolpathResult } from './dropCutter';
import './camMode.css';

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
  readonly customGcode: string;
};

const KINDS_25D_V1: readonly { readonly id: Cam25dKind; readonly label: string }[] = [
  { id: 'facing', label: 'Facing' },
  { id: 'contour-2d', label: 'Contour' },
  { id: 'pocket-2d', label: 'Pocket' },
  { id: 'engrave', label: 'Engrave' },
  { id: 'v-carve', label: 'V-Carve' },
  { id: 'custom-gcode', label: 'Custom' },
];

const KINDS_25D_V2: readonly { readonly id: Cam25dKind; readonly label: string }[] = [
  { id: 'facing', label: 'Facing' },
  { id: 'contour-2d', label: 'Contour' },
  { id: 'pocket-2d', label: 'Pocket' },
  { id: 'adaptive-2d', label: 'Adaptive' },
  { id: 'rest-2d', label: 'Rest' },
  { id: 'chamfer-2d', label: 'Chamfer' },
  { id: 'engrave', label: 'Engrave' },
  { id: 'v-carve', label: 'V-Carve' },
  { id: 'custom-gcode', label: 'Custom' },
];

function Cam25dNumericGrid(props: {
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
          min={0.1}
          step={0.5}
          value={draft.cutDepthMm}
          onChange={(e) => {
            onChange({ cutDepthMm: Math.max(0.1, Number(e.target.value) || 0.1) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Stepdown</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-stepdown"
          min={0.1}
          step={0.5}
          value={draft.stepdownMm}
          onChange={(e) => {
            onChange({ stepdownMm: Math.max(0.1, Number(e.target.value) || 0.1) });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Stepover</span>
        <input
          type="number"
          className="cam-inp cam-inp--sm"
          data-testid="cam-25d-stepover"
          min={0.1}
          step={0.5}
          value={draft.stepoverMm}
          onChange={(e) => {
            onChange({ stepoverMm: Math.max(0.1, Number(e.target.value) || 0.1) });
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
  if (draft.kind === 'chamfer-2d') {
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

function Cam25dStandardFields(props: {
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
    </>
  );
}

function Cam25dBody(props: {
  readonly draft: Cam25dDraft;
  readonly tools: readonly CamTool[];
  readonly camV2Enabled: boolean;
  readonly camThreadMillEnabled: boolean;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  const baseKinds = props.camV2Enabled ? KINDS_25D_V2 : KINDS_25D_V1;
  const kinds = props.camThreadMillEnabled
    ? [...baseKinds, { id: 'thread-mill' as const, label: 'Thread Mill' }]
    : baseKinds;
  const selectedTool = props.tools.find((t) => t.id === draft.toolId);
  const selectKind = (nextKind: Cam25dKind): void => {
    const threadTool =
      nextKind === 'thread-mill' ? props.tools.find((t) => t.kind === 'thread') : undefined;
    onChange({ kind: nextKind, ...(threadTool ? { toolId: threadTool.id } : {}) });
  };
  return (
    <>
      <div className="cam-sec-hdr">
        <span>2.5D Operations</span>
        <span className="cam-tag">{draft.kind}</span>
      </div>
      <div className="cam-pill-grid" data-testid="cam-25d-kinds">
        {kinds.map((k) => (
          <button
            key={k.id}
            type="button"
            className={`cam-wcs-pt ${draft.kind === k.id ? 'cam-wcs-pt--on' : ''}`}
            data-testid={`cam-25d-kind-${k.id}`}
            onClick={() => {
              selectKind(k.id);
            }}
          >
            {k.label}
          </button>
        ))}
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Cutter</span>
        <select
          className="cam-sel"
          data-testid="cam-25d-tool"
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
      {draft.kind === 'thread-mill' ? (
        <CamThreadMillFields draft={draft} selectedTool={selectedTool} onChange={onChange} />
      ) : (
        <Cam25dStandardFields draft={draft} onChange={onChange} />
      )}
    </>
  );
}

/** 2.5D Operations dialog (`cam-v1-02`, `cam-v2-03`): Facing, Contour, Pocket, Adaptive, Rest, Chamfer, Engrave, V-Carve, Thread Mill. */
export function Cam25dPanel(props: {
  readonly draft: Cam25dDraft;
  readonly tools: readonly CamTool[];
  readonly busy: boolean;
  readonly progressText: string | null;
  readonly result: CamToolpathResult | null;
  readonly ncText: string | null;
  readonly camV2Enabled?: boolean | undefined;
  readonly camThreadMillEnabled?: boolean | undefined;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
  readonly onGenerate: () => void;
  readonly onOpenPost: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const selectedTool = props.tools.find((t) => t.id === props.draft.toolId);
  const threadBlocked =
    props.draft.kind === 'thread-mill' &&
    resolveThreadMillBlockingError(props.draft, selectedTool) !== null;
  const generateDisabled = props.busy || threadBlocked;

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="dlg-card cam-card cam-card--v1"
      role="dialog"
      aria-label="2.5D Operations"
      data-testid="cam-25d-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, generateDisabled, props.onGenerate);
      }}
    >
      <Cam25dBody
        draft={props.draft}
        tools={props.tools}
        camV2Enabled={Boolean(props.camV2Enabled)}
        camThreadMillEnabled={Boolean(props.camThreadMillEnabled)}
        onChange={props.onChange}
      />
      {props.result ? (
        <div className="cam-summary" data-testid="cam-25d-summary">
          {props.result.segments.length} segs · {props.result.passCount} pass(es) · ~
          {props.result.estMinutes.toFixed(1)} min
        </div>
      ) : null}
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="cam-25d-close"
          onClick={props.onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          disabled={!props.ncText}
          data-testid="cam-25d-post"
          onClick={props.onOpenPost}
        >
          Post .nc
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          disabled={generateDisabled}
          data-testid="cam-25d-generate"
          onClick={props.onGenerate}
        >
          {props.busy ? (props.progressText ?? 'Computing…') : 'Generate 2.5D'}
        </button>
      </div>
    </div>
  );
}
