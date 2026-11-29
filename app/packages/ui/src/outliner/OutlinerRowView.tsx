import type { NodeId } from '@3da/core';
import type { OutlinerRow } from './types';
import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import type { OutlinerPanelProps } from './OutlinerPanel';

function RowMenu(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  const { row, panel } = props;
  return (
    <div className="outliner-row__menu" role="menu" data-testid={`outliner-menu-${row.id}`}>
      <button
        type="button"
        data-testid={`outliner-isolate-${row.id}`}
        onClick={() => {
          panel.onIsolate(row.id);
          panel.onToggleMenu(null);
        }}
      >
        Isolate
      </button>
      <button
        type="button"
        disabled={row.locked}
        data-testid={`outliner-rename-${row.id}`}
        onClick={() => {
          panel.onStartRename(row.id, row.name);
          panel.onToggleMenu(null);
        }}
      >
        Rename
      </button>
      <button
        type="button"
        disabled={!row.canDuplicate}
        data-testid={`outliner-duplicate-${row.id}`}
        onClick={() => {
          panel.onDuplicate(row.id);
          panel.onToggleMenu(null);
        }}
      >
        Duplicate
      </button>
      <button
        type="button"
        disabled={!row.canDelete}
        data-testid={`outliner-delete-${row.id}`}
        onClick={() => {
          panel.onDelete(row.id);
          panel.onToggleMenu(null);
        }}
      >
        Delete
      </button>
      <button
        type="button"
        disabled={row.locked}
        data-testid={`outliner-move-up-${row.id}`}
        onClick={() => {
          panel.onMove(row.id, -1);
          panel.onToggleMenu(null);
        }}
      >
        Move up
      </button>
      <button
        type="button"
        disabled={row.locked}
        data-testid={`outliner-move-down-${row.id}`}
        onClick={() => {
          panel.onMove(row.id, 1);
          panel.onToggleMenu(null);
        }}
      >
        Move down
      </button>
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
        className={`outliner-row${selected ? ' is-selected' : ''}${row.locked ? ' outliner-row--locked' : ''}`}
        style={{ paddingLeft: 4 + row.depth * 14 }}
        data-testid={`outliner-row-${row.id}`}
        data-kind={row.kind}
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
      {row.constraints.length > 0 ? (
        <ul className="outliner-constraints" data-testid={`outliner-constraints-${row.id}`}>
          {row.constraints.map((constraint) => (
            <li key={constraint.id}>
              {constraint.label}
              <button
                type="button"
                data-testid={`outliner-constraint-delete-${constraint.id}`}
                aria-label={`Delete ${constraint.label}`}
                onClick={() => {
                  panel.onDeleteConstraint(row.id, constraint.id);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export type { NodeId };
