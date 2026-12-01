import type { ReactElement } from 'react';

export type ToastMessage = {
  readonly id: number;
  readonly text: string;
  readonly tone?: 'success' | 'warn' | undefined;
};

export type StatusPillProps = {
  readonly projectName: string;
  readonly uiMode: 'sketch' | 'part';
  readonly viewMode: 'sketch' | '3d-view';
  readonly viewLabel: string;
  readonly activeToolLabel: string | null;
  readonly extrudeOpen?: boolean | undefined;
  readonly hint: string;
  readonly toast: ToastMessage | null;
  readonly hoverHint?: string | null | undefined;
  readonly kernelStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly kernelError?: string | null | undefined;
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

function renderFormattedLine(text: string): ReactElement {
  const short = shorten(text);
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

/** Single top-center status/hint pill (main UI v2). */
export function StatusPill(props: StatusPillProps): ReactElement {
  const dataMode = props.uiMode === 'part' ? 'part' : props.viewMode;
  const activeKeyword = props.activeToolLabel ?? (props.extrudeOpen ? 'Extrude' : 'Select');
  const modeText = props.uiMode === 'sketch' ? 'Sketch mode' : 'Part mode';

  let modClass = '';
  let content: ReactElement;

  if (props.toast) {
    modClass = props.toast.tone === 'warn' ? ' status-pill--warn' : ' status-pill--toast';
    content = <span data-testid="toast-bar">{renderFormattedLine(props.toast.text)}</span>;
  } else if (props.hoverHint) {
    modClass = ' status-pill--press';
    content = renderFormattedLine(props.hoverHint);
  } else if (props.kernelStatus === 'loading') {
    content = (
      <>
        Loading <span className="status-pill__kw">engine…</span>
      </>
    );
  } else if (props.kernelStatus === 'error') {
    modClass = ' status-pill--warn';
    content = (
      <span data-testid="toast-bar">
        {renderFormattedLine(props.kernelError ?? 'Error · engine failed')}
      </span>
    );
  } else if (props.hint) {
    const isConflict = props.hint.startsWith('Conflict');
    if (isConflict) {
      modClass = ' status-pill--warn';
    }
    content = renderFormattedLine(props.hint);
  } else {
    const prefix = shorten(`${props.projectName} · ${modeText}`, 34);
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
