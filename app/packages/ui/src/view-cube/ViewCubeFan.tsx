import { useEffect, useRef, type ReactElement } from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';
import { VIEW_CUBE_FAN_SLOTS, fanButtonPosition, px, type FanSlotId } from './viewCubeLayout';

export type ViewToolsProps = {
  readonly projection: 'orthographic' | 'perspective';
  readonly onRoll: (sign: 1 | -1) => void;
  readonly onHome: () => void;
  readonly onFitAll: () => void;
  readonly onZoom: (scaleOut: boolean) => void;
  readonly onPanHint: () => void;
  readonly onToggleProjection: () => void;
  readonly onLookAt: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

type FanBtnMeta = {
  readonly label: string;
  readonly icon: UiIconName;
  readonly onClick: () => void;
  readonly onHold?: (() => void) | undefined;
  readonly ariaPressed?: boolean | undefined;
};

const ZOOM_LONG_PRESS_MS = 450;

function fanMetaFor(id: FanSlotId, props: ViewToolsProps, onIsoCorner: () => void): FanBtnMeta {
  switch (id) {
    case 'look-at':
      return { label: 'Look at sketch', icon: 'eye', onClick: props.onLookAt };
    case 'home':
      return { label: 'Home view', icon: 'home', onClick: props.onHome };
    case 'fit':
      return { label: 'Fit all', icon: 'fitAll', onClick: props.onFitAll };
    case 'zoom-in':
      return {
        label: 'Zoom in (hold to zoom out)',
        icon: 'zoomIn',
        onClick: () => {
          props.onZoom(false);
        },
        onHold: () => {
          props.onZoom(true);
        },
      };
    case 'zoom-out':
      return {
        label: 'Zoom out',
        icon: 'zoomOut',
        onClick: () => {
          props.onZoom(true);
        },
      };
    case 'projection':
      return {
        label:
          props.projection === 'orthographic'
            ? 'Orthographic (tap for Perspective)'
            : 'Perspective (tap for Orthographic)',
        icon: 'cube',
        onClick: props.onToggleProjection,
        ariaPressed: props.projection === 'orthographic',
      };
    case 'roll-right':
      return {
        label: 'Roll 90° clockwise',
        icon: 'rollRight',
        onClick: () => {
          props.onRoll(1);
        },
      };
    case 'roll-left':
      return {
        label: 'Roll 90° counter-clockwise',
        icon: 'rollLeft',
        onClick: () => {
          props.onRoll(-1);
        },
      };
    case 'pan':
      return {
        label: 'Pan (two fingers or Shift+middle mouse)',
        icon: 'pan',
        onClick: props.onPanHint,
      };
    case 'iso':
      return { label: 'Isometric view', icon: 'iso', onClick: onIsoCorner };
  }
}

function FanButton({
  id,
  left,
  top,
  meta,
  onButtonHint,
}: {
  readonly id: FanSlotId;
  readonly left: number;
  readonly top: number;
  readonly meta: FanBtnMeta;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heldRef = useRef(false);
  const clearTimer = (): void => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };
  useEffect(() => clearTimer, []);

  return (
    <button
      type="button"
      className={`vc-fan__btn${meta.ariaPressed ? ' vc-fan__btn--on' : ''}`}
      style={{ left: px(left), top: px(top) }}
      aria-label={meta.label}
      aria-pressed={meta.ariaPressed}
      data-tooltip={meta.label}
      data-testid={`view-cube-${id}`}
      onPointerEnter={() => {
        onButtonHint?.(meta.label);
      }}
      onPointerLeave={() => {
        clearTimer();
        onButtonHint?.(null);
      }}
      onPointerDown={() => {
        onButtonHint?.(meta.label);
        heldRef.current = false;
        clearTimer();
        if (meta.onHold) {
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            heldRef.current = true;
            meta.onHold?.();
          }, ZOOM_LONG_PRESS_MS);
        }
      }}
      onPointerUp={() => {
        clearTimer();
        onButtonHint?.(null);
      }}
      onPointerCancel={() => {
        clearTimer();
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
        if (heldRef.current) {
          heldRef.current = false;
          return;
        }
        meta.onClick();
      }}
    >
      <UiIcon name={meta.icon} size={18} strokeWidth={1.7} />
    </button>
  );
}

/** Fan of round view-tool buttons arranged up and left of the view cube (main UI v2). */
export function ViewCubeFan({
  viewTools,
  onIsoCorner,
  onButtonHint,
}: {
  readonly viewTools: ViewToolsProps;
  readonly onIsoCorner: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <div className="vc-fan" data-testid="view-tools" role="toolbar" aria-label="View tools">
      {VIEW_CUBE_FAN_SLOTS.map((slot) => {
        const pos = fanButtonPosition(slot.angleDeg, slot.radiusPx);
        return (
          <FanButton
            key={slot.id}
            id={slot.id}
            left={pos.x}
            top={pos.y}
            meta={fanMetaFor(slot.id, viewTools, onIsoCorner)}
            onButtonHint={onButtonHint}
          />
        );
      })}
    </div>
  );
}
