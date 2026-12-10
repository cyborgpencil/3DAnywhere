import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { CamOperation, CamPostFlavor, CamStockBox, CamStockSetup, CamTool } from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import { CAM_POST_DIALECTS } from './gcodePost';
import { lintCamGcode, type GcodeLintResult } from './gcodeLinter';
import type { CamSimWarning } from './stockSim';
import './camMode.css';

export type CamPostExportPanelProps = {
  readonly setup: CamStockSetup;
  readonly stock: CamStockBox;
  readonly tools: readonly CamTool[];
  readonly operations: readonly CamOperation[];
  readonly ncText: string | null;
  readonly estimatedMinutes?: number | undefined;
  readonly simWarnings?: readonly CamSimWarning[] | undefined;
  readonly onChangeDialect: (dialect: CamPostFlavor) => void;
  readonly onToggleOperation?: ((opId: string) => void) | undefined;
  readonly onDownloadNc: () => void;
  readonly onClose: () => void;
};

function PostStatusSection(props: {
  readonly operations: readonly CamOperation[];
  readonly tools: readonly CamTool[];
  readonly wcsCode: string;
  readonly estimatedMinutes?: number | undefined;
  readonly lint: GcodeLintResult;
  readonly nc: string;
  readonly mkrCount: number;
  readonly onToggleOperation?: ((opId: string) => void) | undefined;
}): ReactElement {
  const enabledOps = props.operations.filter((o) => !o.suppressed);
  return (
    <>
      <div className="cam-post-op-list" data-testid="cam-post-op-list">
        {props.operations.map((op) => {
          const tool = props.tools.find((t) => t.id === op.toolId);
          return (
            <label key={op.id} className="cam-post-op-row">
              <input
                type="checkbox"
                checked={!op.suppressed}
                disabled={!props.onToggleOperation}
                onChange={() => {
                  props.onToggleOperation?.(op.id);
                }}
              />
              <span>
                T{tool?.toolNumber ?? 1} · {op.name} ({op.kind})
              </span>
            </label>
          );
        })}
      </div>
      <div className="cam-summary" data-testid="cam-post-linter-badge">
        <strong>
          {props.lint.ok && props.nc.length > 0
            ? 'Linter PASS'
            : `Linter ${String(props.lint.issues.length)} issue(s)`}
        </strong>
        {' · '}
        {enabledOps.length} op(s) · {props.wcsCode}
        {props.estimatedMinutes !== undefined ? ` · ~${props.estimatedMinutes.toFixed(1)} min` : ''}
      </div>
      {props.lint.issues.length > 0 && props.nc.length > 0 ? (
        <div className="cam-warn-bar" data-testid="cam-post-lint-issues">
          {props.lint.issues.slice(0, 3).map((iss) => (
            <div key={`${String(iss.line)}-${iss.code}`}>
              L{iss.line} {iss.code}: {iss.message}
            </div>
          ))}
        </div>
      ) : null}
      {props.mkrCount > 0 ? (
        <div className="cam-summary" data-testid="cam-post-mkr-summary">
          <code>{props.mkrCount} ;@MKR metadata line(s)</code>
        </div>
      ) : null}
    </>
  );
}

function PostActionButtons(props: {
  readonly nc: string;
  readonly copied: boolean;
  readonly blockedByWarnings: boolean;
  readonly onDownloadNc: () => void;
  readonly onCopy: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const hasShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-testid="cam-post-close"
        onClick={props.onClose}
      >
        Close
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        disabled={props.nc.length === 0}
        data-testid="cam-post-copy"
        onClick={props.onCopy}
      >
        {props.copied ? 'Copied' : 'Copy G-code'}
      </button>
      {hasShare ? (
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          disabled={props.nc.length === 0}
          onClick={() => {
            void navigator
              .share({ title: '3DAnywhere CAM G-code', text: props.nc })
              .catch(() => {});
          }}
        >
          Share…
        </button>
      ) : null}
      <button
        type="button"
        className="dlg-btn dlg-btn--ok"
        disabled={props.nc.length === 0 || props.blockedByWarnings}
        data-testid="cam-post-download-nc"
        onClick={props.onDownloadNc}
      >
        Download .nc
      </button>
    </div>
  );
}

