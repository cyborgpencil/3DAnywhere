import { useRef, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
import type { OutlinerMenuAction, OutlinerRow } from './types';
import { UiIcon } from '../components/Icons';
import { handleMenuKeyDown, useDialogAutoFocus } from '../popups/dialogHooks';
import { constraintIndentPx, formatConstraintLabel } from './constraintRows';
import type { OutlinerPanelProps } from './OutlinerPanel';

function buildReorderMenuActions(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): readonly OutlinerMenuAction[] {
  return [
    {
      key: 'rename',
      label: 'Rename',
      testId: `outliner-rename-${row.id}`,
      disabled: row.locked,
      run: () => {
        panel.onStartRename(row.id, row.name);
      },
    },
    {
      key: 'duplicate',
      label: 'Duplicate',
      testId: `outliner-duplicate-${row.id}`,
      disabled: !row.canDuplicate,
      run: () => {
        panel.onDuplicate(row.id);
      },
    },
    {
      key: 'delete',
      label: 'Delete',
      testId: `outliner-delete-${row.id}`,
      disabled: !row.canDelete,
      run: () => {
        panel.onDelete(row.id);
      },
    },
    {
      key: 'move-up',
      label: 'Move up',
      testId: `outliner-move-up-${row.id}`,
      disabled: row.locked,
      run: () => {
        panel.onMove(row.id, -1);
      },
    },
    {
      key: 'move-down',
      label: 'Move down',
      testId: `outliner-move-down-${row.id}`,
      disabled: row.locked,
      run: () => {
        panel.onMove(row.id, 1);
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

function buildRowMenuActions(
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
  if (row.menuActions) {
    return [visibilityAction, ...row.menuActions];
  }
  const baseActions: OutlinerMenuAction[] = [
    visibilityAction,
    ...buildComponentMenuActions(row, panel),
    ...(row.kind === 'sketch' && panel.onEditSketch
      ? [
          {
            key: 'edit-sketch',
            label: 'Edit sketch',
            testId: `outliner-edit-sketch-${row.id}`,
            run: () => {
              panel.onEditSketch?.(row.id);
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
  return baseActions;
}

function RowMenu(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  const { row, panel } = props;
  const menuRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(menuRef, {
    onEscape: () => {
      panel.onToggleMenu(null);
    },
  });
  return (
    <div
      ref={menuRef}
      tabIndex={-1}
      className="outliner-row__menu"
      role="menu"
      data-testid={`outliner-menu-${row.id}`}
      onKeyDown={(e) => {
        handleMenuKeyDown(e, menuRef.current, () => {
          panel.onToggleMenu(null);
        });
      }}
    >
      {buildRowMenuActions(row, panel).map((action) => (
        <button
          key={action.key}
          type="button"
          role="menuitem"
          className={action.danger ? 'is-danger' : undefined}
          disabled={action.disabled}
          data-testid={action.testId}
          data-tooltip={action.tooltip}
          onClick={() => {
            action.run();
            panel.onToggleMenu(null);
          }}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}

function RowName(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  const { row, panel } = props;
  if (panel.renamingId === row.id) {
    return (
      <input
        autoFocus
        data-testid={`outliner-rename-input-${row.id}`}
        value={panel.renameValue}
        onChange={(event) => {
          panel.onRenameValue(event.target.value);
        }}
        onBlur={() => {
          panel.onCommitRename();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            panel.onCommitRename();
          }
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className="outliner-row__name"
      data-testid={`outliner-name-${row.id}`}
      onClick={() => {
        panel.onSelect(row.id);
      }}
      onDoubleClick={() => {
        if (row.kind === 'sketch') {
          panel.onEditSketch?.(row.id);
        }
      }}
    >
      {row.name}
    </button>
  );
}

/** A sketch's constraint list, indented one level under the sketch row. */
function ConstraintRows(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement | null {
  const { row, panel } = props;
  if (row.constraints.length === 0) return null;
  return (
    <ul
      className="outliner-constraints"
      style={{ paddingLeft: constraintIndentPx(row.depth) }}
      data-testid={`outliner-constraints-${row.id}`}
    >
      {row.constraints.map((constraint) => {
        const label = formatConstraintLabel(constraint.label);
        return (
          <li key={constraint.id} className="outliner-constraint">
            <span className="outliner-constraint__label">{label}</span>
            <button
              type="button"
              className="outliner-row__icon outliner-constraint__delete"
              data-testid={`outliner-constraint-delete-${constraint.id}`}
              aria-label={`Delete ${label}`}
              title={`Delete ${label}`}
              onClick={() => {
                panel.onDeleteConstraint(row.id, constraint.id);
              }}
            >
              ×
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function RowLockOrFolder({
  row,
  panel,
}: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  if (row.role === 'images') {
    return (
      <span className="outliner-row__folder-icon" aria-hidden="true">
        <UiIcon name="folder" size={13} />
      </span>
    );
  }
  return (
    <button
      type="button"
      className="outliner-row__icon"
      data-testid={`outliner-lock-${row.id}`}
      data-locked={row.locked ? 'true' : 'false'}
      aria-label={row.locked ? 'Unlock' : 'Lock'}
      onClick={() => {
        panel.onToggleLock(row.id);
      }}
    >
      <UiIcon name={row.locked ? 'lock' : 'unlock'} size={13} />
    </button>
  );
}

function RowTrailingControls({
  row,
  panel,
}: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  return (
    <>
      {row.isActiveComponent ? (
        <span className="outliner-row__active" data-testid={`outliner-active-badge-${row.id}`}>
          Active
        </span>
      ) : null}
      {row.statusTag ? (
        <span
          className={`outliner-row__tag outliner-row__tag--${row.statusTag.tone}`}
          data-testid={`outliner-status-${row.id}`}
        >
          {row.statusTag.text}
        </span>
      ) : null}
      {row.modeTag ? (
        <span
          className={`outliner-row__tag outliner-row__tag--${row.modeTag}`}
          data-testid={`outliner-tag-${row.id}`}
        >
          {row.modeTag === 'ghosted' ? 'ghosted' : 'auto-hidden'}
        </span>
      ) : null}
      {row.extraButton ? (
        <button
          type="button"
          className="outliner-row__add-img"
          data-testid={row.extraButton.testId}
          onClick={(e) => {
            e.stopPropagation();
            row.extraButton?.onClick();
          }}
        >
          {row.extraButton.label}
        </button>
      ) : null}
      {row.role === 'images' ? null : (
        <button
          type="button"
          className="outliner-row__icon"
          data-testid={`outliner-more-${row.id}`}
          aria-label="Row actions"
          onClick={() => {
            panel.onToggleMenu(panel.menuId === row.id ? null : row.id);
          }}
        >
          <UiIcon name="menu" size={13} />
        </button>
      )}
    </>
  );
}

function RowExtraVisual({ row }: { readonly row: OutlinerRow }): ReactElement | null {
  if (row.colorDotHex) {
    return (
      <span
        className="outliner-row__swatch"
        style={{ backgroundColor: row.colorDotHex }}
        data-testid={`outliner-swatch-${row.id}`}
        aria-hidden="true"
      />
    );
  }
  if (row.kind === 'image') {
    return (
      <span className="outliner-row__thumb" data-testid={`outliner-thumb-${row.id}`}>
        {row.thumbnailUrl ? <img src={row.thumbnailUrl} alt="" /> : null}
      </span>
    );
  }
  return null;
}

/** One Outliner row with visibility, lock, name, and a compact action menu. */
export function OutlinerRowView(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  const { row, panel } = props;
  const selected = panel.selectedId === row.id;
  return (
    <div>
      <div
        className={`outliner-row${selected ? ' is-selected' : ''}${row.locked ? ' outliner-row--locked' : ''}${!row.visible ? ' outliner-row--hidden' : ''}${row.modeTag === 'auto-hidden' ? ' outliner-row--auto-hidden' : ''}`}
        style={{ paddingLeft: 4 + row.depth * 14 }}
        data-testid={`outliner-row-${row.id}`}
        data-kind={row.kind}
        draggable={row.canReparent}
        onDragStart={(e) => {
          if (!row.canReparent) return;
          e.dataTransfer.setData('text/plain', row.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => {
          if (
            panel.onReparent &&
            (row.kind === 'assembly' || row.kind === 'component' || row.kind === 'folder')
          ) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          if (!panel.onReparent) return;
          const draggedId = e.dataTransfer.getData('text/plain');
          if (draggedId && draggedId !== row.id) {
            e.preventDefault();
            panel.onReparent(draggedId, row.id);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          panel.onToggleMenu(row.id);
        }}
      >
        <span className="outliner-row__handle" aria-hidden="true">
          ⋮⋮
        </span>
        <button
          type="button"
          className={`outliner-row__icon${!row.visible ? ' outliner-row__vis--off' : ''}`}
          data-testid={`outliner-vis-${row.id}`}
          data-hidden-by-parent={row.hiddenByParent ? 'true' : 'false'}
          data-tooltip={
            row.hiddenByParent ? 'Hidden by parent folder' : row.visible ? 'Hide' : 'Show'
          }
          aria-label={row.visible ? 'Hide' : 'Show'}
          onClick={() => {
            panel.onToggleVisible(row.id);
          }}
        >
          <UiIcon name={row.visible ? 'eye' : 'eyeOff'} size={13} />
        </button>
        <RowLockOrFolder row={row} panel={panel} />
        <RowExtraVisual row={row} />
        <RowName row={row} panel={panel} />
        <RowTrailingControls row={row} panel={panel} />
      </div>
      {panel.menuId === row.id ? <RowMenu row={row} panel={panel} /> : null}
      <ConstraintRows row={row} panel={panel} />
    </div>
  );
}

export type { NodeId };
