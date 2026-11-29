import { useCallback, useRef, useState } from 'react';
import { useDimensionVisibility } from './useDimensionVisibility';
import {
  deleteSketchConstraintCommand,
  displayToMm,
  setDisplayUnitCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { evaluateEditedDimension, toSolveFn } from '@3da/sketch';
import type { NumberPadFieldSpec, PopupPosition } from '@3da/ui';
import { CONSTRAIN_TOOL_ID } from '../../features/3d-view/src/index';
import {
  DIMENSION_TOOL_ID,
  buildEditDimensionCommitCommands,
  buildToggleDimensionLockAction,
  type DimensionTypeOption,
} from '../../features/dimensions/src/index';
import {
  buildEditDimNumberPadSpec,
  buildEditDimPanel,
  type EditingDimensionState,
} from './editDimensionPanel';
import type { AppRuntime } from './runtime';
import type { DimensionOverlayEditContext } from './sketchDimOverlayBuilders';
import { getActiveSketchFromDoc } from './sketchOverlayBuilders';

export type { EditingDimensionState } from './editDimensionPanel';

function performStartEditDimension(
  runtime: AppRuntime,
  dimId: NodeId,
  setEditingDimSynced: (next: EditingDimensionState | null) => void,
  clearConstraintSelection: () => void,
): NumberPadFieldSpec | null {
  const currentDoc = runtime.store.getDocument();
  const dim = getActiveSketchFromDoc(currentDoc)?.dimensions[dimId];
  if (!dim) return null;
  if (
    runtime.toolManager.getActiveTool()?.id === DIMENSION_TOOL_ID &&
    runtime.toolManager.getSnapshot().canLeave === 'ok'
  ) {
    runtime.toolManager.deactivate();
  }
  runtime.idleNodeController.clearSelection();
  clearConstraintSelection();
  const draftType: DimensionTypeOption = dim.reference ? 'reference' : 'driving';
  setEditingDimSynced({
    dimId,
    draftValue: dim.value,
    draftType,
    overConstraint: null,
    swapConflictDimId: null,
  });
  return dim.reference
    ? null
    : buildEditDimNumberPadSpec(dim, dim.value, 'value', currentDoc.units);
}

function performUpdateEditDimField(
  runtime: AppRuntime,
  curr: EditingDimensionState | null,
  fieldKey: string,
  parsedDisplayVal: number,
  setEditingDimSynced: (next: EditingDimensionState | null) => void,
): void {
  const currentDoc = runtime.store.getDocument();
  if (fieldKey === 'precision') {
    if (parsedDisplayVal > 0 && parsedDisplayVal <= 1) {
      runtime.store.dispatch(setDisplayUnitCommand(currentDoc.units.displayUnit, parsedDisplayVal));
    }
    return;
  }
  const dim = curr ? getActiveSketchFromDoc(currentDoc)?.dimensions[curr.dimId] : undefined;
  if (!curr || !dim || fieldKey !== 'value') return;
  const nextVal =
    dim.kind === 'angle'
      ? parsedDisplayVal
      : displayToMm(parsedDisplayVal, currentDoc.units.displayUnit);
  setEditingDimSynced({ ...curr, draftValue: nextVal, draftType: 'driving' });
}

function performSelectEditDimOption(
  runtime: AppRuntime,
  curr: EditingDimensionState | null,
  key: string,
  value: string,
  setEditingDimSynced: (next: EditingDimensionState | null) => void,
): void {
  if (!curr || key !== 'dimType' || (value !== 'driving' && value !== 'reference')) return;
  if (value === 'reference') {
    setEditingDimSynced({
      ...curr,
      draftType: 'reference',
      overConstraint: null,
      swapConflictDimId: null,
    });
    return;
  }
  const currentDoc = runtime.store.getDocument();
  const sketch = getActiveSketchFromDoc(currentDoc);
  const evalRes = sketch
    ? evaluateEditedDimension(
        sketch,
        curr.dimId,
        { value: curr.draftValue, locked: true, reference: false },
        toSolveFn(runtime.solver),
        currentDoc.units,
      )
    : null;
  setEditingDimSynced({
    ...curr,
    draftType: 'driving',
    overConstraint: evalRes?.overConstrained ? evalRes.overConstraint : null,
    swapConflictDimId: null,
  });
}

function performCommitEditDimension(
  runtime: AppRuntime,
  curr: EditingDimensionState | null,
  swapOverride: NodeId | null | undefined,
  setEditingDimSynced: (next: EditingDimensionState | null) => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): boolean {
  if (!curr) return false;
  const currentDoc = runtime.store.getDocument();
  const sketch = getActiveSketchFromDoc(currentDoc);
  const swapId = swapOverride !== undefined ? swapOverride : curr.swapConflictDimId;
  const effectiveType: DimensionTypeOption =
    curr.overConstraint && !swapId ? 'reference' : curr.draftType;
  const outcome = buildEditDimensionCommitCommands({
    sketch,
    dimensionId: curr.dimId,
    nextValue: curr.draftValue,
    nextType: effectiveType,
    swapConflictDimId: swapId,
    solve: toSolveFn(runtime.solver),
    units: currentDoc.units,
  });
  if (outcome.ok) {
    runtime.store.dispatchBatch(outcome.label, outcome.commands);
    setEditingDimSynced(null);
    showToast(outcome.label);
    return true;
  }
  if (outcome.overConstrained && outcome.overConstraint) {
    setEditingDimSynced({ ...curr, overConstraint: outcome.overConstraint });
    showToast('Over-constrained · Apply adds as reference or unlock old size', 'warn');
    return false;
  }
  showToast(outcome.reason, 'warn');
  return false;
}

function performToggleDimensionLock(
  runtime: AppRuntime,
  dimId: NodeId,
  clearSelection: () => void,
  setEditingDimSynced: (next: EditingDimensionState | null) => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): void {
  const currentDoc = runtime.store.getDocument();
  const sketch = getActiveSketchFromDoc(currentDoc);
  const outcome = buildToggleDimensionLockAction(
    sketch,
    dimId,
    toSolveFn(runtime.solver),
    currentDoc.units,
  );
  if (outcome.kind === 'commit') {
    runtime.store.dispatchBatch(outcome.label, outcome.commands);
    showToast(outcome.label);
  } else if (outcome.kind === 'over-constrained' && sketch?.dimensions[dimId]) {
    clearSelection();
    setEditingDimSynced({
      dimId,
      draftValue: sketch.dimensions[dimId].value,
      draftType: 'driving',
      overConstraint: outcome.overConstraint,
      swapConflictDimId: null,
    });
  }
}

function useEditDimensionHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly editingDimRef: { current: EditingDimensionState | null };
  readonly setEditingDimSynced: (next: EditingDimensionState | null) => void;
  readonly clearSelection: () => void;
}) {
  const { runtime, showToast, editingDimRef, setEditingDimSynced, clearSelection } = deps;
  return {
    startEditDimension: useCallback(
      (dimId: NodeId) =>
        performStartEditDimension(runtime, dimId, setEditingDimSynced, clearSelection),
      [clearSelection, runtime, setEditingDimSynced],
    ),
    updateEditDimFieldValue: useCallback(
      (fieldKey: string, val: number) => {
        performUpdateEditDimField(
          runtime,
          editingDimRef.current,
          fieldKey,
          val,
          setEditingDimSynced,
        );
      },
      [editingDimRef, runtime, setEditingDimSynced],
    ),
    onEditDimSelectOption: useCallback(
      (key: string, value: string) => {
        performSelectEditDimOption(runtime, editingDimRef.current, key, value, setEditingDimSynced);
      },
      [editingDimRef, runtime, setEditingDimSynced],
    ),
    commitEditDimension: useCallback(
      (swapOverride?: NodeId | null) =>
        performCommitEditDimension(
          runtime,
          editingDimRef.current,
          swapOverride,
          setEditingDimSynced,
          showToast,
        ),
      [editingDimRef, runtime, setEditingDimSynced, showToast],
    ),
    onToggleDimensionLock: useCallback(
      (dimId: NodeId) => {
        performToggleDimensionLock(runtime, dimId, clearSelection, setEditingDimSynced, showToast);
      },
      [clearSelection, runtime, setEditingDimSynced, showToast],
    ),
    getEditDimFieldSpec: useCallback(
      (key: string): NumberPadFieldSpec | null => {
        const curr = editingDimRef.current;
        if (!curr) return null;
        const currentDoc = runtime.store.getDocument();
        const dim = getActiveSketchFromDoc(currentDoc)?.dimensions[curr.dimId];
        return dim ? buildEditDimNumberPadSpec(dim, curr.draftValue, key, currentDoc.units) : null;
      },
      [editingDimRef, runtime],
    ),
  };
}

