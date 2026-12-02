import type { ReactElement } from 'react';
import type { CameraProjection } from '@3da/core';
import { UiIcon, type UiIconName } from '../components/Icons';
import {
  VIEW_CUBE_FAN_SLOTS,
  VIEW_CUBE_PROJECTION_SLOT,
  px,
  type FanSlot,
  type FanSlotId,
} from './viewCubeLayout';

export type ViewToolsProps = {
  readonly projection: CameraProjection;
  readonly onSetProjection: (projection: CameraProjection) => void;
  readonly onRoll: (sign: 1 | -1) => void;
  readonly onFitAll: () => void;
  readonly onLookAt: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

type FanBtnMeta = {
  readonly label: string;
  readonly icon: UiIconName;
  readonly onClick: () => void;
};

function fanMetaFor(id: FanSlotId, props: ViewToolsProps): FanBtnMeta {
  switch (id) {
    case 'look-at':
      return { label: 'Look at…', icon: 'lookAt', onClick: props.onLookAt };
    case 'fit':
      return { label: 'Fit all (F)', icon: 'fitAll', onClick: props.onFitAll };
    case 'roll-left':
      return {
        label: 'Rotate 90° CCW',
        icon: 'rollLeft',
        onClick: () => {
          props.onRoll(-1);
        },
      };
    case 'roll-right':
      return {
        label: 'Rotate 90° CW',
        icon: 'rollRight',
        onClick: () => {
          props.onRoll(1);
        },
      };
  }
}

const PROJECTION_SEGMENTS: readonly {
  readonly projection: CameraProjection;
  readonly id: 'ortho' | 'persp';
  readonly label: string;
  readonly tooltip: string;
  readonly ariaLabel: string;
}[] = [
  {
    projection: 'orthographic',
    id: 'ortho',
    label: 'Ortho',
    tooltip: 'Orthographic (P)',
    ariaLabel: 'Orthographic projection (P)',
  },
  {
    projection: 'perspective',
    id: 'persp',
    label: 'Persp',
    tooltip: 'Perspective (P)',
    ariaLabel: 'Perspective projection (P)',
  },
];

function ProjectionToggle({
  projection,
  onSetProjection,
  onButtonHint,
}: {
  readonly projection: CameraProjection;
  readonly onSetProjection: (projection: CameraProjection) => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <div
      className="vc-seg"
      data-testid="view-cube-projection"
      role="group"
      aria-label="Projection"
      style={{
        left: px(VIEW_CUBE_PROJECTION_SLOT.x),
        top: px(VIEW_CUBE_PROJECTION_SLOT.y),
        width: px(VIEW_CUBE_PROJECTION_SLOT.width),
        height: px(VIEW_CUBE_PROJECTION_SLOT.height),
      }}
    >
      {PROJECTION_SEGMENTS.map((seg) => {
        const active = projection === seg.projection;
        return (
          <button
            key={seg.id}
            type="button"
            className={`vc-seg__btn${active ? ' vc-seg__btn--on' : ''}`}
            data-testid={`view-cube-${seg.id}`}
            aria-label={seg.ariaLabel}
            data-tooltip={seg.tooltip}
            aria-pressed={active}
            onPointerEnter={() => {
              onButtonHint?.(seg.tooltip);
            }}
            onPointerLeave={() => {
              onButtonHint?.(null);
            }}
            onPointerDown={() => {
              onButtonHint?.(seg.tooltip);
            }}
            onPointerUp={() => {
              onButtonHint?.(null);
            }}
            onPointerCancel={() => {
              onButtonHint?.(null);
            }}
            onFocus={() => {
              onButtonHint?.(seg.tooltip);
            }}
            onBlur={() => {
              onButtonHint?.(null);
            }}
            onClick={() => {
              onButtonHint?.(null);
              onSetProjection(seg.projection);
            }}
          >
            {seg.label}
          </button>
        );
      })}
    </div>
  );
}

function FanButton({
  slot,
  meta,
  onButtonHint,
}: {
  readonly slot: FanSlot;
  readonly meta: FanBtnMeta;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <button
      type="button"
      className="vc-fan__btn"
      style={{
        left: px(slot.x),
        top: px(slot.y),
        width: px(slot.sizePx),
        height: px(slot.sizePx),
      }}
      aria-label={meta.label}
      data-tooltip={meta.label}
      data-testid={`view-cube-${slot.id}`}
      onPointerEnter={() => {
        onButtonHint?.(meta.label);
      }}
      onPointerLeave={() => {
        onButtonHint?.(null);
      }}
      onPointerDown={() => {
        onButtonHint?.(meta.label);
      }}
      onPointerUp={() => {
        onButtonHint?.(null);
      }}
      onPointerCancel={() => {
        onButtonHint?.(null);
      }}
      onFocus={() => {
        onButtonHint?.(meta.label);
      }}
      onBlur={() => {
        onButtonHint?.(null);
      }}
      onClick={() => {
        onButtonHint?.(null);
        meta.onClick();
      }}
    >
      <UiIcon name={meta.icon} size={19} strokeWidth={1.7} />
    </button>
  );
}

/** Fan arc up and left of the view cube: Ortho|Persp toggle, 90° CCW, 90° CW, Fit, Look at…. */
export function ViewCubeFan({
  viewTools,
  onButtonHint,
}: {
  readonly viewTools: ViewToolsProps;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <div className="vc-fan" data-testid="view-tools" role="toolbar" aria-label="View tools">
      <ProjectionToggle
        projection={viewTools.projection}
        onSetProjection={viewTools.onSetProjection}
        onButtonHint={onButtonHint}
      />
      {VIEW_CUBE_FAN_SLOTS.map((slot) => (
        <FanButton
          key={slot.id}
          slot={slot}
          meta={fanMetaFor(slot.id, viewTools)}
          onButtonHint={onButtonHint}
        />
      ))}
    </div>
  );
}
