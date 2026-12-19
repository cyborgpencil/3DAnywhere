import {
  isFeatureEnabled,
  type CameraState,
  type ImperativeCameraHost,
  type ModeId,
} from '@3da/core';
import { useEffect, useRef, type ReactElement, type RefObject } from 'react';
import type { ViewCubeFace } from '../view-cube';

export type ActiveSessionPill = {
  readonly label: string;
  readonly hint?: string | undefined;
};

export type ToastMessage = {
  readonly id: number;
  readonly text: string;
  readonly tone?: 'success' | 'warn' | undefined;
};

export type StatusPillEditContext = {
  readonly featureName: string;
  readonly mode: 'pre-feature' | 'full';
  readonly onChangeMode: (mode: 'pre-feature' | 'full') => void;
};

export type StatusPillProps = {
  readonly projectName: string;
  readonly contextName: string;
  readonly uiMode: ModeId;
  readonly viewMode: 'sketch' | '3d-view';
  readonly viewLabel: string;
  readonly lockedFace?: ViewCubeFace | null | undefined;
  readonly activeToolLabel: string | null;
  readonly activeSessionPill?: ActiveSessionPill | null | undefined;
  readonly splineHint?: string | undefined;
  readonly ellipseHint?: string | undefined;
  readonly extrudeOpen?: boolean | undefined;
  /** Extrude open with ghost sketch profiles to pick (frame `mt-06`). */
  readonly extrudeProfileHint?: string | undefined;
  readonly revolveOpen?: boolean | undefined;
  /** Revolve open with ghost sketch profiles or axis lines to pick (frame `mt-15`). */
  readonly revolveProfileHint?: string | undefined;
  readonly booleanOpen?: boolean | undefined;
  readonly booleanHint?: string | undefined;
  readonly holeOpen?: boolean | undefined;
  readonly filletMode?: 'fillet' | 'chamfer' | null | undefined;
  readonly filletHint?: string | undefined;
  readonly moveOpen?: boolean | undefined;
  readonly moveHint?: string | undefined;
  readonly projectOpen?: boolean | undefined;
  readonly offsetOpen?: boolean | undefined;
  readonly hatchOpen?: boolean | undefined;
  readonly strokeOutlineOpen?: boolean | undefined;
  readonly combineRegionsOpen?: boolean | undefined;
  readonly traceOpen?: boolean | undefined;
  readonly hint: string;
  readonly toast: ToastMessage | null;
  readonly hoverHint?: string | null | undefined;
  readonly kernelStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly kernelError?: string | null | undefined;
  readonly onRetryKernel?: (() => void) | undefined;
  readonly editContext?: StatusPillEditContext | null | undefined;
  readonly imperativeViewLabel?:
    | {
        readonly host: ImperativeCameraHost;
        readonly formatLabel: (camera: CameraState) => string;
      }
    | undefined;
};

const LOCKED_FACE_LABELS: Readonly<Record<ViewCubeFace, string>> = {
  front: 'Front',
  back: 'Back',
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
};

