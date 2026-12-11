import { useSyncExternalStore, type ReactElement } from 'react';
import {
  evaluateTrackValue,
  type MotionJoint,
  type MotionProjectData,
  type NodeId,
  type TimeCursorStore,
} from '@3da/core';
import {
  formatMotionTime,
  formatPoseValue,
  hasKeyAt,
  jointKindLabel,
  poseRange,
  unitForJoint,
  type MotionPartOption,
} from '../motionFormat';
import './motionPanels.css';

export type MotionJointsPanelProps = {
  readonly view: 'pose' | 'joints';
  readonly motion: MotionProjectData | undefined;
  readonly parts: readonly MotionPartOption[];
  readonly timeCursor: TimeCursorStore;
  readonly poseOverrides: Readonly<Record<NodeId, number>>;
  readonly onPose: (jointId: NodeId, value: number) => void;
  readonly onKey: (jointId: NodeId, value: number) => void;
  readonly onRemoveKey: (jointId: NodeId) => void;
  readonly onDeleteJoint: (jointId: NodeId) => void;
  readonly onSwingKeys?: ((joint: MotionJoint) => void) | undefined;
  readonly onAutoRigBox?: (() => void) | undefined;
  readonly onClose: () => void;
};

function partName(parts: readonly MotionPartOption[], id: NodeId): string {
  return parts.find((p) => p.id === id)?.name ?? 'Missing part';
}

function useCursorTime(timeCursor: TimeCursorStore): number {
  return useSyncExternalStore(timeCursor.subscribe, () => timeCursor.getState().timeSec);
}

function KeyDiamond(props: {
  readonly joint: MotionJoint;
  readonly keyed: boolean;
  readonly timeSec: number;
  readonly onAdd: () => void;
  readonly onRemove: () => void;
}): ReactElement {
  const { joint, keyed } = props;
  const when = formatMotionTime(props.timeSec);
  let tip = keyed ? `Delete the key at ${when}` : `Add a key at ${when}`;
  if (joint.kind === 'fixed') tip = 'A fixed joint has nothing to animate';
  return (
    <button
      type="button"
      className={`mot-key${keyed ? ' mot-key--on' : ''}`}
      disabled={joint.kind === 'fixed'}
      data-testid={`motion-key-${joint.id}`}
      aria-pressed={keyed}
      data-tooltip={tip}
      onClick={keyed ? props.onRemove : props.onAdd}
    >
      ◆
    </button>
  );
}
function JointRowHeader(props: {
  readonly joint: MotionJoint;
  readonly timeSec: number;
  readonly keyed: boolean;
  readonly view: 'pose' | 'joints';
  readonly onKey: () => void;
  readonly onRemoveKey: () => void;
  readonly onSwingKeys?: (() => void) | undefined;
  readonly onDelete: () => void;
}): ReactElement {
  const { joint, keyed, timeSec } = props;
  return (
    <div className="mot-joint__hd">
      <strong className="mot-joint__name">{joint.name}</strong>
      <span className="mot-joint__kind">{jointKindLabel(joint.kind)}</span>
      <KeyDiamond
        joint={joint}
        keyed={keyed}
        timeSec={timeSec}
        onAdd={props.onKey}
        onRemove={props.onRemoveKey}
      />
      {joint.kind !== 'fixed' && props.onSwingKeys ? (
        <button
          type="button"
          className="mot-chip-btn"
          data-testid={`motion-swing-${joint.id}`}
          data-tooltip="Generate open-hold-close swing keyframes"
          onClick={props.onSwingKeys}
        >
          Swing
        </button>
      ) : null}
      {props.view === 'joints' ? (
        <button
          type="button"
          className="mot-icon"
          data-testid={`motion-delete-${joint.id}`}
          data-tooltip={`Delete ${joint.name}`}
          aria-label={`Delete ${joint.name}`}
          onClick={props.onDelete}
        >
          ×
        </button>
      ) : null}
    </div>
  );
}

