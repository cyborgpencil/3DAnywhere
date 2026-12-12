import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  displayToMm,
  mmToDisplay,
  roundToPrecision,
  type DisplayUnit,
  type Tool,
  type UnitSettings,
} from '@3da/core';
import { setSnapGridSize } from '@3da/sketch';
import {
  getNextNumericFieldKey,
  openNumberPad,
  parseNumberPadValue,
  pressNumberPadKey,
  type NumberPadFieldSpec,
  type NumberPadKey,
  type NumberPadState,
} from '@3da/ui';
import { type AppRuntime } from './runtime';

export type PendingLeave =
  { readonly kind: 'deactivate' } | { readonly kind: 'activate'; readonly toolId: string } | null;

export type CustomNumberPadBridge = {
  readonly isActive: () => boolean;
  readonly getFieldKeys?: (() => readonly string[]) | undefined;
  readonly getSpec: (key: string) => NumberPadFieldSpec | null;
  readonly applyValue: (key: string, value: number) => void;
};

function buildNumberPadSpec(
  key: string,
  activeTool: Tool | null,
  paramValues: Readonly<Record<string, { readonly value: unknown }>>,
  units: UnitSettings,
  gridSizeMm: number,
): NumberPadFieldSpec | null {
  if (key === 'snapGridSize') {
    return {
      key,
      label: 'Grid',
      unit: units.displayUnit,
      precision: units.precision,
      allowNegative: false,
      min: mmToDisplay(0.1, units.displayUnit),
      initialValue: mmToDisplay(gridSizeMm, units.displayUnit),
    };
  }
  const param = activeTool?.params.find((p) => p.key === key);
  if (!param || param.kind === 'boolean' || param.kind === 'enum') {
    return null;
  }
  const rawVal = paramValues[key]?.value;
  if (param.key === 'precision') {
    return {
      key: param.key,
      label: param.label,
      unit: units.displayUnit,
      precision: 0.001,
      allowNegative: false,
      min: param.min ?? 0.001,
      max: param.max ?? 1,
      initialValue: typeof rawVal === 'number' ? rawVal : units.precision,
    };
  }
  if (param.kind === 'angle') {
    return {
      key: param.key,
      label: param.label,
      unit: '°',
      precision: 0.01,
      allowNegative: param.min === undefined || param.min < 0,
      min: param.min,
      max: param.max,
      initialValue: typeof rawVal === 'number' ? rawVal : null,
    };
  }
  const minVal =
    param.kind === 'length' && param.min !== undefined
      ? mmToDisplay(Math.max(0.01, param.min), units.displayUnit)
      : param.min;
  const maxVal =
    param.kind === 'length' && param.max !== undefined
      ? mmToDisplay(param.max, units.displayUnit)
      : param.max;
  return {
    key: param.key,
    label: param.label,
    unit: param.kind === 'length' ? units.displayUnit : '',
    precision: param.key === 'sides' ? 1 : units.precision,
    allowNegative: param.min === undefined || param.min < 0,
    min: minVal,
    max: maxVal,
    initialValue:
      typeof rawVal === 'number'
        ? param.kind === 'length'
          ? mmToDisplay(rawVal, units.displayUnit)
          : rawVal
        : null,
  };
}

function findActiveBridge(
  bridges: readonly CustomNumberPadBridge[] | undefined,
): CustomNumberPadBridge | undefined {
  return bridges?.find((b) => b.isActive());
}

function applyParsedValue(
  runtime: AppRuntime,
  fieldKey: string,
  value: number,
  customBridge?: readonly CustomNumberPadBridge[],
): void {
  if (fieldKey === 'snapGridSize') {
    const mm = displayToMm(value, runtime.store.getDocument().units.displayUnit);
    runtime.snapSettings.update((s) => setSnapGridSize(s, mm));
    return;
  }
  const activeBridge = findActiveBridge(customBridge);
  if (activeBridge) {
    activeBridge.applyValue(fieldKey, value);
    return;
  }
  const param = runtime.toolManager.getActiveTool()?.params.find((p) => p.key === fieldKey);
  const units = runtime.store.getDocument().units;
  const storedValue = param?.kind === 'length' ? displayToMm(value, units.displayUnit) : value;
  runtime.toolManager.setParam(fieldKey, storedValue);
}

