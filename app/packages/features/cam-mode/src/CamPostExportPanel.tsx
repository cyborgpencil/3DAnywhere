import { useMemo, useRef, useState, type ReactElement } from 'react';
import {
  type CamOperation,
  type CamPostFlavor,
  type CamProbeMacroKind,
  type CamStockBox,
  type CamStockSetup,
  type CamTool,
} from '@3da/core';
import { handleDialogContainerKeyDown, hasFileShareSupport, useDialogAutoFocus } from '@3da/ui';
import { isCarveraControlAllowed } from './carveraTransport';
import { CAM_POST_DIALECTS } from './gcodePost';
import { lintCamGcode, type GcodeLintResult } from './gcodeLinter';
import type { CamSimWarning } from './stockSim';
import { CamProbeSendPanel } from './CamProbeSendPanel';
import './camMode.css';

export type CamPostExportPanelProps = {
  readonly setup: CamStockSetup;
  readonly stock: CamStockBox;
  readonly projectName?: string | undefined;
  readonly tools: readonly CamTool[];
  readonly operations: readonly CamOperation[];
  readonly ncText: string | null;
  readonly estimatedMinutes?: number | undefined;
  readonly simWarnings?: readonly CamSimWarning[] | undefined;
  readonly onChangeDialect: (dialect: CamPostFlavor) => void;
  readonly onToggleOperation?: ((opId: string) => void) | undefined;
  readonly onEmitProbeNc?: ((nc: string, macroKind: CamProbeMacroKind) => void) | undefined;
  readonly onSendToCarvera?: (() => void) | undefined;
  readonly onShareNc?: (() => void) | undefined;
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

function PostShareButton(props: {
  readonly nc: string;
  readonly canShareFiles: boolean;
  readonly disabled: boolean;
  readonly onShareNc?: (() => void) | undefined;
}): ReactElement {
  return (
    <button
      type="button"
      className="dlg-btn dlg-btn--share"
      data-testid="cam-post-share-nc"
      data-tooltip={
        props.canShareFiles
          ? 'Share .nc G-code via native share sheet'
          : 'File Share unavailable in this browser — use Download .nc'
      }
      disabled={props.disabled}
      onClick={() => {
        if (props.onShareNc) {
          props.onShareNc();
          return;
        }
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          void navigator.share({ title: '3DAnywhere CAM G-code', text: props.nc }).catch(() => {});
        }
      }}
    >
      Share…
    </button>
  );
}

function PostStatusBanners(props: {
  readonly showSendGated: boolean;
  readonly canShareFiles: boolean;
}): ReactElement {
  return (
    <>
      {props.showSendGated ? (
        <div className="cam-warn-bar" data-testid="cam-post-send-gated-note">
          Send to Carvera gated OFF (<code>camDirectSend=false</code>). Offline .nc export stays
          active.
        </div>
      ) : null}
      {!props.canShareFiles ? (
        <div
          className="morem__share-note morem__share-note--unsupported"
          data-testid="cam-post-share-note"
        >
          File Share unavailable in this browser — use Download .nc.
        </div>
      ) : null}
    </>
  );
}

