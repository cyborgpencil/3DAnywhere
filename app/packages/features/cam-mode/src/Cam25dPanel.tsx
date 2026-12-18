import { useRef, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { Cam25dKind } from './cam25dOps';
import { Cam25dStandardFields, type Cam25dDraft } from './Cam25dFields';
import { CamThreadMillFields, resolveThreadMillBlockingError } from './CamThreadMillFields';
import type { CamToolpathResult } from './dropCutter';
import './camMode.css';

export type { Cam25dDraft };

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
  { id: 'pcb-isolation', label: 'PCB Iso' },
  { id: 'custom-gcode', label: 'Custom' },
];

function Cam25dTargetSelectors(props: {
  readonly draft: Cam25dDraft;
  readonly tools: readonly CamTool[];
  readonly sketches?: readonly { readonly id: string; readonly name: string }[] | undefined;
  readonly onChange: (patch: Partial<Cam25dDraft>) => void;
}): ReactElement {
  const { draft, onChange } = props;
  return (
    <>
      {props.sketches && props.sketches.length > 0 ? (
        <div className="dlg-row">
          <span className="dlg-row__label">Sketch</span>
          <select
            className="cam-sel"
            data-testid="cam-25d-sketch"
            value={draft.targetSketchId ?? ''}
            onChange={(e) => {
              onChange({ targetSketchId: e.target.value || undefined });
            }}
          >
            <option value="">All visible sketches</option>
            {props.sketches.map((sk) => (
              <option key={sk.id} value={sk.id}>
                {sk.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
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
    </>
  );
}

function Cam25dBody(props: {
  readonly draft: Cam25dDraft;
  readonly tools: readonly CamTool[];
  readonly sketches?: readonly { readonly id: string; readonly name: string }[] | undefined;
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
    const vbitTool =
      nextKind === 'pcb-isolation'
        ? (props.tools.find((t) => t.id === 'tool-vbit-30-02') ??
          props.tools.find((t) => t.kind === 'vbit'))
        : undefined;
    onChange({
      kind: nextKind,
      ...(threadTool ? { toolId: threadTool.id } : {}),
      ...(vbitTool
        ? { toolId: vbitTool.id, cutDepthMm: 0.1, stepdownMm: 0.1, stepoverMm: 0.18 }
        : {}),
    });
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
      <Cam25dTargetSelectors
        draft={draft}
        tools={props.tools}
        sketches={props.sketches}
        onChange={onChange}
      />
      {draft.kind === 'thread-mill' ? (
        <CamThreadMillFields draft={draft} selectedTool={selectedTool} onChange={onChange} />
      ) : (
        <Cam25dStandardFields draft={draft} onChange={onChange} />
      )}
    </>
  );
}

/** 2.5D Operations dialog (`cam-v1-02`, `cam-v2-03`): Facing, Contour, Pocket, Adaptive, Rest, Chamfer, Engrave, V-Carve, PCB Iso, Thread Mill. */
export function Cam25dPanel(props: {
  readonly draft: Cam25dDraft;
  readonly tools: readonly CamTool[];
  readonly sketches?: readonly { readonly id: string; readonly name: string }[] | undefined;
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
        sketches={props.sketches}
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
