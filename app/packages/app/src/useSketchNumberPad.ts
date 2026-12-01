import { useCallback, useEffect, useState } from 'react';
import {
  displayToMm,
  mmToDisplay,
  type AppActionId,
  type ParamFieldState,
  type PreviewGeometry,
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
  type OpenMenuKind,
} from '@3da/ui';
import { ACTION_TO_TOOL_ID, type AppRuntime } from './runtime';
import { applyClusterZoom, applyToggleProjection } from './sketchViewCubeHandlers';
import { canShrinkOnEmptyTap, isSessionReadyToApply } from './sketchViewModel';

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
      unit: 'mm',
      precision: 0.01,
      allowNegative: false,
      min: 0.1,
      initialValue: gridSizeMm,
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
    precision: units.precision,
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
    runtime.snapSettings.update((s) => setSnapGridSize(s, value));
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

/** Manages the Step 1 & Step 2 NumberPad open/buffer/commit/next lifecycle. */
export function useNumberPadControls(
  runtime: AppRuntime,
  numericFieldKeys: readonly string[],
  customBridge?: readonly CustomNumberPadBridge[],
) {
  const [padState, setPadState] = useState<NumberPadState | null>(null);

  const commitPadBuffer = useCallback(
    (state: NumberPadState | null) => {
      if (!state) return;
      const parsed = parseNumberPadValue(state.buffer, state.min, state.max);
      if (parsed !== null) {
        applyParsedValue(runtime, state.fieldKey, parsed, customBridge);
      }
    },
    [customBridge, runtime],
  );

  const openFieldWithSpec = useCallback((spec: NumberPadFieldSpec | null) => {
    if (spec) setPadState(openNumberPad(spec));
  }, []);

  const openField = useCallback(
    (key: string) => {
      const spec = resolveFieldSpec(runtime, key, customBridge);
      if (spec) setPadState(openNumberPad(spec));
    },
    [customBridge, runtime],
  );

  const handlePadKey = useCallback(
    (key: NumberPadKey) => {
      setPadState((curr) => {
        if (!curr) return null;
        const next = pressNumberPadKey(curr, key);
        const parsed = parseNumberPadValue(next.buffer, next.min, next.max);
        if (parsed !== null) {
          applyParsedValue(runtime, next.fieldKey, parsed, customBridge);
        }
        return next;
      });
    },
    [customBridge, runtime],
  );

  const handlePadNext = useCallback(() => {
    commitPadBuffer(padState);
    if (!padState || padState.fieldKey === 'snapGridSize') {
      setPadState(null);
      return;
    }
    const activeBridge = findActiveBridge(customBridge);
    const keys = activeBridge ? (activeBridge.getFieldKeys?.() ?? []) : numericFieldKeys;
    if (keys.length <= 1) {
      setPadState(null);
      return;
    }
    const nextKey = getNextNumericFieldKey(keys, padState.fieldKey);
    if (nextKey) openField(nextKey);
  }, [commitPadBuffer, customBridge, numericFieldKeys, openField, padState]);

  const handlePadDone = useCallback(() => {
    commitPadBuffer(padState);
    setPadState(null);
  }, [commitPadBuffer, padState]);

  return {
    padState,
    clearPad: useCallback(() => {
      setPadState(null);
    }, []),
    flushPad: useCallback(() => {
      commitPadBuffer(padState);
      setPadState(null);
    }, [commitPadBuffer, padState]),
    openField,
    openFieldWithSpec,
    handlePadKey,
    handlePadNext,
    handlePadDone,
  };
}

type RuntimeActionHookDeps = {
  readonly runtime: AppRuntime;
  readonly activeTool: Tool | null;
  readonly hasActiveSketch: boolean;
  readonly canExtrude: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly openMenu: OpenMenuKind;
  readonly outlinerOpen: boolean;
  readonly popupCollapsed: boolean;
  readonly leaveAppPromptOpen: boolean;
  readonly pendingLeave: PendingLeave;
  readonly blockedMovePromptOpen?: boolean | undefined;
  readonly padOpen: boolean;
  readonly editingDimActive: boolean;
  readonly extrudeOpen: boolean;
  readonly canApplyExtrude: boolean;
  readonly hasSelectedConstraint: boolean;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly preview: PreviewGeometry | null;
  readonly setOpenMenu: (m: OpenMenuKind) => void;
  readonly setPopupCollapsed: (v: boolean) => void;
  readonly setLeaveAppPromptOpen: (v: boolean) => void;
  readonly setPendingLeave: (v: PendingLeave) => void;
  readonly applyBlockedMoveFix?: (() => void) | undefined;
  readonly dismissBlockedMoveFix?: (() => void) | undefined;
  readonly clearPad: () => void;
  readonly clearConstraintSelection: () => void;
  readonly deleteSelectedConstraint: () => boolean;
  readonly applyEditDimension: () => void;
  readonly cancelEditDimension: () => void;
  readonly applyExtrude: () => void;
  readonly cancelExtrude: () => void;
  readonly requestLeaveOrSwitch: (toolId: string | null) => void;
  readonly handleApply: () => void;
  readonly handleCancel: () => void;
  readonly handleUndo: () => void;
  readonly handleRedo: () => void;
  readonly onCloseOutliner: () => void;
  readonly onExportProject?: (() => void) | undefined;
  readonly onExtrudeTap?: (() => void) | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
};

