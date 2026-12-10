import { useRef, type ReactElement } from 'react';
import type { CamOperation, CamStockBox, CamStockSetup, CamTool } from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import './camMode.css';

export type CamOpsPanelProps = {
  readonly setup: CamStockSetup;
  readonly stock: CamStockBox;
  readonly tools: readonly CamTool[];
  readonly operations: readonly CamOperation[];
  readonly currentGeometryHash: string;
  readonly busy: boolean;
  readonly onToggleSuppressed: (opId: string) => void;
  readonly onRecalcOp: (op: CamOperation) => void;
  readonly onDeleteOp: (opId: string) => void;
  readonly onAdd25dOp: () => void;
  readonly onOpenPost: () => void;
  readonly onClose: () => void;
};

function CamOpsListRows(props: {
  readonly operations: readonly CamOperation[];
  readonly tools: readonly CamTool[];
  readonly currentGeometryHash: string;
  readonly busy: boolean;
  readonly onToggleSuppressed: (opId: string) => void;
  readonly onRecalcOp: (op: CamOperation) => void;
  readonly onDeleteOp: (opId: string) => void;
}): ReactElement {
  return (
    <div className="cam-ops-list" data-testid="cam-ops-list">
      {props.operations.length === 0 ? (
        <div className="cam-summary">
          No operations yet. Click + Add Op to add a 2.5D or 3D pass.
        </div>
      ) : (
        props.operations.map((op) => {
          const tool = props.tools.find((t) => t.id === op.toolId);
          const stale = Boolean(op.geometryHash) && op.geometryHash !== props.currentGeometryHash;
          return (
            <div
              key={op.id}
              className={`cam-op-row${op.suppressed ? ' cam-op-row--muted' : ''}`}
              data-testid={`cam-op-row-${op.id}`}
            >
              <div className="cam-op-main">
                <span className="cam-op-title">
                  {op.name} <small>T{tool?.toolNumber ?? 1}</small>
                </span>
                {stale ? (
                  <button
                    type="button"
                    className="cam-stale-badge"
                    disabled={props.busy}
                    data-testid={`cam-op-stale-${op.id}`}
                    onClick={() => {
                      props.onRecalcOp(op);
                    }}
                  >
                    Recalc
                  </button>
                ) : null}
              </div>
              <div className="cam-op-actions">
                <button
                  type="button"
                  className="dlg-btn cam-btn--sec cam-btn--mini"
                  data-testid={`cam-op-toggle-${op.id}`}
                  onClick={() => {
                    props.onToggleSuppressed(op.id);
                  }}
                >
                  {op.suppressed ? 'Enable' : 'Mute'}
                </button>
                <button
                  type="button"
                  className="dlg-btn cam-btn--sec cam-btn--mini"
                  data-testid={`cam-op-delete-${op.id}`}
                  onClick={() => {
                    props.onDeleteOp(op.id);
                  }}
                >
                  Del
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

/** Dockable CAM Operations Manager (`cam-v1-04`): setup summary, op list, stale Recalc badges. */
export function CamOpsPanel(props: CamOpsPanelProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const enabledCount = props.operations.filter((o) => !o.suppressed).length;
  const dx = (props.stock.max.x - props.stock.min.x).toFixed(0);
  const dy = (props.stock.max.y - props.stock.min.y).toFixed(0);
  const dz = (props.stock.max.z - props.stock.min.z).toFixed(0);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="dlg-card cam-card cam-card--v1"
      role="dialog"
      aria-label="CAM Operations"
      data-testid="cam-ops-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, enabledCount === 0, props.onOpenPost);
      }}
    >
      <div className="cam-sec-hdr">
        <span>CAM Operations</span>
        <span className="cam-tag">
          {props.setup.wcsCode} · {enabledCount}/{props.operations.length}
        </span>
      </div>
      <div className="cam-summary" data-testid="cam-ops-setup-summary">
        Stock {dx} × {dy} × {dz} mm · {props.setup.machine}
      </div>
      <CamOpsListRows
        operations={props.operations}
        tools={props.tools}
        currentGeometryHash={props.currentGeometryHash}
        busy={props.busy}
        onToggleSuppressed={props.onToggleSuppressed}
        onRecalcOp={props.onRecalcOp}
        onDeleteOp={props.onDeleteOp}
      />
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="cam-ops-close"
          onClick={props.onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          disabled={enabledCount === 0}
          data-testid="cam-ops-export"
          onClick={props.onOpenPost}
        >
          Export .nc
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-ops-add"
          onClick={props.onAdd25dOp}
        >
          + Add Op
        </button>
      </div>
    </div>
  );
}
