export type {
  RawKeySample,
  RawPointerDevice,
  RawPointerPhase,
  RawPointerSample,
  RawWheelSample,
} from './pointer/types';

export {
  attachCanvasInput,
  type AttachCanvasInputOptions,
  type AttachCanvasLongPressOptions,
} from './pointer/attachInput';

export {
  LONG_PRESS_CONTEXTMENU_SUPPRESS_MS,
  LONG_PRESS_FEEDBACK_DELAY_MS,
  LONG_PRESS_HOLD_MS,
  LONG_PRESS_MAX_TRAVEL_PX,
  createLongPressRecognizer,
  type LongPressEvent,
  type LongPressFeedback,
  type LongPressRecognizer,
  type LongPressRecognizerOptions,
  type LongPressTimerApi,
} from './gestures/longPress';

export {
  DEFAULT_DOUBLE_TAP_DISTANCE_PX,
  DEFAULT_DOUBLE_TAP_INTERVAL_MS,
  DEFAULT_INPUT_PROFILES,
  DEFAULT_PALM_REJECTION_COOLDOWN_MS,
  getInputProfile,
  type InputProfile,
} from './profiles/profiles';

export {
  BLENDER_EXTRA_KEYMAP,
  NAVIGATION_PRESETS,
  resolveNavigationConfig,
  type NavigationBindingRow,
  type NavigationPresetSpec,
  type ResolvedNavigationConfig,
} from './profiles/navigationPresets';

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