function resolveFieldSpec(
  runtime: AppRuntime,
  key: string,
  customBridge?: readonly CustomNumberPadBridge[],
): NumberPadFieldSpec | null {
  const activeBridge = findActiveBridge(customBridge);
  if (activeBridge) {
    const customSpec = activeBridge.getSpec(key);
    if (customSpec) return customSpec;
  }
  return buildNumberPadSpec(
    key,
    runtime.toolManager.getActiveTool(),
    runtime.toolManager.getSnapshot().paramValues,
    runtime.store.getDocument().units,
    runtime.snapSettings.getSettings().gridSizeMm,
  );
}

function usePadActionCallbacks(deps: {
  readonly runtime: AppRuntime;
  readonly numericFieldKeys: readonly string[];
  readonly customBridge?: readonly CustomNumberPadBridge[] | undefined;
  readonly padStateRef: { current: NumberPadState | null };
  readonly setPadState: Dispatch<SetStateAction<NumberPadState | null>>;
  readonly setPadVisible: Dispatch<SetStateAction<boolean>>;
  readonly commitPadBuffer: (state: NumberPadState | null) => void;
  readonly openWithSpec: (spec: NumberPadFieldSpec | null) => void;
}) {
  const { runtime, numericFieldKeys, customBridge, padStateRef, setPadState, setPadVisible } = deps;
  const openField = useCallback(
    (key: string) => {
      if (padStateRef.current && padStateRef.current.fieldKey !== key) {
        deps.commitPadBuffer(padStateRef.current);
      }
      deps.openWithSpec(resolveFieldSpec(runtime, key, customBridge));
    },
    [customBridge, deps, padStateRef, runtime],
  );
  const handlePadKey = useCallback(
    (key: NumberPadKey) => {
      const curr = padStateRef.current;
      if (!curr) return;
      const next = pressNumberPadKey(curr, key);
      padStateRef.current = next;
      setPadState(next);
      const parsed = parseNumberPadValue(next.buffer, next.min, next.max);
      if (parsed !== null) applyParsedValue(runtime, next.fieldKey, parsed, customBridge);
    },
    [customBridge, padStateRef, runtime, setPadState],
  );
  const handlePadNext = useCallback(() => {
    const curr = padStateRef.current;
    deps.commitPadBuffer(curr);
    const activeBridge = findActiveBridge(customBridge);
    const keys = activeBridge ? (activeBridge.getFieldKeys?.() ?? []) : numericFieldKeys;
    const nextKey =
      curr && curr.fieldKey !== 'snapGridSize' && keys.length > 1
        ? getNextNumericFieldKey(keys, curr.fieldKey)
        : null;
    padStateRef.current = null;
    if (nextKey) openField(nextKey);
    else {
      setPadVisible(false);
      setPadState(null);
    }
  }, [customBridge, deps, numericFieldKeys, openField, padStateRef, setPadState, setPadVisible]);
  const handlePadDone = useCallback(() => {
    deps.commitPadBuffer(padStateRef.current);
    padStateRef.current = null;
    setPadVisible(false);
    setPadState(null);
  }, [deps, padStateRef, setPadState, setPadVisible]);
  return { openField, handlePadKey, handlePadNext, handlePadDone };
}

function usePadVisibilityCallbacks(deps: {
  readonly runtime: AppRuntime;
  readonly customBridge?: readonly CustomNumberPadBridge[] | undefined;
  readonly padStateRef: { current: NumberPadState | null };
  readonly padPinnedRef: { current: boolean };
  readonly setPadState: Dispatch<SetStateAction<NumberPadState | null>>;
  readonly setPadVisible: Dispatch<SetStateAction<boolean>>;
  readonly commitPadBuffer: (state: NumberPadState | null) => void;
}) {
  const {
    runtime,
    customBridge,
    padStateRef,
    padPinnedRef,
    setPadState,
    setPadVisible,
    commitPadBuffer,
  } = deps;
  const clearPad = useCallback(() => {
    padPinnedRef.current = false;
    padStateRef.current = null;
    setPadVisible(false);
    setPadState(null);
  }, [padPinnedRef, padStateRef, setPadState, setPadVisible]);
  const flushPad = useCallback(() => {
    commitPadBuffer(padStateRef.current);
    padPinnedRef.current = false;
    padStateRef.current = null;
    setPadVisible(false);
    setPadState(null);
  }, [commitPadBuffer, padPinnedRef, padStateRef, setPadState, setPadVisible]);
  const cancelPad = useCallback(() => {
    const curr = padStateRef.current;
    if (curr && !curr.replaceOnFirstDigit && curr.initialValue !== null) {
      applyParsedValue(runtime, curr.fieldKey, curr.initialValue, customBridge);
    }
    padStateRef.current = null;
    setPadVisible(false);
    setPadState(null);
  }, [customBridge, padStateRef, runtime, setPadState, setPadVisible]);
  const hidePadOnly = useCallback(() => {
    padPinnedRef.current = false;
    setPadVisible(false);
  }, [padPinnedRef, setPadVisible]);
  const togglePadVisible = useCallback(() => {
    setPadVisible((v) => {
      const next = !v;
      padPinnedRef.current = next;
      return next;
    });
  }, [padPinnedRef, setPadVisible]);
  return { clearPad, flushPad, cancelPad, hidePadOnly, togglePadVisible };
}

