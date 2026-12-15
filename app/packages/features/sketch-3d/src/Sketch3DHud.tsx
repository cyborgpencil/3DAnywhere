import type { ReactElement } from 'react';
import type { Sketch3DConstraintKind, Vec3Mm } from '@3da/core';
import type { AxisLock, WorkPlaneOrientation } from './tools3d';
import './sketch3d.css';

export type Sketch3DHudProps = {
  readonly dof: number;
  readonly workPlane: WorkPlaneOrientation;
  readonly axisLock: AxisLock;
  readonly depthMm: number;
  readonly coordsMm: Vec3Mm;
  readonly canFinishChain: boolean;
  readonly canConstrain: boolean;
  readonly onSetWorkPlane: (plane: WorkPlaneOrientation) => void;
  readonly onSetAxisLock: (axis: AxisLock) => void;
  readonly onStepDepth: (deltaMm: number) => void;
  readonly onChangeCoord: (axis: 'x' | 'y' | 'z', value: number) => void;
  readonly onOpenCoordPad?: ((axis: 'x' | 'y' | 'z') => void) | undefined;
  readonly onApplyConstraint: (kind: Sketch3DConstraintKind | 'fix' | 'perpendicular') => void;
  readonly onPlacePoint: () => void;
  readonly onFinishChain: () => void;
  readonly onFinishSketch?: (() => void) | undefined;
};

const PLANES: readonly WorkPlaneOrientation[] = ['XY', 'XZ', 'YZ'];
const AXES: readonly { readonly id: AxisLock; readonly label: string }[] = [
  { id: 'free', label: 'Free' },
  { id: 'x', label: 'X' },
  { id: 'y', label: 'Y' },
  { id: 'z', label: 'Z' },
];
const CONSTRAINTS: readonly {
  readonly id: Sketch3DConstraintKind | 'fix' | 'perpendicular';
  readonly testId: string;
  readonly label: string;
  readonly tip: string;
}[] = [
  { id: 'along-x', testId: 'sketch-3d-constrain-along-x', label: '∥X', tip: 'Align along X axis' },
  { id: 'along-y', testId: 'sketch-3d-constrain-along-y', label: '∥Y', tip: 'Align along Y axis' },
  { id: 'along-z', testId: 'sketch-3d-constrain-along-z', label: '∥Z', tip: 'Align along Z axis' },
  {
    id: 'fix',
    testId: 'sketch-3d-constrain-fix',
    label: 'Fix',
    tip: 'Fix last placed point in 3D',
  },
  {
    id: 'perpendicular',
    testId: 'sketch-3d-constrain-perp',
    label: '⊥',
    tip: 'Make last two lines perpendicular',
  },
  {
    id: 'on-plane',
    testId: 'sketch-3d-constrain-on-plane',
    label: 'Plane',
    tip: 'Keep points on XY reference plane',
  },
];

function CoordField(props: {
  readonly axis: 'x' | 'y' | 'z';
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly onFocusPad?: (() => void) | undefined;
}): ReactElement {
  return (
    <label className="s3d-coord">
      <span>{props.axis.toUpperCase()}</span>
      <input
        type="number"
        step="1"
        data-testid={`sketch-3d-coord-${props.axis}`}
        value={String(Math.round(props.value * 100) / 100)}
        onChange={(e) => {
          const parsed = Number.parseFloat(e.target.value);
          if (Number.isFinite(parsed)) props.onChange(parsed);
        }}
        onFocus={() => {
          props.onFocusPad?.();
        }}
      />
    </label>
  );
}

function HudPlaneSeg(props: {
  readonly workPlane: WorkPlaneOrientation;
  readonly onSetWorkPlane: (plane: WorkPlaneOrientation) => void;
}): ReactElement {
  return (
    <div className="s3d-seg" role="group" aria-label="Work plane orientation">
      {PLANES.map((p) => (
        <button
          key={p}
          type="button"
          className={`s3d-btn${props.workPlane === p ? ' s3d-btn--on' : ''}`}
          data-testid={`sketch-3d-plane-${p.toLowerCase()}`}
          data-tooltip={`Work plane ${p} (Tab)`}
          onClick={() => {
            props.onSetWorkPlane(p);
          }}
        >
          {p}
        </button>
      ))}
    </div>
  );
}

function HudAxisSeg(props: {
  readonly axisLock: AxisLock;
  readonly onSetAxisLock: (axis: AxisLock) => void;
}): ReactElement {
  return (
    <div className="s3d-seg" role="group" aria-label="Axis lock">
      {AXES.map((ax) => (
        <button
          key={ax.id}
          type="button"
          className={`s3d-btn${props.axisLock === ax.id ? ' s3d-btn--on' : ''}`}
          data-testid={`sketch-3d-axis-${ax.id}`}
          data-tooltip={
            ax.id === 'free' ? 'Free movement on work plane' : `Lock ${ax.label} axis (${ax.label})`
          }
          onClick={() => {
            props.onSetAxisLock(ax.id);
          }}
        >
          {ax.label}
        </button>
      ))}
    </div>
  );
}

