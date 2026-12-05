import { useRef, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
import type { OutlinerRow } from './types';
import { UiIcon } from '../components/Icons';
import { handleMenuKeyDown, useDialogAutoFocus } from '../popups/dialogHooks';
import { constraintIndentPx, formatConstraintLabel } from './constraintRows';
import type { OutlinerPanelProps } from './OutlinerPanel';

type RowMenuAction = {
  readonly key: string;
  readonly label: string;
  readonly testId: string;
  readonly disabled?: boolean | undefined;
  readonly run: () => void;
};

function buildRowMenuActions(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): readonly RowMenuAction[] {
  return [
    {
      key: 'isolate',
      label: 'Isolate',
      testId: `outliner-isolate-${row.id}`,
      run: () => {
        panel.onIsolate(row.id);
      },
    },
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
          disabled={action.disabled}
          data-testid={action.testId}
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
        className={`outliner-row${selected ? ' is-selected' : ''}${row.locked ? ' outliner-row--locked' : ''}${row.modeTag === 'auto-hidden' ? ' outliner-row--auto-hidden' : ''}`}
        style={{ paddingLeft: 4 + row.depth * 14 }}
        data-testid={`outliner-row-${row.id}`}
        data-kind={row.kind}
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
          className="outliner-row__icon"
          data-testid={`outliner-vis-${row.id}`}
          aria-label={row.visible ? 'Hide' : 'Show'}
          onClick={() => {
            panel.onToggleVisible(row.id);
          }}
        >
          <UiIcon name={row.visible ? 'eye' : 'eyeOff'} size={13} />
        </button>
        <button
          type="button"
          className="outliner-row__icon"
          data-testid={`outliner-lock-${row.id}`}
          aria-label={row.locked ? 'Unlock' : 'Lock'}
          onClick={() => {
            panel.onToggleLock(row.id);
          }}
        >
          <UiIcon name={row.locked ? 'lock' : 'unlock'} size={13} />
        </button>
        <RowName row={row} panel={panel} />
        {row.modeTag ? (
          <span
            className={`outliner-row__tag outliner-row__tag--${row.modeTag}`}
            data-testid={`outliner-tag-${row.id}`}
          >
            {row.modeTag === 'ghosted' ? 'ghosted' : 'auto-hidden'}
          </span>
        ) : null}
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
      </div>
      {panel.menuId === row.id ? <RowMenu row={row} panel={panel} /> : null}
      <ConstraintRows row={row} panel={panel} />
    </div>
  );
}

export type { NodeId };