function convertOpenPadUnit(
  curr: NumberPadState | null,
  docUnits: { readonly displayUnit: DisplayUnit; readonly precision: number },
  runtime: AppRuntime,
  customBridge?: readonly CustomNumberPadBridge[],
): NumberPadState | null {
  if (!curr || (curr.unit !== 'mm' && curr.unit !== 'in') || curr.unit === docUnits.displayUnit) {
    return null;
  }
  const oldUnit: DisplayUnit = curr.unit;
  const nextUnit = docUnits.displayUnit;
  const nextSpec = resolveFieldSpec(runtime, curr.fieldKey, customBridge);
  if (curr.replaceOnFirstDigit && nextSpec) {
    return openNumberPad(nextSpec);
  }
  const parsed = parseNumberPadValue(curr.buffer, curr.min, curr.max);
  const converted =
    parsed !== null
      ? roundToPrecision(mmToDisplay(displayToMm(parsed, oldUnit), nextUnit), docUnits.precision)
      : null;
  const nextBuffer = converted !== null ? String(converted) : curr.buffer;
  return {
    ...curr,
    unit: nextUnit,
    precision: docUnits.precision,
    min:
      nextSpec?.min ??
      (curr.min !== undefined ? mmToDisplay(displayToMm(curr.min, oldUnit), nextUnit) : undefined),
    max:
      nextSpec?.max ??
      (curr.max !== undefined ? mmToDisplay(displayToMm(curr.max, oldUnit), nextUnit) : undefined),
    initialValue:
      nextSpec?.initialValue ??
      (curr.initialValue !== null
        ? mmToDisplay(displayToMm(curr.initialValue, oldUnit), nextUnit)
        : null),
    buffer: nextBuffer,
  };
}

/** Manages the Step 1 & Step 2 NumberPad open/visibility/buffer/commit/next lifecycle. */
export function useNumberPadControls(
  runtime: AppRuntime,
  numericFieldKeys: readonly string[],
  customBridge?: readonly CustomNumberPadBridge[],
  dialogScopeKey?: string,
) {
  const [padState, setPadState] = useState<NumberPadState | null>(null);
  const padStateRef = useRef<NumberPadState | null>(null);
  const [padVisible, setPadVisible] = useState(false);
  const padPinnedRef = useRef(false);

  useEffect(() => {
    padPinnedRef.current = false;
  }, [dialogScopeKey]);

  const docUnits = useSyncExternalStore(
    runtime.store.subscribe,
    () => runtime.store.getSnapshot().units,
  );

  useEffect(() => {
    const nextState = convertOpenPadUnit(padStateRef.current, docUnits, runtime, customBridge);
    if (!nextState) return;
    padStateRef.current = nextState;
    setPadState(nextState);
  }, [customBridge, docUnits, runtime]);

  const commitPadBuffer = useCallback(
    (state: NumberPadState | null) => {
      if (!state || state.replaceOnFirstDigit) return;
      const parsed = parseNumberPadValue(state.buffer, state.min, state.max);
      if (parsed !== null) applyParsedValue(runtime, state.fieldKey, parsed, customBridge);
    },
    [customBridge, runtime],
  );
  const openWithSpec = useCallback(
    (spec: NumberPadFieldSpec | null) => {
      if (!spec) return;
      const next = openNumberPad(spec);
      padStateRef.current = next;
      setPadState(next);
      setPadVisible(runtime.getLastInputDevice() !== 'mouse' || padPinnedRef.current);
    },
    [runtime],
  );
  const actions = usePadActionCallbacks({
    runtime,
    numericFieldKeys,
    customBridge,
    padStateRef,
    setPadState,
    setPadVisible,
    commitPadBuffer,
    openWithSpec,
  });
  const visibility = usePadVisibilityCallbacks({
    runtime,
    customBridge,
    padStateRef,
    padPinnedRef,
    setPadState,
    setPadVisible,
    commitPadBuffer,
  });

  return {
    padState,
    padVisible,
    ...visibility,
    openFieldWithSpec: openWithSpec,
    ...actions,
  };
}

export { useRuntimeActionHooks } from './sketchRuntimeActions';