function HudHeaderRow(props: {
  readonly dof: number;
  readonly workPlane: WorkPlaneOrientation;
  readonly axisLock: AxisLock;
  readonly depthMm: number;
  readonly onSetWorkPlane: (plane: WorkPlaneOrientation) => void;
  readonly onSetAxisLock: (axis: AxisLock) => void;
  readonly onStepDepth: (deltaMm: number) => void;
  readonly onFinishSketch?: (() => void) | undefined;
}): ReactElement {
  const depthText = `${props.depthMm >= 0 ? `+${String(props.depthMm)}` : String(props.depthMm)} mm`;
  return (
    <div className="s3d-hud__row s3d-hud__head">
      <span className="s3d-badge">3D Sketch</span>
      <span className="s3d-dof" data-testid="sketch-3d-dof">
        DOF {props.dof}
      </span>
      <HudPlaneSeg workPlane={props.workPlane} onSetWorkPlane={props.onSetWorkPlane} />
      <HudAxisSeg axisLock={props.axisLock} onSetAxisLock={props.onSetAxisLock} />
      <div className="s3d-depth" role="group" aria-label="Work plane depth offset">
        <button
          type="button"
          className="s3d-btn"
          data-testid="sketch-3d-depth-dec"
          data-tooltip="Step depth -5 mm ([)"
          onClick={() => {
            props.onStepDepth(-5);
          }}
        >
          −
        </button>
        <span className="s3d-depth__val" data-testid="sketch-3d-depth-val">
          {depthText}
        </span>
        <button
          type="button"
          className="s3d-btn"
          data-testid="sketch-3d-depth-inc"
          data-tooltip="Step depth +5 mm (])"
          onClick={() => {
            props.onStepDepth(5);
          }}
        >
          +
        </button>
      </div>
      {props.onFinishSketch ? (
        <button
          type="button"
          className="s3d-btn s3d-btn--primary"
          data-testid="sketch-finish-btn"
          data-tooltip="Finish 3D sketch & send to 2D folder"
          onClick={props.onFinishSketch}
        >
          Finish
        </button>
      ) : null}
    </div>
  );
}

function HudCoordsRow(props: {
  readonly coordsMm: Vec3Mm;
  readonly canFinishChain: boolean;
  readonly onChangeCoord: (axis: 'x' | 'y' | 'z', value: number) => void;
  readonly onOpenCoordPad?: ((axis: 'x' | 'y' | 'z') => void) | undefined;
  readonly onPlacePoint: () => void;
  readonly onFinishChain: () => void;
}): ReactElement {
  const padFor = (axis: 'x' | 'y' | 'z') =>
    props.onOpenCoordPad
      ? () => {
          props.onOpenCoordPad?.(axis);
        }
      : undefined;
  return (
    <div className="s3d-hud__row s3d-hud__coords">
      <CoordField
        axis="x"
        value={props.coordsMm.x}
        onChange={(v) => {
          props.onChangeCoord('x', v);
        }}
        onFocusPad={padFor('x')}
      />
      <CoordField
        axis="y"
        value={props.coordsMm.y}
        onChange={(v) => {
          props.onChangeCoord('y', v);
        }}
        onFocusPad={padFor('y')}
      />
      <CoordField
        axis="z"
        value={props.coordsMm.z}
        onChange={(v) => {
          props.onChangeCoord('z', v);
        }}
        onFocusPad={padFor('z')}
      />
      <button
        type="button"
        className="s3d-btn s3d-btn--primary"
        data-testid="sketch-3d-place"
        data-tooltip="Place 3D point at XYZ (Enter)"
        onClick={props.onPlacePoint}
      >
        Place
      </button>
      {props.canFinishChain ? (
        <button
          type="button"
          className="s3d-btn"
          data-testid="sketch-3d-finish"
          data-tooltip="Finish active chain (Esc)"
          onClick={props.onFinishChain}
        >
          Finish
        </button>
      ) : null}
    </div>
  );
}

function HudConstraintsRow(props: {
  readonly canConstrain: boolean;
  readonly onApplyConstraint: (kind: Sketch3DConstraintKind | 'fix' | 'perpendicular') => void;
}): ReactElement {
  return (
    <div className="s3d-hud__row s3d-hud__constraints" role="group" aria-label="3D constraints">
      {CONSTRAINTS.map((c) => (
        <button
          key={c.id}
          type="button"
          className="s3d-btn"
          disabled={!props.canConstrain}
          data-testid={c.testId}
          data-tooltip={props.canConstrain ? c.tip : 'Draw or place points/lines first'}
          onClick={() => {
            props.onApplyConstraint(c.id);
          }}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

/** Floating dark-graphite HUD for full 3D Sketch orientation, depth, axis locks, XYZ & constraints. */
export function Sketch3DHud(props: Sketch3DHudProps): ReactElement {
  return (
    <div className="s3d-hud" data-testid="sketch-3d-strip">
      <HudHeaderRow
        dof={props.dof}
        workPlane={props.workPlane}
        axisLock={props.axisLock}
        depthMm={props.depthMm}
        onSetWorkPlane={props.onSetWorkPlane}
        onSetAxisLock={props.onSetAxisLock}
        onStepDepth={props.onStepDepth}
        onFinishSketch={props.onFinishSketch}
      />
      <HudCoordsRow
        coordsMm={props.coordsMm}
        canFinishChain={props.canFinishChain}
        onChangeCoord={props.onChangeCoord}
        onOpenCoordPad={props.onOpenCoordPad}
        onPlacePoint={props.onPlacePoint}
        onFinishChain={props.onFinishChain}
      />
      <HudConstraintsRow
        canConstrain={props.canConstrain}
        onApplyConstraint={props.onApplyConstraint}
      />
    </div>
  );
}
