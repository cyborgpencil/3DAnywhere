import { useRef, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { Cam25dKind } from './cam25dOps';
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
  readonly customGcode: string;
};

const KINDS_25D: readonly { readonly id: Cam25dKind; readonly label: string }[] = [
  { id: 'facing', label: 'Facing' },
  { id: 'contour-2d', label: 'Contour' },
  { id: 'pocket-2d', label: 'Pocket' },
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
  return <></>;
}

function Cam25dBody(props: {
  readonly draft: Cam25dDraft;
  readonly tools: readonly CamTool[];
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <>
      <div className="cam-sec-hdr">
        <span>2.5D Operations</span>
        <span className="cam-tag">{draft.kind}</span>
      </div>
      <div className="cam-pill-grid" data-testid="cam-25d-kinds">
        {KINDS_25D.map((k) => (
          <button
            key={k.id}
            type="button"
            className={`cam-wcs-pt ${draft.kind === k.id ? 'cam-wcs-pt--on' : ''}`}
            data-testid={`cam-25d-kind-${k.id}`}
            onClick={() => {
              onChange({ kind: k.id });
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

/** 2.5D Operations dialog (`cam-v1-02`): Facing, Contour, Pocket, Engrave, V-Carve & Custom G-code. */
export function Cam25dPanel(props: {
  readonly draft: Cam25dDraft;
  readonly tools: readonly CamTool[];
  readonly busy: boolean;
  readonly progressText: string | null;
  readonly result: CamToolpathResult | null;
  readonly ncText: string | null;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
  readonly onGenerate: () => void;
  readonly onOpenPost: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="dlg-card cam-card cam-card--v1"
      role="dialog"
      aria-label="2.5D Operations"
      data-testid="cam-25d-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, props.busy, props.onGenerate);
      }}
    >
      <Cam25dBody draft={props.draft} tools={props.tools} onChange={props.onChange} />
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
          disabled={props.busy}
          data-testid="cam-25d-generate"
          onClick={props.onGenerate}
        >
          {props.busy ? (props.progressText ?? 'Computing…') : 'Generate 2.5D'}
        </button>
      </div>
    </div>
  );
}