function PostCollisionBanner(props: {
  readonly criticalCount: number;
  readonly confirmWarnings: boolean;
  readonly onChangeConfirm: (checked: boolean) => void;
}): ReactElement | null {
  if (props.criticalCount === 0) return null;
  return (
    <div className="cam-warn-bar" data-testid="cam-post-collision-warn">
      <div>{props.criticalCount} simulation collision/gouge warning(s) detected.</div>
      <label className="cam-checkbox-row" style={{ marginTop: 4 }}>
        <input
          type="checkbox"
          data-testid="cam-post-confirm-warnings"
          checked={props.confirmWarnings}
          onChange={(e) => {
            props.onChangeConfirm(e.target.checked);
          }}
        />{' '}
        Confirm collisions & export .nc anyway
      </label>
    </div>
  );
}

function PostHeaderAndDialect(props: {
  readonly dialect: 'carvera-air' | 'grbl';
  readonly onChangeDialect: (d: CamPostFlavor) => void;
}): ReactElement {
  return (
    <>
      <div className="cam-sec-hdr">
        <span>Post & Export .nc</span>
        <span className="cam-tag" data-testid="cam-post-dialect-badge">
          {CAM_POST_DIALECTS[props.dialect]}
        </span>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Post Dialect</span>
        <select
          className="cam-sel"
          data-testid="cam-post-dialect"
          value={props.dialect}
          onChange={(e) => {
            props.onChangeDialect(e.target.value as CamPostFlavor);
          }}
        >
          <option value="carvera-air">Carvera Air (carvera-air@1)</option>
          <option value="grbl">GRBL 1.1 (grbl@1.1)</option>
        </select>
      </div>
    </>
  );
}

/** CAM Post & `.nc` Export dialog (`cam-v1-03`): dialect toggle, op checklist, linter & preview. */
export function CamPostExportPanel(props: CamPostExportPanelProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const [copied, setCopied] = useState(false);
  const [confirmWarnings, setConfirmWarnings] = useState(false);
  const criticalCount = (props.simWarnings ?? []).filter(
    (w) => w.kind === 'gouge' || w.kind === 'fixture-collision',
  ).length;
  const blockedByWarnings = criticalCount > 0 && !confirmWarnings;
  const dialect = props.setup.machine === 'grbl' ? 'grbl' : 'carvera-air';
  const nc = props.ncText ?? '';
  const lint = useMemo(
    () => lintCamGcode(nc, { dialect, strictModalAfterM6: true }),
    [dialect, nc],
  );
  const mkrCount = useMemo(
    () => (nc ? nc.split(/\r?\n/).filter((l) => l.startsWith(';@MKR|')).length : 0),
    [nc],
  );
  const previewLines = useMemo(() => nc.split(/\r?\n/).slice(0, 48).join('\n'), [nc]);

  const copyNc = async (): Promise<void> => {
    if (!nc || typeof navigator === 'undefined' || !('clipboard' in navigator)) return;
    await navigator.clipboard.writeText(nc);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 1500);
  };

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="dlg-card cam-card cam-card--v1"
      role="dialog"
      aria-label="Post & Export .nc"
      data-testid="cam-post-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, nc.length === 0 || blockedByWarnings, props.onDownloadNc);
      }}
    >
      <PostHeaderAndDialect dialect={dialect} onChangeDialect={props.onChangeDialect} />
      <PostStatusSection
        operations={props.operations}
        tools={props.tools}
        wcsCode={props.setup.wcsCode}
        estimatedMinutes={props.estimatedMinutes}
        lint={lint}
        nc={nc}
        mkrCount={mkrCount}
        onToggleOperation={props.onToggleOperation}
      />
      <PostCollisionBanner
        criticalCount={criticalCount}
        confirmWarnings={confirmWarnings}
        onChangeConfirm={setConfirmWarnings}
      />
      <pre className="cam-nc-preview" data-testid="cam-post-gcode-preview">
        {previewLines || '(Generate a toolpath first to preview .nc G-code)'}
      </pre>
      <PostActionButtons
        nc={nc}
        copied={copied}
        blockedByWarnings={blockedByWarnings}
        onDownloadNc={props.onDownloadNc}
        onCopy={() => {
          void copyNc();
        }}
        onClose={props.onClose}
      />
    </div>
  );
}
