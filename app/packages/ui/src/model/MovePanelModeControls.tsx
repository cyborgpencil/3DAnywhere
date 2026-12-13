import { type ReactElement, type RefObject } from 'react';
import { mmToDisplay, type DisplayUnit, type Vec3, type Vec3Mm } from '@3da/core';
import type { NumberPadKey } from '../numberpad';
import { DialogNumericRow, DialogSegmentedRow } from '../popups/DialogControls';
import { OptionHelpBadge, type OptionHelpEntry } from '../popups/OptionHelp';
export { TransformOriginRow, type TransformOriginInfo } from './TransformOriginRow';

export type TransformMode = 'move' | 'rotate' | 'scale';
export type MoveSnapModeUi = 'off' | '1mm' | 'grid';
export type MoveFieldKey =
  | 'move-x'
  | 'move-y'
  | 'move-z'
  | 'move-rx'
  | 'move-ry'
  | 'move-rz'
  | 'move-sx'
  | 'move-sy'
  | 'move-sz';
export type MoveAxisKey = MoveFieldKey;

export type TransformFieldSharedProps = {
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly activeAxis?: 'x' | 'y' | 'z' | null | undefined;
  readonly applyDisabled: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly firstFieldRef?: RefObject<HTMLButtonElement | null> | undefined;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: MoveFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

const AXIS_ROWS: readonly {
  readonly axis: 'x' | 'y' | 'z';
  readonly key: MoveFieldKey;
  readonly label: string;
}[] = [
  { axis: 'x', key: 'move-x', label: 'X' },
  { axis: 'y', key: 'move-y', label: 'Y' },
  { axis: 'z', key: 'move-z', label: 'Z' },
];

const ROTATION_ROWS: readonly {
  readonly axis: 'x' | 'y' | 'z';
  readonly key: MoveFieldKey;
  readonly label: string;
}[] = [
  { axis: 'x', key: 'move-rx', label: 'Rx' },
  { axis: 'y', key: 'move-ry', label: 'Ry' },
  { axis: 'z', key: 'move-rz', label: 'Rz' },
];

const SCALE_ROWS: readonly {
  readonly axis: 'x' | 'y' | 'z';
  readonly key: MoveFieldKey;
  readonly label: string;
}[] = [
  { axis: 'x', key: 'move-sx', label: 'Sx' },
  { axis: 'y', key: 'move-sy', label: 'Sy' },
  { axis: 'z', key: 'move-sz', label: 'Sz' },
];

export function resolveTransformHelpEntry(key: string, displayUnit: DisplayUnit): OptionHelpEntry {
  const unitLabel = displayUnit === 'in' ? 'inches (in)' : 'millimetres (mm)';
  const map: Record<string, { readonly title: string; readonly text: string }> = {
    mode: {
      title: 'Transform modes',
      text: 'Switch between Move, Rotate, and Scale gizmos. Switching selected bodies auto-applies changes while keeping this panel open.',
    },
    delta: {
      title: `Translation (${unitLabel})`,
      text: `Move the selected object along X, Y, or Z in ${unitLabel}. Updates live when toggling mm/in.`,
    },
    rotation: {
      title: 'Rotation (degrees)',
      text: 'Rotate around the bounding-box center on Rx, Ry, or Rz in degrees (°).',
    },
    uniform: {
      title: 'Uniform scale lock',
      text: 'When On, Sx, Sy, and Sz stay linked for exact CAD solid scaling. Turn Off to preview non-uniform scaling.',
    },
    scale: {
      title: 'Scale factor (×)',
      text: 'Multiplier relative to 1.00× around the body center (0.05× to 100×).',
    },
    snap: {
      title: 'Transform snap',
      text: 'Snaps Move drags to grid or 1 mm (0.039 in), Rotate drags to 5°, and Scale drags to 0.05×. Hold Ctrl to bypass.',
    },
    origin: {
      title: 'Manipulation origin',
      text: 'Sets the pivot point for Move, Rotate, and Scale. Defaults to Selection center; use Pick Origin to click any snap target, vertex, or world origin.',
    },
  };
  const fallback = {
    title: 'Transform modes',
    text: 'Switch between Move, Rotate, and Scale gizmos. Switching selected bodies auto-applies changes while keeping this panel open.',
  };
  const found = map[key] ?? fallback;
  return { key, title: found.title, text: found.text };
}

export function isMoveKeyValid(key: string): key is MoveFieldKey {
  return (
    key === 'move-x' ||
    key === 'move-y' ||
    key === 'move-z' ||
    key === 'move-rx' ||
    key === 'move-ry' ||
    key === 'move-rz' ||
    key === 'move-sx' ||
    key === 'move-sy' ||
    key === 'move-sz'
  );
}

export function TransformHeader(props: {
  readonly editingName?: string | undefined;
  readonly targetName?: string | undefined;
  readonly noSelection?: boolean | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const title = props.editingName
    ? `${props.editingName.split(' · ')[0] ?? props.editingName} · editing`
    : 'Transform';
  const pillText = props.noSelection ? 'No selection' : props.targetName || 'Selection';
  return (
    <div className="move-panel__hd transform-header" data-testid="move-panel-header">
      <div className="transform-header__left">
        <span className="move-panel__hd-title">{title}</span>
        <span
          className={`transform-target-pill${props.noSelection ? ' transform-target-pill--empty' : ''}`}
          data-testid="transform-target-pill"
        >
          {pillText}
        </span>
      </div>
      <button
        type="button"
        className="transform-close"
        data-testid="move-close"
        aria-label="Close transform panel"
        data-tooltip="Close Transform (Esc)"
        onClick={props.onClose}
      >
        ✕
      </button>
    </div>
  );
}

export function TransformModeTabs(props: {
  readonly mode: TransformMode;
  readonly onChangeMode: (mode: TransformMode) => void;
  readonly activeHelpKey: string | null;
  readonly onToggleHelp: (key: string) => void;
}): ReactElement {
  const tabs: readonly {
    readonly id: TransformMode;
    readonly label: string;
    readonly tip: string;
  }[] = [
    { id: 'move', label: 'Move', tip: 'Move arrows & planes (G)' },
    { id: 'rotate', label: 'Rotate', tip: 'Rotate X/Y/Z rings' },
    { id: 'scale', label: 'Scale', tip: 'Scale X/Y/Z or Uniform' },
  ];
  return (
    <div className="transform-mode-row">
      <div
        className="transform-mode-tabs"
        role="group"
        aria-label="Transform mode"
        data-testid="transform-mode-tabs"
      >
        {tabs.map((tab) => {
          const selected = props.mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`transform-mode-tab${selected ? ' transform-mode-tab--on' : ''}`}
              aria-pressed={selected}
              data-testid={`move-mode-${tab.id}`}
              data-tooltip={tab.tip}
              onClick={() => {
                props.onChangeMode(tab.id);
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <OptionHelpBadge
        label="Transform modes"
        helpText="Switch between Move, Rotate, and Scale gizmos. Stays open when selecting other bodies."
        active={props.activeHelpKey === 'mode'}
        testId="transform-help-mode"
        onToggle={() => {
          props.onToggleHelp('mode');
        }}
      />
    </div>
  );
}

function snapOptionsFor(unit: DisplayUnit, mode: TransformMode) {
  const stepLabel =
    mode === 'rotate' ? '5°' : mode === 'scale' ? '0.05×' : unit === 'in' ? '0.039 in' : '1 mm';
  return [
    { value: 'off', label: 'Off', testId: 'move-snap-off' },
    { value: '1mm', label: stepLabel, testId: 'move-snap-1mm' },
    { value: 'grid', label: 'Grid', testId: 'move-snap-grid' },
  ] as const;
}

export function MoveSnapRow(props: {
  readonly snapMode: MoveSnapModeUi;
  readonly displayUnit: DisplayUnit;
  readonly mode?: TransformMode | undefined;
  readonly activeHelpKey?: string | null | undefined;
  readonly onToggleHelp?: ((key: string) => void) | undefined;
  readonly onSnapMode?: ((mode: MoveSnapModeUi) => void) | undefined;
}): ReactElement {
  const helpTrailing = props.onToggleHelp ? (
    <OptionHelpBadge
      label="Snap"
      helpText="Controls drag snapping step (Ctrl temporarily toggles snap)."
      active={props.activeHelpKey === 'snap'}
      testId="transform-help-snap"
      onToggle={() => {
        props.onToggleHelp?.('snap');
      }}
    />
  ) : undefined;
  return (
    <DialogSegmentedRow
      label="Snap"
      labelTrailing={helpTrailing}
      testId="move-snap"
      options={snapOptionsFor(props.displayUnit, props.mode ?? 'move')}
      selectedValue={props.snapMode}
      onSelect={(val) => {
        if (val === 'off' || val === '1mm' || val === 'grid') {
          props.onSnapMode?.(val);
        }
      }}
    />
  );
}

export function MoveUnlockRow(props: {
  readonly planeUnlock: { readonly unlocked: boolean; readonly onToggle: () => void };
}): ReactElement {
  return (
    <div className="move-unlock-row">
      <button
        type="button"
        className={`move-unlock-btn${props.planeUnlock.unlocked ? ' move-unlock-btn--active' : ''}`}
        data-testid="move-unlock-plane"
        aria-pressed={props.planeUnlock.unlocked}
        title="Unlock the sketch plane to move along Z or tilt in 3D"
        onClick={props.planeUnlock.onToggle}
      >
        {props.planeUnlock.unlocked ? 'Plane unlocked (Z/3D)' : 'Unlock plane (Z)'}
      </button>
    </div>
  );
}

export function MoveAxisRows(
  props: TransformFieldSharedProps & {
    readonly deltaMm?: Vec3Mm | undefined;
    readonly x?: number | undefined;
    readonly y?: number | undefined;
    readonly z?: number | undefined;
    readonly zEnabled: boolean;
    readonly activeHelpKey?: string | null | undefined;
    readonly onToggleHelp?: ((key: string) => void) | undefined;
  },
): ReactElement {
  const valueFor = (axis: 'x' | 'y' | 'z'): number | null => {
    if (axis === 'z' && !props.zEnabled) return null;
    if (props.deltaMm) return mmToDisplay(props.deltaMm[axis], props.displayUnit);
    return props[axis] ?? 0;
  };
  return (
    <>
      {AXIS_ROWS.map((row, idx) => (
        <DialogNumericRow
          key={row.key}
          fieldKey={row.key}
          label={row.label}
          tooltip={`Translate along ${row.label} (${props.displayUnit})`}
          labelTrailing={
            idx === 0 && props.onToggleHelp ? (
              <OptionHelpBadge
                label="Translation"
                helpText={`Distance along X/Y/Z in ${props.displayUnit}. Updates live with mm/in.`}
                active={props.activeHelpKey === 'delta'}
                testId="transform-help-delta"
                onToggle={() => {
                  props.onToggleHelp?.('delta');
                }}
              />
            ) : undefined
          }
          testId={row.key}
          inputTestId={`${row.key}-input`}
          buttonRef={idx === 0 ? props.firstFieldRef : undefined}
          value={valueFor(row.axis)}
          unit={props.displayUnit}
          precision={props.displayPrecision}
          readOnly={row.axis === 'z' && !props.zEnabled}
          fallbackZero={props.deltaMm !== undefined}
          highlighted={props.editingFieldKey === null && props.activeAxis === row.axis}
          isEditing={props.editingFieldKey === row.key}
          editingBuffer={props.editingBuffer}
          showKeypadButton={props.showKeypadButton}
          padVisible={props.padVisible}
          dialogRef={props.dialogRef}
          applyDisabled={props.applyDisabled}
          onApply={props.onApply}
          onTogglePad={props.onTogglePad}
          onOpenField={(k) => {
            if (isMoveKeyValid(k)) props.onOpenField(k);
          }}
          onPadKey={props.onPadKey}
          onPadNext={props.onPadNext}
          onPadDone={props.onPadDone}
        />
      ))}
    </>
  );
}

export function MoveRotationRows(
  props: TransformFieldSharedProps & {
    readonly rotationDeg?: Vec3 | undefined;
    readonly planeUnlocked?: boolean | undefined;
    readonly hasPlaneUnlock?: boolean | undefined;
    readonly activeHelpKey?: string | null | undefined;
    readonly onToggleHelp?: ((key: string) => void) | undefined;
  },
): ReactElement {
  const rotLocked = (axis: 'x' | 'y' | 'z'): boolean =>
    Boolean(props.hasPlaneUnlock && !props.planeUnlocked && axis !== 'z');
  return (
    <>
      {ROTATION_ROWS.map((row, idx) => (
        <DialogNumericRow
          key={row.key}
          fieldKey={row.key}
          label={row.label}
          tooltip={`Rotate around ${row.axis.toUpperCase()} axis (degrees)`}
          labelTrailing={
            idx === 0 && props.onToggleHelp ? (
              <OptionHelpBadge
                label="Rotation"
                helpText="Euler rotation angle in degrees around the target center."
                active={props.activeHelpKey === 'rotation'}
                testId="transform-help-rotation"
                onToggle={() => {
                  props.onToggleHelp?.('rotation');
                }}
              />
            ) : undefined
          }
          testId={row.key}
          inputTestId={`${row.key}-input`}
          buttonRef={idx === 0 ? props.firstFieldRef : undefined}
          value={rotLocked(row.axis) ? null : (props.rotationDeg?.[row.axis] ?? 0)}
          unit="°"
          precision={0.1}
          readOnly={rotLocked(row.axis)}
          fallbackZero={true}
          highlighted={props.editingFieldKey === null && props.activeAxis === row.axis}
          isEditing={props.editingFieldKey === row.key}
          editingBuffer={props.editingBuffer}
          showKeypadButton={props.showKeypadButton}
          padVisible={props.padVisible}
          dialogRef={props.dialogRef}
          applyDisabled={props.applyDisabled}
          onApply={props.onApply}
          onTogglePad={props.onTogglePad}
          onOpenField={(k) => {
            if (isMoveKeyValid(k)) props.onOpenField(k);
          }}
          onPadKey={props.onPadKey}
          onPadNext={props.onPadNext}
          onPadDone={props.onPadDone}
        />
      ))}
    </>
  );
}

function MoveScaleUniformRow(props: {
  readonly uniformScale: boolean;
  readonly onToggleUniformScale?: (() => void) | undefined;
  readonly activeHelpKey?: string | null | undefined;
  readonly onToggleHelp?: ((key: string) => void) | undefined;
}): ReactElement {
  return (
    <div className="dlg-row" data-tooltip="Link X, Y, Z scale factors equally">
      <span className="dlg-row__label dlg-row__label--with-help">
        <span>Uniform</span>
        {props.onToggleHelp ? (
          <OptionHelpBadge
            label="Uniform scale"
            helpText="Links Sx, Sy, and Sz for exact B-Rep solid scaling."
            active={props.activeHelpKey === 'uniform'}
            testId="transform-help-uniform"
            onToggle={() => {
              props.onToggleHelp?.('uniform');
            }}
          />
        ) : null}
      </span>
      <button
        type="button"
        className={`transform-uniform-btn${props.uniformScale ? ' transform-uniform-btn--on' : ''}`}
        aria-pressed={props.uniformScale}
        data-testid="move-scale-uniform"
        data-tooltip={
          props.uniformScale
            ? 'Uniform scale: On (linked)'
            : 'Uniform scale: Off (per-axis preview)'
        }
        onClick={props.onToggleUniformScale}
      >
        {props.uniformScale ? 'On' : 'Off'}
      </button>
    </div>
  );
}

export function MoveScaleRows(
  props: TransformFieldSharedProps & {
    readonly scale?: Vec3 | undefined;
    readonly uniformScale: boolean;
    readonly onToggleUniformScale?: (() => void) | undefined;
    readonly nonUniformCommitBlocked?: boolean | undefined;
    readonly activeHelpKey?: string | null | undefined;
    readonly onToggleHelp?: ((key: string) => void) | undefined;
  },
): ReactElement {
  return (
    <>
      <MoveScaleUniformRow
        uniformScale={props.uniformScale}
        onToggleUniformScale={props.onToggleUniformScale}
        activeHelpKey={props.activeHelpKey}
        onToggleHelp={props.onToggleHelp}
      />
      {SCALE_ROWS.map((row, idx) => (
        <DialogNumericRow
          key={row.key}
          fieldKey={row.key}
          label={row.label}
          tooltip={`Scale factor along ${row.axis.toUpperCase()} axis (×)`}
          labelTrailing={
            idx === 0 && props.onToggleHelp ? (
              <OptionHelpBadge
                label="Scale factor"
                helpText="Scale multiplier relative to 1.00× around the body center."
                active={props.activeHelpKey === 'scale'}
                testId="transform-help-scale"
                onToggle={() => {
                  props.onToggleHelp?.('scale');
                }}
              />
            ) : undefined
          }
          testId={row.key}
          inputTestId={`${row.key}-input`}
          buttonRef={idx === 0 ? props.firstFieldRef : undefined}
          value={props.scale?.[row.axis] ?? 1}
          unit="×"
          precision={0.01}
          fallbackZero={false}
          highlighted={props.editingFieldKey === null && props.activeAxis === row.axis}
          isEditing={props.editingFieldKey === row.key}
          editingBuffer={props.editingBuffer}
          showKeypadButton={props.showKeypadButton}
          padVisible={props.padVisible}
          dialogRef={props.dialogRef}
          applyDisabled={props.applyDisabled}
          onApply={props.onApply}
          onTogglePad={props.onTogglePad}
          onOpenField={(k) => {
            if (isMoveKeyValid(k)) props.onOpenField(k);
          }}
          onPadKey={props.onPadKey}
          onPadNext={props.onPadNext}
          onPadDone={props.onPadDone}
        />
      ))}
      {props.nonUniformCommitBlocked ? (
        <div className="transform-warn-note" data-testid="scale-nonuniform-note">
          Preview only — turn <strong>Uniform</strong> On to apply exact solid scaling.
        </div>
      ) : null}
    </>
  );
}
