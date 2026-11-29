import { useCallback, useEffect, useState } from 'react';
import type { AppActionId, ParamFieldState, Tool } from '@3da/core';
import { setSnapGridSize } from '@3da/sketch';
import {
  getNextNumericFieldKey,
  openNumberPad,
  parseNumberPadValue,
  pressNumberPadKey,
  type NumberPadKey,
  type NumberPadState,
  type OpenMenuKind,
} from '@3da/ui';
import { ACTION_TO_TOOL_ID, type AppRuntime } from './runtime';
import { canShrinkOnEmptyTap } from './sketchViewModel';

export type PendingLeave =
  | { readonly kind: 'deactivate' }
  | { readonly kind: 'activate'; readonly toolId: string }
  | null;

function buildNumberPadSpec(
  key: string,
  activeTool: Tool | null,
  paramValues: Readonly<Record<string, { readonly value: unknown }>>,
  displayUnit: string,
  gridSizeMm: number,
) {
  if (key === 'snapGridSize') {
    return {
      key,
      label: 'Grid',
      unit: 'mm',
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
  return {
    key: param.key,
    label: param.label,
    unit: param.kind === 'angle' ? '°' : displayUnit,
    allowNegative: param.min === undefined || param.min < 0,
    min: param.kind === 'length' && param.min !== undefined ? 0.01 : param.min,
    max: param.max,
    initialValue: typeof rawVal === 'number' ? rawVal : null,
  };
}

function applyParsedValue(runtime: AppRuntime, fieldKey: string, value: number): void {
  if (fieldKey === 'snapGridSize') {
    runtime.snapSettings.update((s) => setSnapGridSize(s, value));
  } else {
    runtime.toolManager.setParam(fieldKey, value);
  }
}

/** Manages the Step 1 NumberPad open/buffer/commit/next lifecycle. */
export function useNumberPadControls(runtime: AppRuntime, numericFieldKeys: readonly string[]) {
  const [padState, setPadState] = useState<NumberPadState | null>(null);

  const commitPadBuffer = useCallback(
    (state: NumberPadState | null) => {
      if (!state) {
        return;
      }
      const parsed = parseNumberPadValue(state.buffer, state.min, state.max);
      if (parsed !== null) {
        applyParsedValue(runtime, state.fieldKey, parsed);
      }
    },
    [runtime],
  );

  const openField = useCallback(
    (key: string) => {
      const spec = buildNumberPadSpec(
        key,
        runtime.toolManager.getActiveTool(),
        runtime.toolManager.getSnapshot().paramValues,
        runtime.store.getDocument().units.displayUnit,
        runtime.snapSettings.getSettings().gridSizeMm,
      );
      if (spec) {
        setPadState(openNumberPad(spec));
      }
    },
    [runtime],
  );

  const handlePadKey = useCallback(
    (key: NumberPadKey) => {
      setPadState((curr) => {
        if (!curr) {
          return null;
        }
        const next = pressNumberPadKey(curr, key);
        const parsed = parseNumberPadValue(next.buffer, next.min, next.max);
        if (parsed !== null) {
          applyParsedValue(runtime, next.fieldKey, parsed);
        }
        return next;
      });
    },
    [runtime],
  );

  const handlePadNext = useCallback(() => {
    commitPadBuffer(padState);
    if (!padState || padState.fieldKey === 'snapGridSize') {
      setPadState(null);
      return;
    }
    const nextKey = getNextNumericFieldKey(numericFieldKeys, padState.fieldKey);
    if (nextKey) {
      openField(nextKey);
    }
  }, [commitPadBuffer, numericFieldKeys, openField, padState]);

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
    handlePadKey,
    handlePadNext,
    handlePadDone,
  };
}

/** Connects keyboard actions and empty-canvas-tap popup shrinking to the runtime. */
export function useRuntimeActionHooks(deps: {
  readonly runtime: AppRuntime;
  readonly activeTool: Tool | null;
  readonly openMenu: OpenMenuKind;
  readonly popupCollapsed: boolean;
  readonly leaveAppPromptOpen: boolean;
  readonly pendingLeave: PendingLeave;
  readonly padOpen: boolean;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly preview: ReturnType<AppRuntime['toolManager']['getSnapshot']>['preview'];
  readonly setOpenMenu: (m: OpenMenuKind) => void;
  readonly setPopupCollapsed: (v: boolean) => void;
  readonly setLeaveAppPromptOpen: (v: boolean) => void;
  readonly setPendingLeave: (v: PendingLeave) => void;
  readonly clearPad: () => void;
  readonly requestLeaveOrSwitch: (toolId: string | null) => void;
  readonly handleApply: () => void;
  readonly handleCancel: () => void;
  readonly handleUndo: () => void;
  readonly handleRedo: () => void;
}): void {
  useEffect(() => {
    deps.runtime.setActionHandler((action: AppActionId) => {
      const mapped = ACTION_TO_TOOL_ID[action];
      if (mapped) {
        deps.requestLeaveOrSwitch(mapped);
        return;
      }
      if (action === 'tool.leave') {
        if (deps.leaveAppPromptOpen) deps.setLeaveAppPromptOpen(false);
        else if (deps.pendingLeave !== null) deps.setPendingLeave(null);
        else if (deps.padOpen) deps.clearPad();
        else if (deps.openMenu !== 'none') deps.setOpenMenu('none');
        else if (deps.activeTool !== null) deps.requestLeaveOrSwitch(null);
      } else if (action === 'session.apply') deps.handleApply();
      else if (action === 'session.cancel') deps.handleCancel();
      else if (action === 'edit.undo') deps.handleUndo();
      else if (action === 'edit.redo') deps.handleRedo();
      else if (action === 'edit.delete') deps.runtime.deleteSelectedIdleNode();
    });
    return () => {
      deps.runtime.setActionHandler(null);
    };
  }, [deps]);

  useEffect(() => {
    deps.runtime.setTapInterceptor(() => {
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
        return true;
      }
      return false;
    });
    return () => {
      deps.runtime.setTapInterceptor(null);
    };
  }, [deps]);
}