function shorten(text: string, max = 48): string {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

function splitKeyword(text: string): {
  readonly kw: string;
  readonly sep: string;
  readonly rest: string;
} | null {
  const dotIdx = text.indexOf(' · ');
  const colonIdx = text.indexOf(': ');
  if (dotIdx > 0 && (colonIdx < 0 || dotIdx < colonIdx)) {
    return { kw: text.slice(0, dotIdx), sep: ' · ', rest: text.slice(dotIdx + 3) };
  }
  if (colonIdx > 0) {
    return { kw: text.slice(0, colonIdx), sep: ': ', rest: text.slice(colonIdx + 2) };
  }
  return null;
}

function renderFormattedLine(text: string, max = 48): ReactElement {
  const short = shorten(text, max);
  if (short.startsWith('Looking at ')) {
    return (
      <>
        Looking at <span className="status-pill__kw">{short.slice('Looking at '.length)}</span>
      </>
    );
  }
  const parts = splitKeyword(short);
  if (!parts) {
    return <span className="status-pill__kw">{short}</span>;
  }
  return (
    <>
      <span className="status-pill__kw">{parts.kw}</span>
      {parts.sep}
      {parts.rest}
    </>
  );
}

/** Status pill content while the 3D engine starts or after it failed (with a Retry action). */
function renderKernelContent(props: StatusPillProps): {
  readonly modClass: string;
  readonly content: ReactElement;
} {
  if (props.kernelStatus === 'loading') {
    return {
      modClass: '',
      content: (
        <span data-testid="kernel-loading">
          Starting <span className="status-pill__kw">3D engine…</span>
        </span>
      ),
    };
  }
  return {
    modClass: ' status-pill--warn status-pill--action',
    content: (
      <>
        <span data-testid="toast-bar">
          {shorten(props.kernelError ?? "3D engine couldn't start", 44)}
        </span>
        {props.onRetryKernel ? (
          <button
            type="button"
            className="status-pill__action"
            data-testid="kernel-retry"
            title="Try starting the 3D engine again"
            onClick={props.onRetryKernel}
          >
            Retry
          </button>
        ) : null}
      </>
    ),
  };
}

/** Single top-center status/hint pill (main UI v2). */
function pillPrefix(
  projectName: string,
  contextName: string,
  uiMode: StatusPillProps['uiMode'],
  max: number,
): string {
  const projectText = projectName.trim().replace(/\.3da$/i, '') || 'Untitled';
  const fallbackContext =
    uiMode === 'sketch' || uiMode === 'draw' || uiMode === 'svg'
      ? 'Sketch 1'
      : uiMode === 'part'
        ? 'Part 1'
        : uiMode === 'materials'
          ? 'Materials'
          : uiMode === 'cam'
            ? 'CAM'
            : uiMode === 'scan'
              ? 'Scan 1'
              : uiMode === 'mesh'
                ? 'Mesh 1'
                : uiMode === 'render'
                  ? 'Render'
                  : uiMode;
  const contextText = contextName.trim() || fallbackContext;
  return shorten(`${projectText} · ${contextText}`, max);
}

function renderActiveSessionPill(
  props: StatusPillProps,
  label: string,
  hint?: string,
): ReactElement {
  const prefix = pillPrefix(props.projectName, props.contextName, props.uiMode, 28);
  return (
    <>
      {prefix} · <span className="status-pill__kw">{label}</span>
      {hint ? ` · ${hint}` : ''}
    </>
  );
}

function renderSketchSessionPill(props: StatusPillProps): ReactElement | null {
  if (props.projectOpen) {
    return renderActiveSessionPill(
      props,
      'Project',
      'pick body edges, faces or points · Enter applies',
    );
  }
  if (props.offsetOpen) {
    return renderActiveSessionPill(props, 'Offset', 'click closed regions · Enter applies');
  }
  if (props.hatchOpen) {
    return renderActiveSessionPill(props, 'Hatch fill', 'click a closed region · Enter applies');
  }
  if (props.strokeOutlineOpen) {
    return renderActiveSessionPill(
      props,
      'Stroke to outline',
      'click a line or path · Enter applies',
    );
  }
  if (props.combineRegionsOpen) {
    return renderActiveSessionPill(
      props,
      'Combine regions',
      'click closed regions · Enter applies',
    );
  }
  if (props.traceOpen) {
    return renderActiveSessionPill(
      props,
      'Trace image',
      'draw a boundary or click a closed shape · Enter traces',
    );
  }
  if (props.activeToolLabel === 'Trim') {
    return renderActiveSessionPill(
      props,
      'Trim',
      'click a piece to remove it · Shift extends · Esc leaves',
    );
  }
  if (props.activeToolLabel === 'Spline') {
    return renderActiveSessionPill(
      props,
      'Spline',
      props.splineHint ?? 'click adds · Enter or double-click finishes',
    );
  }
  if (props.activeToolLabel === 'Ellipse') {
    return renderActiveSessionPill(
      props,
      'Ellipse',
      props.ellipseHint ?? 'drag the major axis, then the minor · Enter ✓',
    );
  }
  return null;
}

function renderStandardPillBody(
  props: StatusPillProps,
  filletLabel: string | null,
  activeKeyword: string,
): ReactElement {
  if (props.booleanOpen) {
    return renderActiveSessionPill(props, 'Boolean', props.booleanHint);
  }
  if (props.extrudeOpen && props.extrudeProfileHint) {
    return renderActiveSessionPill(props, 'Extrude', props.extrudeProfileHint);
  }
  if (props.revolveOpen && props.revolveProfileHint) {
    return renderActiveSessionPill(props, 'Revolve', props.revolveProfileHint);
  }
  if (props.filletMode && filletLabel) {
    return renderActiveSessionPill(props, filletLabel, props.filletHint);
  }
  if (props.moveOpen) {
    return renderActiveSessionPill(props, 'Move', props.moveHint);
  }
  if (props.activeSessionPill) {
    return renderActiveSessionPill(
      props,
      props.activeSessionPill.label,
      props.activeSessionPill.hint,
    );
  }
  const sketchPill = renderSketchSessionPill(props);
  if (sketchPill) {
    return sketchPill;
  }
  if (
    props.lockedFace &&
    !props.activeToolLabel &&
    !props.extrudeOpen &&
    !props.revolveOpen &&
    !props.holeOpen &&
    !props.filletMode
  ) {
    const projectText = props.projectName.trim().replace(/\.3da$/i, '') || 'Untitled';
    const prefix = shorten(`${projectText} · ${LOCKED_FACE_LABELS[props.lockedFace]} locked`, 38);
    return (
      <>
        {prefix} · <span className="status-pill__kw">Ortho</span>
      </>
    );
  }
  const prefix = pillPrefix(props.projectName, props.contextName, props.uiMode, 34);
  return (
    <>
      {prefix} · <span className="status-pill__kw">{shorten(activeKeyword, 16)}</span>
    </>
  );
}

function EditContextToggle(props: {
  readonly editContext: StatusPillEditContext | null | undefined;
}): ReactElement | null {
  if (!props.editContext) return null;
  return (
    <span
      className="status-pill__ctx-toggle"
      role="group"
      aria-label="Edit preview context"
      data-testid="edit-preview-mode-toggle"
    >
      <button
        type="button"
        className={`status-pill__ctx-btn${props.editContext.mode === 'pre-feature' ? ' is-active' : ''}`}
        data-testid="edit-preview-pre"
        aria-pressed={props.editContext.mode === 'pre-feature'}
        onClick={() => {
          props.editContext?.onChangeMode('pre-feature');
        }}
      >
        Pre-feature
      </button>
      <button
        type="button"
        className={`status-pill__ctx-btn${props.editContext.mode === 'full' ? ' is-active' : ''}`}
        data-testid="edit-preview-full"
        aria-pressed={props.editContext.mode === 'full'}
        onClick={() => {
          props.editContext?.onChangeMode('full');
        }}
      >
        Full preview
      </button>
    </span>
  );
}

function resolveStatusPillToolLabel(props: StatusPillProps, filletLabel: string | null): string {
  if (props.activeToolLabel) return props.activeToolLabel;
  if (props.activeSessionPill?.label) return props.activeSessionPill.label;
  if (props.extrudeOpen) return 'Extrude';
  if (props.revolveOpen) return 'Revolve';
  if (props.booleanOpen) return 'Boolean';
  if (props.holeOpen) return 'Hole';
  if (props.projectOpen) return 'Project';
  if (props.offsetOpen) return 'Offset';
  if (props.hatchOpen) return 'Hatch fill';
  if (props.strokeOutlineOpen) return 'Stroke to outline';
  if (props.combineRegionsOpen) return 'Combine regions';
  if (props.traceOpen) return 'Trace image';
  return filletLabel ?? 'Select';
}

function useImperativeViewLabelAttr(
  pillRef: RefObject<HTMLDivElement | null>,
  binding: StatusPillProps['imperativeViewLabel'],
): void {
  useEffect(() => {
    if (!binding || !isFeatureEnabled('imperativeCameraOverlays')) return undefined;
    const sync = (camera: CameraState): void => {
      pillRef.current?.setAttribute('data-view', binding.formatLabel(camera));
    };
    sync(binding.host.getCamera());
    return binding.host.subscribeFrame(sync, 'overlay');
  }, [pillRef, binding]);
}

export function StatusPill(props: StatusPillProps): ReactElement {
  const pillRef = useRef<HTMLDivElement | null>(null);
  useImperativeViewLabelAttr(pillRef, props.imperativeViewLabel);
  const dataMode =
    props.uiMode === 'sketch' || props.uiMode === 'draw' ? props.viewMode : props.uiMode;
  const filletLabel =
    props.filletMode === 'chamfer' ? 'Chamfer' : props.filletMode === 'fillet' ? 'Fillet' : null;
  const rawTool = resolveStatusPillToolLabel(props, filletLabel);
  const activeKeyword = rawTool === 'Rect' ? 'Rectangle' : rawTool;

  // The passive open-shape tip yields to an open artwork tool, whose own hint matters more.
  const artworkSessionOpen = Boolean(
    props.projectOpen ||
    props.offsetOpen ||
    props.hatchOpen ||
    props.strokeOutlineOpen ||
    props.combineRegionsOpen ||
    props.traceOpen,
  );
  let modClass = '';
  let content: ReactElement;

  if (props.toast) {
    const isWarn = props.toast.tone === 'warn';
    modClass = isWarn ? ' status-pill--warn' : ' status-pill--toast';
    content = (
      <span data-testid="toast-bar">{renderFormattedLine(props.toast.text, isWarn ? 76 : 48)}</span>
    );
  } else if (props.hoverHint) {
    modClass = ' status-pill--press';
    content = renderFormattedLine(props.hoverHint);
  } else if (props.kernelStatus === 'loading' || props.kernelStatus === 'error') {
    const kernel = renderKernelContent(props);
    modClass = kernel.modClass;
    content = kernel.content;
  } else if (props.hint && !(artworkSessionOpen && props.hint.startsWith('Open shape'))) {
    const isWarn =
      props.hint.startsWith('Conflict') ||
      props.hint.startsWith('Blocked') ||
      props.hint.startsWith('Sketch plane');
    if (isWarn) {
      modClass = ' status-pill--warn';
    }
    content = renderFormattedLine(props.hint, isWarn ? 76 : 48);
  } else {
    content = renderStandardPillBody(props, filletLabel, activeKeyword);
  }

  return (
    <div
      ref={pillRef}
      className={`status-pill${modClass}${props.editContext ? ' status-pill--edit-ctx' : ''}`}
      role="region"
      aria-label="Workspace status"
      data-testid="status-pill"
      data-view={props.viewLabel}
      data-mode={dataMode}
      data-ui-mode={props.uiMode}
    >
      {content}
      <EditContextToggle editContext={props.editContext} />
    </div>
  );
}
