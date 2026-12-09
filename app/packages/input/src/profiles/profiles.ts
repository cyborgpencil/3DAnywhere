import type { RawPointerDevice } from '../pointer/types';

export const DEFAULT_PALM_REJECTION_COOLDOWN_MS = 350;
export const DEFAULT_DOUBLE_TAP_INTERVAL_MS = 300;
export const DEFAULT_DOUBLE_TAP_DISTANCE_PX = 16;

export type InputProfile = {
  readonly device: RawPointerDevice;
  readonly supportsHover: boolean;
  readonly dragThresholdPx: number;
  readonly primaryDragWithoutTool: 'orbit' | 'select-or-none';
  readonly middleDragAction: 'orbit' | 'none';
  readonly shiftMiddleDragAction: 'pan' | 'none';
  readonly ctrlMiddleDragAction?: 'zoom' | 'none' | undefined;
  readonly emulateThreeButtonMouse?: boolean | undefined;
  readonly wheelZooms: boolean;
  readonly twoFingerPanZoom: boolean;
  readonly twoFingerDragAction?: 'pan' | 'orbit' | undefined;
  readonly threeFingerPan?: boolean | undefined;
};

export const DEFAULT_INPUT_PROFILES: Readonly<Record<RawPointerDevice, InputProfile>> = {
  mouse: {
    device: 'mouse',
    supportsHover: true,
    dragThresholdPx: 4,
    primaryDragWithoutTool: 'select-or-none',
    middleDragAction: 'orbit',
    shiftMiddleDragAction: 'pan',
    wheelZooms: true,
    twoFingerPanZoom: false,
  },
  touch: {
    device: 'touch',
    supportsHover: false,
    dragThresholdPx: 8,
    primaryDragWithoutTool: 'orbit',
    middleDragAction: 'none',
    shiftMiddleDragAction: 'none',
    wheelZooms: false,
    twoFingerPanZoom: true,
  },
  pen: {
    device: 'pen',
    supportsHover: true,
    dragThresholdPx: 5,
    primaryDragWithoutTool: 'orbit',
    middleDragAction: 'none',
    shiftMiddleDragAction: 'none',
    wheelZooms: false,
    twoFingerPanZoom: false,
  },
};

/** Returns the effective input profile for a device, with optional field overrides. */
export function getInputProfile(
  device: RawPointerDevice,
  overrides?: Partial<Record<RawPointerDevice, Partial<InputProfile>>>,
): InputProfile {
  const base = DEFAULT_INPUT_PROFILES[device];
  const patch = overrides?.[device];
  return patch ? { ...base, ...patch, device } : base;
}
