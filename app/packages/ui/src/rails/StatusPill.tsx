import type { ReactElement } from 'react';
import type { ViewCubeFace } from '../view-cube';

export type ToastMessage = {
  readonly id: number;
  readonly text: string;
  readonly tone?: 'success' | 'warn' | undefined;
};

export type StatusPillProps = {
  readonly projectName: string;
  readonly contextName: string;
  readonly uiMode: 'sketch' | 'part';
  readonly viewMode: 'sketch' | '3d-view';
  readonly viewLabel: string;
  readonly lockedFace?: ViewCubeFace | null | undefined;
  readonly activeToolLabel: string | null;
  readonly extrudeOpen?: boolean | undefined;
  readonly booleanOpen?: boolean | undefined;
  readonly booleanHint?: string | undefined;
  readonly moveOpen?: boolean | undefined;
  readonly moveHint?: string | undefined;
  readonly hint: string;
  readonly toast: ToastMessage | null;
  readonly hoverHint?: string | null | undefined;
  readonly kernelStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly kernelError?: string | null | undefined;
  readonly onRetryKernel?: (() => void) | undefined;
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

function formatModePrefix(props: StatusPillProps): string {
  const projectText = props.projectName.trim().replace(/\.3da$/i, '') || 'Untitled';
  const contextText =
    props.contextName.trim() || (props.uiMode === 'sketch' ? 'Sketch 1' : 'Part 1');
  return shorten(`${projectText} · ${contextText}`, 28);
}

function renderActiveSessionPill(
  props: StatusPillProps,
  label: string,
  hint?: string,
): ReactElement {
  return (
    <>
      {formatModePrefix(props)} · <span className="status-pill__kw">{label}</span>
      {hint ? ` · ${hint}` : ''}
    </>
  );
}

/** Single top-center status/hint pill (main UI v2). */
export function StatusPill(props: StatusPillProps): ReactElement {
  const dataMode = props.uiMode === 'part' ? 'part' : props.viewMode;
  const rawTool = props.activeToolLabel ?? (props.extrudeOpen ? 'Extrude' : 'Select');
  const activeKeyword = rawTool === 'Rect' ? 'Rectangle' : rawTool;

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
  } else if (props.hint) {
    const isWarn =
      props.hint.startsWith('Conflict') ||
      props.hint.startsWith('Blocked') ||
      props.hint.startsWith('Sketch plane');
    if (isWarn) {
      modClass = ' status-pill--warn';
    }
    content = renderFormattedLine(props.hint, isWarn ? 76 : 48);
  } else if (props.booleanOpen) {
    content = renderActiveSessionPill(props, 'Boolean', props.booleanHint);
  } else if (props.moveOpen) {
    content = renderActiveSessionPill(props, 'Move', props.moveHint);
  } else if (props.lockedFace && !props.activeToolLabel && !props.extrudeOpen) {
    const projectText = props.projectName.trim().replace(/\.3da$/i, '') || 'Untitled';
    const prefix = shorten(`${projectText} · ${LOCKED_FACE_LABELS[props.lockedFace]} locked`, 38);
    content = (
      <>
        {prefix} · <span className="status-pill__kw">Ortho</span>
      </>
    );
  } else {
    const projectText = props.projectName.trim().replace(/\.3da$/i, '') || 'Untitled';
    const contextText =
      props.contextName.trim() || (props.uiMode === 'sketch' ? 'Sketch 1' : 'Part 1');
    const prefix = shorten(`${projectText} · ${contextText}`, 34);
    content = (
      <>
        {prefix} · <span className="status-pill__kw">{shorten(activeKeyword, 16)}</span>
      </>
    );
  }

  return (
    <div
      className={`status-pill${modClass}`}
      role="status"
      aria-live="polite"
      data-testid="status-pill"
      data-view={props.viewLabel}
      data-mode={dataMode}
    >
      {content}
    </div>
  );
}
