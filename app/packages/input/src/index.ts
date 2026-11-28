export type {
  RawKeySample,
  RawPointerDevice,
  RawPointerPhase,
  RawPointerSample,
  RawWheelSample,
} from './pointer/types';

export { attachCanvasInput, type AttachCanvasInputOptions } from './pointer/attachInput';

export {
  DEFAULT_DOUBLE_TAP_DISTANCE_PX,
  DEFAULT_DOUBLE_TAP_INTERVAL_MS,
  DEFAULT_INPUT_PROFILES,
  DEFAULT_PALM_REJECTION_COOLDOWN_MS,
  getInputProfile,
  type InputProfile,
} from './profiles/profiles';

export { DEFAULT_KEYMAP, resolveKeyAction, type KeyBinding } from './keymap/keymap';

export {
  createInputNormalizer,
  type InputNormalizer,
  type InputNormalizerOptions,
} from './gestures/normalizer';

export {
  DEFAULT_MAX_POINTER_TRACE_EVENTS,
  attachPointerTrace,
  collectDeviceInfo,
  formatDeviceInfoEntries,
  summarizePointerTrace,
  trimPointerTraceEvents,
  type DeviceInfoRow,
  type PointerTraceCounts,
  type PointerTraceDeviceKind,
  type PointerTraceEvent,
  type PointerTraceEventKind,
  type PointerTraceSummary,
  type SpikeDeviceInfo,
} from './pointer/pointerTrace';