type BuildEditPanelArg = {
  readonly collapsed: boolean;
  readonly position: PopupPosition | null;
  readonly defaultPosition: PopupPosition;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCollapse: () => void;
  readonly onExpand: () => void;
  readonly onMove: (pos: PopupPosition) => void;
  readonly onOpenField: (key: string) => void;
  readonly onSwap: (conflictDimId: NodeId) => void;
};

function performDeleteConstraint(
  runtime: AppRuntime,
  constraintId: NodeId | null,
  clearSelection: () => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): boolean {
  const sketch = getActiveSketchFromDoc(runtime.store.getDocument());
  if (!sketch || !constraintId || !sketch.constraints[constraintId]) return false;
  const ok = runtime.store.dispatchBatch('Delete constraint', [
    deleteSketchConstraintCommand(sketch.id, constraintId),
  ]);
  if (ok) {
    clearSelection();
    showToast('Constraint deleted');
  }
  return ok;
}

/** Manages Step 2 UI state: constraint icons toggle/selection/deletion, lock toggle, and Edit Later. */
export function useStep2Controller(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly activeToolId: string | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, activeToolId, showToast } = deps;
  const activeSketch = getActiveSketchFromDoc(doc);
  const [showConstraintIcons, setShowConstraintIcons] = useState(true);
  const dimVis = useDimensionVisibility();
  const [selectedConstraintId, setSelectedConstraintId] = useState<NodeId | null>(null);
  const [editingDim, setEditingDim] = useState<EditingDimensionState | null>(null);
  const editingDimRef = useRef<EditingDimensionState | null>(null);

  const setEditingDimSynced = useCallback((next: EditingDimensionState | null) => {
    editingDimRef.current = next;
    setEditingDim(next);
  }, []);
  const clearSelection = useCallback(() => {
    setSelectedConstraintId(null);
  }, []);

  const effectiveSelectedConstraintId =
    selectedConstraintId && activeSketch?.constraints[selectedConstraintId]
      ? selectedConstraintId
      : null;
  const effectiveEditingDim =
    editingDim && activeSketch?.dimensions[editingDim.dimId] ? editingDim : null;
  const editHandlers = useEditDimensionHandlers({
    runtime,
    showToast,
    editingDimRef,
    setEditingDimSynced,
    clearSelection,
  });

  return {
    effectiveConstraintIconsVisible: showConstraintIcons || activeToolId === CONSTRAIN_TOOL_ID,
    constraintIconsForcedOn: activeToolId === CONSTRAIN_TOOL_ID && !showConstraintIcons,
    effectiveSelectedConstraintId,
    effectiveEditingDim,
    isEditingDimension: useCallback(() => editingDimRef.current !== null, []),
    editContext: {
      editingDimId: effectiveEditingDim?.dimId ?? null,
      editingDraftValue: effectiveEditingDim?.draftValue ?? null,
      editingIsOverConstrained: Boolean(effectiveEditingDim?.overConstraint),
    } satisfies DimensionOverlayEditContext,
    clearSelection,
    cancelEditDimension: useCallback(() => {
      setEditingDimSynced(null);
    }, [setEditingDimSynced]),
    onToggleConstraintIcons: useCallback(() => {
      setShowConstraintIcons((prev) => !prev);
    }, []),
    showSketchDimensions: dimVis.showSketchDimensions,
    onToggleShowSketchDimensions: dimVis.onToggleShowSketchDimensions,
    onTapConstraintIcon: useCallback(
      (constraintId: NodeId) => {
        runtime.idleNodeController.clearSelection();
        setEditingDimSynced(null);
        setSelectedConstraintId((curr) => (curr === constraintId ? null : constraintId));
      },
      [runtime, setEditingDimSynced],
    ),
    onDeleteSelectedConstraint: useCallback(
      () =>
        performDeleteConstraint(runtime, effectiveSelectedConstraintId, clearSelection, showToast),
      [clearSelection, effectiveSelectedConstraintId, runtime, showToast],
    ),
    ...editHandlers,
    buildEditPanel: (panelDeps: BuildEditPanelArg) =>
      buildEditDimPanel({
        sketch: activeSketch,
        edit: effectiveEditingDim,
        units: doc.units,
        onSelectOption: editHandlers.onEditDimSelectOption,
        ...panelDeps,
      }),
  };
}
