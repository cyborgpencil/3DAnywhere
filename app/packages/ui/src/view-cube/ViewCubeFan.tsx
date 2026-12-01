import { useEffect, useRef, type ReactElement } from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';
import { VIEW_CUBE_FAN_SLOTS, px, type FanSlot, type FanSlotId } from './viewCubeLayout';

export type ViewToolsProps = {
  readonly onRoll: (sign: 1 | -1) => void;
  readonly onHome: () => void;
  readonly onFitAll: () => void;
  readonly onZoom: (scaleOut: boolean) => void;
  readonly onLookAt: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

type FanBtnMeta = {
  readonly label: string;
  readonly icon: UiIconName;
  readonly onClick: (shiftKey: boolean) => void;
  readonly onHold?: (() => void) | undefined;
};

const FAN_LONG_PRESS_MS = 450;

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
        label: 'Zoom in (hold or - to zoom out)',
        icon: 'zoomIn',
        onClick: () => {
          props.onZoom(false);
        },
        onHold: () => {
          props.onZoom(true);
        },
      };
    case 'iso':
      return { label: 'Isometric view', icon: 'iso', onClick: onIsoCorner };
    case 'roll-right':
      return {
        label: 'Roll 90° (hold or Shift+click CCW)',
        icon: 'rollRight',
        onClick: (shiftKey) => {
          props.onRoll(shiftKey ? -1 : 1);
        },
        onHold: () => {
          props.onRoll(-1);
        },
      };
  }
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
          }, FAN_LONG_PRESS_MS);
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
      onClick={(event) => {
        onButtonHint?.(null);
        if (heldRef.current) {
          heldRef.current = false;
          return;
        }
        meta.onClick(event.shiftKey);
      }}
    >
      <UiIcon name={meta.icon} size={19} strokeWidth={1.7} />
    </button>
  );
}

/** Six-button fan arc up and left of the view cube (main UI v2). */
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
      {VIEW_CUBE_FAN_SLOTS.map((slot) => (
        <FanButton
          key={slot.id}
          slot={slot}
          meta={fanMetaFor(slot.id, viewTools, onIsoCorner)}
          onButtonHint={onButtonHint}
        />
      ))}
    </div>
  );
}