function handleEscapeAction(deps: RuntimeActionHookDeps): boolean {
  if (deps.leaveAppPromptOpen) deps.setLeaveAppPromptOpen(false);
  else if (deps.pendingLeave !== null) deps.setPendingLeave(null);
  else if (deps.blockedMovePromptOpen) deps.dismissBlockedMoveFix?.();
  else if (deps.padOpen) deps.clearPad();
  else if (deps.editingDimActive) deps.cancelEditDimension();
  else if (deps.extrudeOpen) deps.cancelExtrude();
  else if (deps.hasSelectedConstraint) deps.clearConstraintSelection();
  else if (deps.openMenu !== 'none') deps.setOpenMenu('none');
  else if (deps.outlinerOpen) deps.onCloseOutliner();
  else if (deps.activeTool !== null) deps.requestLeaveOrSwitch(null);
  else return false;
  return true;
}

function handleSessionKeyboardAction(deps: RuntimeActionHookDeps, action: AppActionId): boolean {
  if (action === 'session.apply') {
    if (deps.blockedMovePromptOpen) {
      deps.applyBlockedMoveFix?.();
      return true;
    }
    if (deps.editingDimActive) {
      deps.applyEditDimension();
      return true;
    }
    if (deps.extrudeOpen) {
      if (!deps.canApplyExtrude) return false;
      deps.applyExtrude();
      return true;
    }
    if (
      !deps.activeTool ||
      !isSessionReadyToApply(deps.activeTool.id, deps.paramValues, deps.preview)
    ) {
      return false;
    }
    deps.handleApply();
    return true;
  }
  if (action === 'session.cancel') {
    if (deps.editingDimActive) deps.cancelEditDimension();
    else if (deps.extrudeOpen) deps.cancelExtrude();
    else if (deps.activeTool !== null) deps.handleCancel();
    else return false;
    return true;
  }
  return false;
}

function handleRuntimeKeyboardAction(deps: RuntimeActionHookDeps, action: AppActionId): boolean {
  if (action === 'tool.leave') {
    return handleEscapeAction(deps);
  }
  if (deps.padOpen) {
    return false;
  }
  if (action === 'view.toggleProjection') {
    applyToggleProjection(deps.runtime);
    return true;
  }
  if (action === 'view.zoomOut') {
    applyClusterZoom(deps.runtime, true);
    return true;
  }
  const mapped = ACTION_TO_TOOL_ID[action];
  if (mapped) {
    if (!deps.hasActiveSketch) return false;
    deps.dismissBlockedMoveFix?.();
    deps.cancelEditDimension();
    deps.clearConstraintSelection();
    deps.requestLeaveOrSwitch(mapped);
    return true;
  }
  if (action === 'tool.extrude') {
    if (!deps.canExtrude || !deps.onExtrudeTap) return false;
    deps.dismissBlockedMoveFix?.();
    deps.onExtrudeTap();
    return true;
  }
  if (action === 'project.export') {
    if (!deps.onExportProject) return false;
    deps.onExportProject();
    return true;
  }
  if (action === 'session.apply' || action === 'session.cancel') {
    return handleSessionKeyboardAction(deps, action);
  }
  if (action === 'edit.undo') {
    if (!deps.canUndo) return false;
    deps.dismissBlockedMoveFix?.();
    deps.handleUndo();
    return true;
  }
  if (action === 'edit.redo') {
    if (!deps.canRedo) return false;
    deps.dismissBlockedMoveFix?.();
    deps.handleRedo();
    return true;
  }
  if (action === 'edit.delete') {
    return deps.deleteSelectedConstraint() || deps.runtime.deleteSelectedIdleNode();
  }
  return false;
}

/** Connects keyboard actions and empty-canvas-tap popup shrinking to the runtime. */
export function useRuntimeActionHooks(deps: RuntimeActionHookDeps): void {
  useEffect(() => {
    deps.runtime.setActionHandler((action) => handleRuntimeKeyboardAction(deps, action));
    return () => {
      deps.runtime.setActionHandler(null);
    };
  }, [deps]);

  useEffect(() => {
    deps.runtime.setTapInterceptor(() => {
      if (deps.hasSelectedConstraint) {
        deps.clearConstraintSelection();
      }
      if (deps.openMenu !== 'none') {
        deps.setOpenMenu('none');
        return true;
      }
      if (
        deps.activeTool &&
        deps.activeTool.rail.group !== 'hidden' &&
        !deps.popupCollapsed &&
        canShrinkOnEmptyTap(deps.activeTool.id, deps.paramValues, deps.preview)
      ) {
        deps.clearPad();
        deps.setPopupCollapsed(true);
        deps.showToast?.(`Dialog shrank · ${deps.activeTool.label} stays on`);
        return true;
      }
      return false;
    });
    return () => {
      deps.runtime.setTapInterceptor(null);
    };
  }, [deps]);
}