function JointRow(props: {
  readonly joint: MotionJoint;
  readonly motion: MotionProjectData;
  readonly parts: readonly MotionPartOption[];
  readonly timeSec: number;
  readonly override: number | undefined;
  readonly view: 'pose' | 'joints';
  readonly onPose: (value: number) => void;
  readonly onKey: (value: number) => void;
  readonly onRemoveKey: () => void;
  readonly onSwingKeys?: (() => void) | undefined;
  readonly onDelete: () => void;
}): ReactElement {
  const { joint } = props;
  const track = props.motion.tracks.find((t) => t.jointId === joint.id);
  const value = props.override ?? evaluateTrackValue(joint, track, props.timeSec);
  const keyed = hasKeyAt(props.motion, joint.id, props.timeSec);
  const range = poseRange(joint);
  return (
    <li className="mot-joint" data-testid={`motion-joint-row-${joint.id}`}>
      <JointRowHeader
        joint={joint}
        timeSec={props.timeSec}
        keyed={keyed}
        view={props.view}
        onKey={() => {
          props.onKey(value);
        }}
        onRemoveKey={props.onRemoveKey}
        onSwingKeys={props.onSwingKeys}
        onDelete={props.onDelete}
      />
      <div className="mot-joint__parts">
        {partName(props.parts, joint.parentId)} → {partName(props.parts, joint.childId)}
      </div>
      {joint.kind === 'fixed' ? null : (
        <div className="mot-row">
          <input
            type="range"
            className="mot-range"
            data-testid={`motion-pose-${joint.id}`}
            aria-label={`${joint.name} pose`}
            min={range.min}
            max={range.max}
            step={0.5}
            value={value}
            onChange={(e) => {
              props.onPose(Number(e.target.value));
            }}
          />
          <span className="mot-val" data-testid={`motion-pose-value-${joint.id}`}>
            {formatPoseValue(joint.kind, value)}
          </span>
        </div>
      )}
      {joint.kind === 'fixed' ? null : (
        <span className="mot-unit-hint">
          {unitForJoint(joint.kind) === '°' ? 'degrees' : 'millimetres'}
        </span>
      )}
    </li>
  );
}

function JointsPanelHeader(props: {
  readonly view: 'pose' | 'joints';
  readonly timeSec: number;
  readonly onAutoRigBox?: (() => void) | undefined;
}): ReactElement {
  return (
    <div className="mot-panel__hd">
      <h3 className="mot-panel__title">{props.view === 'pose' ? 'Pose' : 'Joints'}</h3>
      <div className="mot-panel__hd-right">
        {props.onAutoRigBox ? (
          <button
            type="button"
            className="mot-chip-btn mot-chip-btn--accent"
            data-testid="motion-autorig-box"
            data-tooltip="Create hinges and latches keyframes for the Rugged Storage Box"
            onClick={props.onAutoRigBox}
          >
            Auto-rig Box
          </button>
        ) : null}
        <span className="mot-panel__sub" data-testid="motion-pose-time">
          at {formatMotionTime(props.timeSec)}
        </span>
      </div>
    </div>
  );
}

/** Joints list: per-joint pose sliders, key diamonds at the playhead and (in the Joints view) delete. */
export function MotionJointsPanel(props: MotionJointsPanelProps): ReactElement {
  const timeSec = useCursorTime(props.timeCursor);
  const joints = props.motion?.joints ?? [];
  return (
    <section
      className="mot-panel"
      data-testid={props.view === 'pose' ? 'motion-pose-panel' : 'motion-joints-panel'}
      aria-label={props.view === 'pose' ? 'Pose' : 'Joints'}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <JointsPanelHeader view={props.view} timeSec={timeSec} onAutoRigBox={props.onAutoRigBox} />
      {joints.length === 0 || !props.motion ? (
        <p className="mot-hint" data-testid="motion-no-joints">
          No joints yet. Use Joint to connect two parts.
        </p>
      ) : (
        <ul className="mot-joints">
          {joints.map((joint) => (
            <JointRow
              key={joint.id}
              joint={joint}
              motion={props.motion as MotionProjectData}
              parts={props.parts}
              timeSec={timeSec}
              override={props.poseOverrides[joint.id]}
              view={props.view}
              onPose={(value) => {
                props.onPose(joint.id, value);
              }}
              onKey={(value) => {
                props.onKey(joint.id, value);
              }}
              onRemoveKey={() => {
                props.onRemoveKey(joint.id);
              }}
              onSwingKeys={
                props.onSwingKeys
                  ? () => {
                      props.onSwingKeys?.(joint);
                    }
                  : undefined
              }
              onDelete={() => {
                props.onDeleteJoint(joint.id);
              }}
            />
          ))}
        </ul>
      )}
      <div className="mot-actions">
        <button
          type="button"
          className="mot-btn"
          data-testid="motion-panel-close"
          data-tooltip="Close (Esc)"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>
    </section>
  );
}
