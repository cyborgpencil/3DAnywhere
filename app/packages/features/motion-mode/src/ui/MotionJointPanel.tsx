import type { ChangeEvent, ReactElement } from 'react';
import type { MotionJoint, MotionJointKind, NodeId, Vec3 } from '@3da/core';
import {
  applyJointPreset,
  draftProblem,
  frontPivotAnchor,
  jointKindLabel,
  poseRange,
  rearHingeAnchor,
  unitForJoint,
  type MotionAxisName,
  type MotionJointDraft,
  type MotionJointPreset,
  type MotionPartBounds,
  type MotionPartOption,
} from '../motionFormat';
import './motionPanels.css';

export type MotionJointPanelProps = {
  readonly draft: MotionJointDraft;
  readonly parts: readonly MotionPartOption[];
  readonly centers: Readonly<Record<NodeId, Vec3>>;
  readonly bounds?: Readonly<Record<NodeId, MotionPartBounds>> | undefined;
  readonly onChangeDraft: (draft: MotionJointDraft) => void;
  readonly onCreate: () => void;
  readonly onCancel: () => void;
};

type DraftEditor = {
  readonly draft: MotionJointDraft;
  readonly change: (patch: Partial<MotionJointDraft>) => void;
  readonly onReplaceDraft?: (draft: MotionJointDraft) => void;
};

const KINDS: readonly MotionJointKind[] = ['fixed', 'revolute', 'slider'];
const AXES: readonly MotionAxisName[] = ['x', 'y', 'z'];
const PRESETS: readonly { readonly id: MotionJointPreset; readonly label: string }[] = [
  { id: 'hinge', label: 'Hinge' },
  { id: 'latch', label: 'Latch' },
  { id: 'slider', label: 'Slider' },
  { id: 'custom', label: 'Custom' },
];

