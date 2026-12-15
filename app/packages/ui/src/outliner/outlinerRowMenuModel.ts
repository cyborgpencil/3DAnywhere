import type { OutlinerMenuAction, OutlinerRow } from './types';
import type { OutlinerPanelProps } from './OutlinerPanel';

function buildReorderMenuActions(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): readonly OutlinerMenuAction[] {
  const upDisabled = row.locked || row.canMoveUp === false;
  const downDisabled = row.locked || row.canMoveDown === false;
  return [
    {
      key: 'rename',
      label: 'Rename',
      testId: `outliner-rename-${row.id}`,
      disabled: row.locked,
      tooltip: row.locked ? 'Locked item cannot be renamed' : 'Rename (F2)',
      run: () => {
        panel.onStartRename(row.id, row.name);
      },
    },
    {
      key: 'duplicate',
      label: 'Duplicate',
      testId: `outliner-duplicate-${row.id}`,
      disabled: !row.canDuplicate,
      tooltip: !row.canDuplicate ? 'This item cannot be duplicated' : undefined,
      run: () => {
        panel.onDuplicate(row.id);
      },
    },
    {
      key: 'move-up',
      label: 'Move up',
      testId: `outliner-move-up-${row.id}`,
      disabled: upDisabled,
      tooltip: row.locked
        ? 'Locked item cannot be moved'
        : upDisabled
          ? 'Already first'
          : undefined,
      run: () => {
        panel.onMove(row.id, -1);
      },
    },
    {
      key: 'move-down',
      label: 'Move down',
      testId: `outliner-move-down-${row.id}`,
      disabled: downDisabled,
      tooltip: row.locked
        ? 'Locked item cannot be moved'
        : downDisabled
          ? 'Already last'
          : undefined,
      run: () => {
        panel.onMove(row.id, 1);
      },
    },
    {
      key: 'delete',
      label: 'Delete',
      testId: `outliner-delete-${row.id}`,
      disabled: !row.canDelete,
      danger: true,
      tooltip: row.locked
        ? 'Locked item cannot be deleted'
        : !row.canDelete
          ? 'Required item cannot be deleted'
          : 'Delete (Del)',
      run: () => {
        panel.onDelete(row.id);
      },
    },
  ];
}

function buildComponentMenuActions(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): readonly OutlinerMenuAction[] {
  if (row.kind !== 'component') return [];
  const actions: OutlinerMenuAction[] = [];
  if (panel.onActivateComponent) {
    actions.push({
      key: 'activate-component',
      label: row.isActiveComponent ? 'Active component' : 'Activate',
      testId: `outliner-activate-${row.id}`,
      disabled: Boolean(row.isActiveComponent),
      run: () => {
        panel.onActivateComponent?.(row.id);
      },
    });
  }
  if (panel.onOpenNewComponent) {
    actions.push({
      key: 'new-component',
      label: 'New component…',
      testId: `outliner-new-component-${row.id}`,
      run: () => {
        panel.onOpenNewComponent?.(row.id);
      },
    });
  }
  actions.push({
    key: 'joint-mate-disabled',
    label: 'Joint / Mate…',
    testId: `outliner-joint-disabled-${row.id}`,
    disabled: true,
    tooltip: 'Assembly joints & mates: coming later with Motion',
    run: () => undefined,
  });
  return actions;
}

function buildMoveToMenuActions(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): readonly OutlinerMenuAction[] {
  if (!row.canReparent || !panel.onReparent || !row.moveTargets || row.moveTargets.length === 0) {
    return [];
  }
  return row.moveTargets.map((target) => ({
    key: `move-to-${target.id}`,
    label: `Move to ${target.name}`,
    testId: `outliner-move-to-${row.id}-${target.id}`,
    run: () => {
      panel.onReparent?.(row.id, target.id);
    },
  }));
}

function buildEditFeatureAction(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): OutlinerMenuAction | null {
  const featId = row.editableFeatureId ?? row.booleanFeatureId;
  if (!featId || !panel.onEditFeature) return null;
  return {
    key: 'edit-feature',
    label: 'Edit feature…',
    testId: `outliner-edit-feature-${row.id}`,
    disabled: row.locked,
    tooltip: row.locked ? 'Locked item cannot be edited' : 'Open feature parameters for editing',
    run: () => {
      panel.onEditFeature?.(featId);
    },
  };
}

