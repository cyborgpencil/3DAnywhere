import './meshPanels.css';
import type { ReactElement } from 'react';
import type { MeshBooleanOp } from '../meshBooleanTypes';

export type MeshBooleanBodyOption = {
  readonly id: string;
  readonly name: string;
  readonly watertight: boolean;
};

export type MeshBooleanPanelProps = {
  readonly op: MeshBooleanOp;
  readonly targetId: string;
  readonly toolId: string;
  readonly keepTool: boolean;
  readonly bodies: readonly MeshBooleanBodyOption[];
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
  readonly onChangeOp: (op: MeshBooleanOp) => void;
  readonly onChangeTargetId: (id: string) => void;
  readonly onChangeToolId: (id: string) => void;
  readonly onChangeKeepTool: (keep: boolean) => void;
  readonly onApply: () => void;
  readonly onCancelJob: () => void;
  readonly onClose: () => void;
};

function BooleanOpRow(props: {
  readonly op: MeshBooleanOp;
  readonly onChangeOp: (op: MeshBooleanOp) => void;
}): ReactElement {
  return (
    <div className="mesh-panel__row">
      <span>Operation</span>
      <div className="mesh-panel__seg">
        {(['union', 'subtract', 'intersect'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className={`mesh-panel__segbtn${props.op === kind ? ' mesh-panel__segbtn--active' : ''}`}
            data-testid={`mesh-boolean-op-${kind}`}
            onClick={() => {
              props.onChangeOp(kind);
            }}
          >
            {kind === 'union' ? 'Union' : kind === 'subtract' ? 'Subtract' : 'Intersect'}
          </button>
        ))}
      </div>
    </div>
  );
}

function BooleanBodySelectors(props: MeshBooleanPanelProps): ReactElement {
  return (
    <>
      <div className="mesh-panel__row">
        <span>Target</span>
        <select
          className="mesh-panel__select"
          data-testid="mesh-boolean-target"
          value={props.targetId}
          onChange={(e) => {
            props.onChangeTargetId(e.target.value);
          }}
        >
          {props.bodies.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div className="mesh-panel__row">
        <span>Tool</span>
        <select
          className="mesh-panel__select"
          data-testid="mesh-boolean-tool"
          value={props.toolId}
          onChange={(e) => {
            props.onChangeToolId(e.target.value);
          }}
        >
          {props.bodies.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div className="mesh-panel__row">
        <span>Keep tool</span>
        <div className="mesh-panel__seg">
          <button
            type="button"
            className={`mesh-panel__segbtn${!props.keepTool ? ' mesh-panel__segbtn--active' : ''}`}
            data-testid="mesh-boolean-keep-no"
            onClick={() => {
              props.onChangeKeepTool(false);
            }}
          >
            No
          </button>
          <button
            type="button"
            className={`mesh-panel__segbtn${props.keepTool ? ' mesh-panel__segbtn--active' : ''}`}
            data-testid="mesh-boolean-keep-yes"
            onClick={() => {
              props.onChangeKeepTool(true);
            }}
          >
            Yes
          </button>
        </div>
      </div>
    </>
  );
}

/** Mesh Boolean slide-out panel (`mesh-mode-08-boolean-panel`, `@3da/compute` + `manifold-3d`). */
export function MeshBooleanPanel(props: MeshBooleanPanelProps): ReactElement {
  const target = props.bodies.find((b) => b.id === props.targetId);
  const tool = props.bodies.find((b) => b.id === props.toolId);
  const sameBody = Boolean(target && tool && target.id === tool.id);
  const nonManifold = (target && !target.watertight) || (tool && !tool.watertight);
  const canApply = Boolean(target && tool && !sameBody && !nonManifold && !props.busy);

  return (
    <section
      className="mesh-panel"
      data-testid="mesh-boolean-panel"
      aria-label="Mesh Boolean"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        } else if (e.key === 'Enter' && canApply) {
          e.preventDefault();
          e.stopPropagation();
          props.onApply();
        }
      }}
    >
      <div className="mesh-panel__hd">
        <h3 className="mesh-panel__title">Mesh Boolean</h3>
        <span className="mesh-panel__badge">manifold</span>
      </div>
      <BooleanOpRow op={props.op} onChangeOp={props.onChangeOp} />
      <BooleanBodySelectors {...props} />
      {nonManifold ? (
        <div className="mesh-panel__warn" data-testid="mesh-boolean-nonmanifold">
          Non-manifold input: fill/close shell before Boolean.
        </div>
      ) : sameBody ? (
        <div className="mesh-panel__warn">Choose two different mesh bodies.</div>
      ) : null}
      {props.error ? (
        <div className="mesh-panel__warn" data-testid="mesh-boolean-error">
          {props.error}
        </div>
      ) : null}
      {props.busy ? (
        <div className="mesh-panel__progress" data-testid="mesh-boolean-progress">
          <div className="mesh-panel__stats">
            <span>@3da/compute worker</span>
            <b>{props.progressPct}%</b>
          </div>
          <div className="mesh-panel__bar">
            <i
              className="mesh-panel__bar-fill"
              style={{ width: `${String(props.progressPct)}%` }}
            />
          </div>
        </div>
      ) : null}
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn"
          data-testid="mesh-boolean-cancel"
          onClick={props.busy ? props.onCancelJob : props.onClose}
        >
          {props.busy ? 'Stop' : 'Cancel'}
        </button>
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-boolean-apply"
          disabled={!canApply}
          onClick={props.onApply}
        >
          Apply
        </button>
      </div>
    </section>
  );
}