function Segmented<T extends string>(props: {
  readonly label: string;
  readonly value: T;
  readonly options: readonly { readonly id: T; readonly label: string }[];
  readonly testPrefix: string;
  readonly onChange: (id: T) => void;
}): ReactElement {
  return (
    <div className="mot-row">
      <span>{props.label}</span>
      <div className="mot-seg" role="group" aria-label={props.label}>
        {props.options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`mot-seg__btn${props.value === option.id ? ' mot-seg__btn--active' : ''}`}
            data-testid={`${props.testPrefix}-${option.id}`}
            aria-pressed={props.value === option.id}
            onClick={() => {
              props.onChange(option.id);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function PartSelect(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: string;
  readonly parts: readonly MotionPartOption[];
  readonly onChange: (id: NodeId) => void;
}): ReactElement {
  return (
    <label className="mot-row">
      <span>{props.label}</span>
      <select
        className="mot-select"
        data-testid={props.testId}
        value={props.value}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => {
          props.onChange(e.target.value);
        }}
      >
        <option value="">Pick a part</option>
        {props.parts.map((part) => (
          <option key={part.id} value={part.id}>
            {part.kind === 'component' ? `${part.name} (component)` : part.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberCell(props: {
  readonly testId: string;
  readonly label: string;
  readonly value: string | number;
  readonly onChange: (text: string) => void;
}): ReactElement {
  return (
    <label className="mot-cell">
      <span className="mot-cell__lab">{props.label}</span>
      <input
        type="text"
        inputMode="decimal"
        className="mot-input"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          props.onChange(e.target.value);
        }}
      />
    </label>
  );
}

function parseNumber(text: string, fallback: number): number {
  const v = Number(text);
  return text.trim() !== '' && Number.isFinite(v) ? v : fallback;
}

function AnchorFields(
  props: DraftEditor & {
    readonly centers: Readonly<Record<NodeId, Vec3>>;
    readonly bounds?: Readonly<Record<NodeId, MotionPartBounds>> | undefined;
  },
): ReactElement {
  const { draft, change } = props;
  const setAxis = (patch: Partial<Vec3>): void => {
    change({ anchor: { ...draft.anchor, ...patch } });
  };
  const childBounds = props.bounds?.[draft.childId];
  const presets: readonly (readonly [string, string, Vec3 | undefined, string])[] = [
    ['b', 'Part B', props.centers[draft.childId], 'Anchor at the centre of Part B'],
    ['a', 'Part A', props.centers[draft.parentId], 'Anchor at the centre of Part A'],
    ['o', 'Origin', { x: 0, y: 0, z: 0 }, 'Anchor at the origin'],
    [
      'rear-hinge',
      'Rear Hinge',
      childBounds ? rearHingeAnchor(childBounds) : undefined,
      'Snap anchor to rear +Y bottom hinge edge of Part B',
    ],
    [
      'front-pivot',
      'Front Pivot',
      childBounds ? frontPivotAnchor(childBounds) : undefined,
      'Snap anchor to front -Y bottom pivot edge of Part B',
    ],
  ];
  return (
    <>
      <div className="mot-row mot-row--wrap">
        <span>Anchor (mm)</span>
        <div className="mot-seg mot-seg--wrap">
          {presets.map(([id, label, at, tip]) => (
            <button
              key={id}
              type="button"
              className="mot-seg__btn"
              disabled={!at}
              data-testid={`motion-anchor-${id}`}
              data-tooltip={tip}
              onClick={() => {
                if (at) change({ anchor: at });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mot-cells">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <NumberCell
            key={axis}
            testId={`motion-anchor-${axis}`}
            label={axis.toUpperCase()}
            value={Number(draft.anchor[axis].toFixed(3))}
            onChange={(text) => {
              setAxis({ [axis]: parseNumber(text, draft.anchor[axis]) });
            }}
          />
        ))}
      </div>
    </>
  );
}

function PoseNowRow(props: DraftEditor): ReactElement {
  const { draft } = props;
  const limit = (text: string): number | null => (text.trim() === '' ? null : Number(text));
  const range = poseRange({
    kind: draft.kind,
    min: limit(draft.min),
    max: limit(draft.max),
  } as MotionJoint);
  return (
    <div className="mot-row">
      <span>Pose now</span>
      <input
        type="range"
        className="mot-range"
        data-testid="motion-draft-pose"
        min={Number.isFinite(range.min) ? range.min : -180}
        max={Number.isFinite(range.max) ? range.max : 180}
        step={0.5}
        value={draft.value}
        onChange={(e) => {
          props.change({ value: Number(e.target.value) });
        }}
      />
      <span className="mot-val">
        {draft.value.toFixed(1)}
        {unitForJoint(draft.kind)}
      </span>
    </div>
  );
}

function MovingJointFields(
  props: DraftEditor & {
    readonly centers: Readonly<Record<NodeId, Vec3>>;
    readonly bounds?: Readonly<Record<NodeId, MotionPartBounds>> | undefined;
  },
): ReactElement {
  const { draft, change } = props;
  const unit = unitForJoint(draft.kind);
  return (
    <>
      <Segmented
        label={draft.kind === 'slider' ? 'Travel' : 'Axis'}
        value={draft.axis}
        testPrefix="motion-axis"
        options={AXES.map((id) => ({ id, label: id.toUpperCase() }))}
        onChange={(axis) => {
          change({ axis });
        }}
      />
      <label className="mot-row mot-row--check">
        <span>Flip direction</span>
        <input
          type="checkbox"
          data-testid="motion-flip"
          checked={draft.flip}
          onChange={(e) => {
            change({ flip: e.target.checked });
          }}
        />
      </label>
      <AnchorFields draft={draft} change={change} centers={props.centers} bounds={props.bounds} />
      <div className="mot-cells">
        <NumberCell
          testId="motion-min"
          label={`Min ${unit}`}
          value={draft.min}
          onChange={(min) => {
            change({ min });
          }}
        />
        <NumberCell
          testId="motion-max"
          label={`Max ${unit}`}
          value={draft.max}
          onChange={(max) => {
            change({ max });
          }}
        />
      </div>
      <PoseNowRow draft={draft} change={change} />
      <label className="mot-row mot-row--check">
        <span>Add open &amp; close keys</span>
        <input
          type="checkbox"
          data-testid="motion-auto-keys"
          checked={Boolean(draft.autoKeys)}
          onChange={(e) => {
            change({ autoKeys: e.target.checked });
          }}
        />
      </label>
    </>
  );
}

function JointCoreFields(
  props: DraftEditor & {
    readonly parts: readonly MotionPartOption[];
    readonly centers: Readonly<Record<NodeId, Vec3>>;
    readonly bounds?: Readonly<Record<NodeId, MotionPartBounds>> | undefined;
  },
): ReactElement {
  const { draft, change } = props;
  return (
    <>
      <Segmented
        label="Preset"
        value={draft.preset ?? 'custom'}
        testPrefix="motion-preset"
        options={PRESETS}
        onChange={(preset) => {
          props.onReplaceDraft?.(applyJointPreset(draft, preset, props.bounds?.[draft.childId]));
        }}
      />
      <Segmented
        label="Type"
        value={draft.kind}
        testPrefix="motion-kind"
        options={KINDS.map((id) => ({ id, label: jointKindLabel(id) }))}
        onChange={(kind) => {
          change({ kind, axis: kind === 'slider' ? 'x' : draft.axis, preset: 'custom' });
        }}
      />
      <PartSelect
        label="Part A"
        testId="motion-part-a"
        value={draft.parentId}
        parts={props.parts}
        onChange={(id) => {
          change({ parentId: id });
        }}
      />
      <PartSelect
        label="Part B"
        testId="motion-part-b"
        value={draft.childId}
        parts={props.parts.filter((p) => p.id !== draft.parentId)}
        onChange={(id) => {
          change({ childId: id, anchor: props.centers[id] ?? draft.anchor });
        }}
      />
    </>
  );
}

/** The Joint card: type, Part A / Part B, axis, anchor, limits and a live `Pose now` preview. */
export function MotionJointPanel(props: MotionJointPanelProps): ReactElement {
  const { draft } = props;
  const problem = draftProblem(draft);
  const change = (patch: Partial<MotionJointDraft>): void => {
    props.onChangeDraft({ ...draft, ...patch });
  };
  return (
    <section
      className="mot-panel"
      data-testid="motion-joint-panel"
      aria-label="Joint"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onCancel();
        } else if (
          e.key === 'Enter' &&
          e.target instanceof HTMLElement &&
          e.target.tagName !== 'SELECT'
        ) {
          e.preventDefault();
          e.stopPropagation();
          if (!problem) props.onCreate();
        }
      }}
    >
      <div className="mot-panel__hd">
        <h3 className="mot-panel__title">Joint · {jointKindLabel(draft.kind)}</h3>
        <span className="mot-panel__sub">Pose</span>
      </div>
      <JointCoreFields
        draft={draft}
        change={change}
        onReplaceDraft={props.onChangeDraft}
        parts={props.parts}
        centers={props.centers}
        bounds={props.bounds}
      />
      {draft.kind === 'fixed' ? null : (
        <MovingJointFields
          draft={draft}
          change={change}
          onReplaceDraft={props.onChangeDraft}
          centers={props.centers}
          bounds={props.bounds}
        />
      )}
      {problem ? (
        <p className="mot-hint" data-testid="motion-joint-problem">
          {problem}
        </p>
      ) : null}
      <div className="mot-actions">
        <button
          type="button"
          className="mot-btn"
          data-testid="motion-joint-cancel"
          data-tooltip="Cancel (Esc)"
          onClick={props.onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="mot-btn mot-btn--primary"
          data-testid="motion-joint-create"
          data-tooltip={problem ?? 'Create joint (Enter)'}
          disabled={problem !== null}
          onClick={props.onCreate}
        >
          ✓ OK
        </button>
      </div>
    </section>
  );
}