function buildSyntheticComboMenuActions(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
  visibilityAction: OutlinerMenuAction,
): readonly OutlinerMenuAction[] {
  const editAction = buildEditFeatureAction(row, panel);
  return [
    visibilityAction,
    ...(editAction ? [editAction] : []),
    {
      key: 'show-all',
      label: 'Show all',
      testId: `outliner-menu-show-all-${row.id}`,
      run: () => {
        panel.onShowAll();
      },
    },
    {
      key: 'delete',
      label: 'Delete',
      testId: `outliner-delete-${row.id}`,
      disabled: !row.canDelete,
      danger: true,
      tooltip: !row.canDelete ? 'Delete the parent parametric object instead' : 'Delete',
      run: () => {
        panel.onDelete(row.id);
      },
    },
  ];
}

function buildSketchRowActions(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): readonly OutlinerMenuAction[] {
  if (row.kind !== 'sketch') return [];
  const actions: OutlinerMenuAction[] = [];
  if (panel.onEditSketch) {
    actions.push({
      key: 'edit-sketch',
      label: 'Edit sketch',
      testId: `outliner-edit-sketch-${row.id}`,
      run: () => {
        panel.onEditSketch?.(row.id);
      },
    });
  }
  if (panel.onChangeSketchPlane) {
    actions.push({
      key: 'change-sketch-plane',
      label: 'Change sketch plane…',
      testId: `outliner-change-plane-${row.id}`,
      run: () => {
        panel.onChangeSketchPlane?.(row.id);
      },
    });
  }
  return actions;
}

function buildAddHereAction(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): OutlinerMenuAction | null {
  if (!panel.onAddHere || !panel.canAddHere?.(row)) return null;
  return {
    key: 'add-here',
    label: 'Add here',
    testId: `outliner-menu-add-here-${row.id}`,
    run: () => {
      panel.onAddHere?.(row.id);
    },
  };
}

/** Builds all Outliner row context-menu actions in display order. */
export function buildRowMenuActions(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): readonly OutlinerMenuAction[] {
  const visibilityAction: OutlinerMenuAction = {
    key: 'visibility',
    label: row.visible ? 'Hide' : 'Show',
    testId: `outliner-menu-vis-${row.id}`,
    run: () => {
      panel.onToggleVisible(row.id);
    },
  };
  const addHereAction = buildAddHereAction(row, panel);
  const editFeatureAction = buildEditFeatureAction(row, panel);
  if (row.menuActions) {
    return [
      visibilityAction,
      ...(addHereAction ? [addHereAction] : []),
      ...(editFeatureAction ? [editFeatureAction] : []),
      ...row.menuActions,
    ];
  }
  if (row.kind === 'parametric' || row.booleanFeatureId || row.id.startsWith('param-body:')) {
    const [first, ...rest] = buildSyntheticComboMenuActions(row, panel, visibilityAction);
    return addHereAction && first
      ? [first, addHereAction, ...rest]
      : [first, ...rest].filter((x): x is OutlinerMenuAction => Boolean(x));
  }
  const canLock = row.kind !== 'assembly' && row.role !== 'images' && row.kind !== 'image';
  const lockAction: OutlinerMenuAction = {
    key: 'lock',
    label: row.locked ? 'Unlock' : 'Lock',
    testId: `outliner-menu-lock-${row.id}`,
    run: () => {
      panel.onToggleLock(row.id);
    },
  };
  return [
    visibilityAction,
    ...(addHereAction ? [addHereAction] : []),
    ...(canLock ? [lockAction] : []),
    ...buildComponentMenuActions(row, panel),
    ...buildSketchRowActions(row, panel),
    ...(row.extraMenuActions ?? []),
    ...(editFeatureAction ? [editFeatureAction] : []),
    ...(row.canEditConstruct && panel.onEditConstructNode
      ? [
          {
            key: 'edit-construct',
            label: 'Edit…',
            testId: `outliner-edit-${row.id}`,
            disabled: row.locked,
            tooltip: row.locked ? 'Locked item cannot be edited' : 'Edit construction parameters',
            run: () => {
              panel.onEditConstructNode?.(row.id);
            },
          },
        ]
      : []),
    {
      key: 'isolate',
      label: 'Isolate',
      testId: `outliner-isolate-${row.id}`,
      run: () => {
        panel.onIsolate(row.id);
      },
    },
    {
      key: 'show-all',
      label: 'Show all',
      testId: `outliner-menu-show-all-${row.id}`,
      run: () => {
        panel.onShowAll();
      },
    },
    ...buildMoveToMenuActions(row, panel),
    ...buildReorderMenuActions(row, panel),
  ];
}