function PostActionButtons(props: {
  readonly nc: string;
  readonly copied: boolean;
  readonly blockedByWarnings: boolean;
  readonly directSendAllowed: boolean;
  readonly onSendToCarvera?: (() => void) | undefined;
  readonly onShareNc?: (() => void) | undefined;
  readonly onDownloadNc: () => void;
  readonly onCopy: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const canShareFiles = hasFileShareSupport();
  const sendDisabled =
    props.nc.length === 0 ||
    props.blockedByWarnings ||
    !props.directSendAllowed ||
    !props.onSendToCarvera;
  const shareDisabled = props.nc.length === 0 || props.blockedByWarnings || !canShareFiles;
  return (
    <>
      <PostStatusBanners
        showSendGated={Boolean(props.onSendToCarvera) && !props.directSendAllowed}
        canShareFiles={canShareFiles}
      />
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
        <PostShareButton
          nc={props.nc}
          canShareFiles={canShareFiles}
          disabled={shareDisabled}
          onShareNc={props.onShareNc}
        />
        {props.onSendToCarvera ? (
          <button
            type="button"
            className="dlg-btn cam-btn--sec"
            disabled={sendDisabled}
            data-testid="cam-post-send-carvera"
            onClick={props.onSendToCarvera}
          >
            Send to Carvera…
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
    </>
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

function PostTabSwitcher(props: {
  readonly tab: 'post' | 'probe';
  readonly onChange: (tab: 'post' | 'probe') => void;
}): ReactElement {
  return (
    <div className="cam-seg">
      <button
        type="button"
        className={`cam-seg__btn${props.tab === 'post' ? ' cam-seg__btn--on' : ''}`}
        data-testid="cam-post-tab-export"
        onClick={() => {
          props.onChange('post');
        }}
      >
        Post .nc
      </button>
      <button
        type="button"
        className={`cam-seg__btn${props.tab === 'probe' ? ' cam-seg__btn--on' : ''}`}
        data-testid="cam-post-tab-probe"
        onClick={() => {
          props.onChange('probe');
        }}
      >
        Probe &amp; Send
      </button>
    </div>
  );
}

function PostExportBody(props: {
  readonly panelProps: CamPostExportPanelProps;
  readonly dialect: 'carvera-air' | 'grbl';
  readonly lint: GcodeLintResult;
  readonly nc: string;
  readonly mkrCount: number;
  readonly criticalCount: number;
  readonly confirmWarnings: boolean;
  readonly blockedByWarnings: boolean;
  readonly previewLines: string;
  readonly copied: boolean;
  readonly onChangeConfirm: (v: boolean) => void;
  readonly onCopy: () => void;
}): ReactElement {
  const { panelProps: p } = props;
  return (
    <>
      <PostHeaderAndDialect dialect={props.dialect} onChangeDialect={p.onChangeDialect} />
      <PostStatusSection
        operations={p.operations}
        tools={p.tools}
        wcsCode={p.setup.wcsCode}
        estimatedMinutes={p.estimatedMinutes}
        lint={props.lint}
        nc={props.nc}
        mkrCount={props.mkrCount}
        onToggleOperation={p.onToggleOperation}
      />
      <PostCollisionBanner
        criticalCount={props.criticalCount}
        confirmWarnings={props.confirmWarnings}
        onChangeConfirm={props.onChangeConfirm}
      />
      <pre className="cam-nc-preview" data-testid="cam-post-gcode-preview">
        {props.previewLines || '(Generate a toolpath first to preview .nc G-code)'}
      </pre>
      <PostActionButtons
        nc={props.nc}
        copied={props.copied}
        blockedByWarnings={props.blockedByWarnings}
        directSendAllowed={isCarveraControlAllowed()}
        onSendToCarvera={p.onSendToCarvera}
        onShareNc={p.onShareNc}
        onDownloadNc={p.onDownloadNc}
        onCopy={props.onCopy}
        onClose={p.onClose}
      />
    </>
  );
}

/** CAM Post & `.nc` Export dialog (`cam-v1-03`, `cam-v3-03`): dialect toggle, op checklist, linter, probe macros & preview. */
export function CamPostExportPanel(props: CamPostExportPanelProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const [tab, setTab] = useState<'post' | 'probe'>('post');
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
        if (tab === 'post') {
          handleDialogContainerKeyDown(e, nc.length === 0 || blockedByWarnings, props.onDownloadNc);
        }
      }}
    >
      <PostTabSwitcher tab={tab} onChange={setTab} />
      {tab === 'probe' ? (
        <CamProbeSendPanel
          setup={props.setup}
          projectName={props.projectName}
          ncText={props.ncText}
          onEmitProbeNc={(probeNc, kind) => {
            props.onEmitProbeNc?.(probeNc, kind);
          }}
          onClose={props.onClose}
        />
      ) : (
        <PostExportBody
          panelProps={props}
          dialect={dialect}
          lint={lint}
          nc={nc}
          mkrCount={mkrCount}
          criticalCount={criticalCount}
          confirmWarnings={confirmWarnings}
          blockedByWarnings={blockedByWarnings}
          previewLines={previewLines}
          copied={copied}
          onChangeConfirm={setConfirmWarnings}
          onCopy={() => {
            void copyNc();
          }}
        />
      )}
    </div>
  );
}
