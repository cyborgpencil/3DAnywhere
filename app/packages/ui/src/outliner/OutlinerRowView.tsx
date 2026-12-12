import {
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type ReactElement,
} from 'react';
import type { NodeId } from '@3da/core';
import type { OutlinerRow } from './types';
import { UiIcon } from '../components/Icons';
import { useTouchLongPress } from '../shell/useTouchLongPress';
import { constraintIndentPx, formatConstraintLabel } from './constraintRows';
import type { OutlinerPanelProps } from './OutlinerPanel';
import { RowMenu } from './OutlinerRowMenu';

type DropZone = 'before' | 'inside' | 'after';

function RowName(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  const { row, panel } = props;
  const cancelledRef = useRef(false);
  if (panel.renamingId === row.id) {
    cancelledRef.current = false;
    return (
      <input
        autoFocus
        data-testid={`outliner-rename-input-${row.id}`}
        value={panel.renameValue}
        onChange={(event) => {
          panel.onRenameValue(event.target.value);
        }}
        onBlur={() => {
          if (cancelledRef.current) {
            cancelledRef.current = false;
            return;
          }
          panel.onCommitRename();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            panel.onCommitRename();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            cancelledRef.current = true;
            if (panel.onCancelRename) {
              panel.onCancelRename();
            } else {
              panel.onRenameValue(row.name);
              panel.onCommitRename();
            }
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
        } else if (row.canEditConstruct && !row.locked) {
          panel.onEditConstructNode?.(row.id);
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
  if (row.kind === 'parametric') {
    return (
      <span className="outliner-row__folder-icon" aria-hidden="true">
        <UiIcon name="pattern" size={13} />
      </span>
    );
  }
  if (row.booleanFeatureId || row.id.startsWith('param-body:')) {
    return <span className="outliner-row__folder-icon" aria-hidden="true" />;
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

function resolveDropZone(
  event: ReactDragEvent<HTMLDivElement>,
  row: OutlinerRow,
  panel: OutlinerPanelProps,
): DropZone | null {
  const isContainer =
    (row.kind === 'assembly' || row.kind === 'component' || row.kind === 'folder') &&
    row.role !== 'images';
  const canReorder = row.parentId !== null && Boolean(panel.onReorder);
  if (!canReorder && !(isContainer && panel.onReparent)) return null;
  const rect = event.currentTarget.getBoundingClientRect();
  const relY = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
  if (canReorder && (!isContainer || relY < 0.25)) return 'before';
  if (canReorder && (!isContainer || relY > 0.75)) return 'after';
  return isContainer && panel.onReparent ? 'inside' : null;
}

function isTouchLongPressTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(
    el?.closest(
      'input, button[data-testid^="outliner-vis-"], button[data-testid^="outliner-lock-"], button[data-testid^="outliner-more-"], button[data-testid^="outliner-toggle-"]',
    ),
  );
}

function useRowDropBindings(row: OutlinerRow, panel: OutlinerPanelProps) {
  const [dropZone, setDropZone] = useState<DropZone | null>(null);
  return {
    dropZone,
    onDragStart: (e: ReactDragEvent<HTMLDivElement>) => {
      if (!row.canReparent) return;
      e.dataTransfer.setData('text/plain', row.id);
      e.dataTransfer.effectAllowed = 'move';
    },
    onDragOver: (e: ReactDragEvent<HTMLDivElement>) => {
      const zone = resolveDropZone(e, row, panel);
      if (!zone) return;
      e.preventDefault();
      if (dropZone !== zone) setDropZone(zone);
    },
    onDragLeave: () => {
      setDropZone(null);
    },
    onDrop: (e: ReactDragEvent<HTMLDivElement>) => {
      const draggedId = e.dataTransfer.getData('text/plain');
      const zone = resolveDropZone(e, row, panel);
      setDropZone(null);
      if (!zone || !draggedId || draggedId === row.id) return;
      e.preventDefault();
      if (zone === 'inside') panel.onReparent?.(draggedId, row.id);
      else panel.onReorder?.(draggedId, row.id, zone);
    },
  };
}

function RowCaret({
  row,
  panel,
}: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}) {
  if (!row.hasChildren) {
    return <span className="outliner-row__caret outliner-row__caret--empty" aria-hidden="true" />;
  }
  return (
    <button
      type="button"
      className="outliner-row__caret"
      data-testid={`outliner-toggle-${row.id}`}
      aria-label={row.collapsed ? `Expand ${row.name}` : `Collapse ${row.name}`}
      aria-expanded={!row.collapsed}
      onClick={(e) => {
        e.stopPropagation();
        panel.onToggleCollapse?.(row.id);
      }}
    >
      {row.collapsed ? '▸' : '▾'}
    </button>
  );
}

function useRowScrollIntoView(
  rowRef: { readonly current: HTMLDivElement | null },
  panel: OutlinerPanelProps,
  rowId: NodeId,
): void {
  useEffect(() => {
    if (panel.scrollToId !== rowId) return;
    const el = rowRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [panel.scrollToId, panel.scrollVersion, rowId, rowRef]);
}

function RowVisibilityButton({
  row,
  panel,
}: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  return (
    <button
      type="button"
      className={`outliner-row__icon${!row.visible ? ' outliner-row__vis--off' : ''}`}
      data-testid={`outliner-vis-${row.id}`}
      data-visible={row.visible ? 'true' : 'false'}
      data-hidden-by-parent={row.hiddenByParent ? 'true' : 'false'}
      data-tooltip={row.hiddenByParent ? 'Hidden by parent folder' : row.visible ? 'Hide' : 'Show'}
      aria-label={row.visible ? 'Hide' : 'Show'}
      aria-pressed={!row.visible}
      onClick={(e) => {
        e.stopPropagation();
        panel.onToggleVisible(row.id);
      }}
    >
      <UiIcon name={row.visible ? 'eye' : 'eyeOff'} size={13} />
    </button>
  );
}

/** One Outliner row with collapse caret, visibility, lock, name, drag drop, and menu. */
export function OutlinerRowView(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  const { row, panel } = props;
  const rowRef = useRef<HTMLDivElement>(null);
  const selected = panel.selectedIds ? panel.selectedIds.has(row.id) : panel.selectedId === row.id;
  const viewportSelected = panel.viewportSelectedIds?.has(row.id) ?? false;
  useRowScrollIntoView(rowRef, panel, row.id);
  const drop = useRowDropBindings(row, panel);
  const touch = useTouchLongPress(() => {
    panel.onSelect(row.id);
    panel.onToggleMenu(row.id);
  }, isTouchLongPressTarget);
  const dropCls = drop.dropZone ? ` outliner-row--drop-${drop.dropZone}` : '';
  const rowClass = `outliner-row${selected ? ' is-selected' : ''}${row.locked ? ' outliner-row--locked' : ''}${!row.visible ? ' outliner-row--hidden' : ''}${row.modeTag === 'auto-hidden' ? ' outliner-row--auto-hidden' : ''}${dropCls}`;
  return (
    <div>
      <div
        ref={rowRef}
        className={rowClass}
        style={{ '--row-depth': row.depth } as Record<string, string | number>}
        data-testid={`outliner-row-${row.id}`}
        data-kind={row.kind}
        data-collapsible={row.hasChildren ? 'true' : 'false'}
        data-collapsed={row.collapsed ? 'true' : 'false'}
        data-selected={selected ? 'true' : 'false'}
        data-viewport-selected={viewportSelected ? 'true' : 'false'}
        aria-selected={selected}
        data-drop-zone={drop.dropZone ?? undefined}
        draggable={row.canReparent}
        onDragStart={drop.onDragStart}
        onDragOver={drop.onDragOver}
        onDragLeave={drop.onDragLeave}
        onDrop={drop.onDrop}
        onPointerDown={touch.onPointerDown}
        onPointerMove={touch.onPointerMove}
        onPointerUp={touch.onPointerEnd}
        onPointerCancel={touch.onPointerEnd}
        onClickCapture={(e) => {
          if (touch.consumeFiredClick()) e.stopPropagation();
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
        <RowVisibilityButton row={row} panel={panel} />
        <RowLockOrFolder row={row} panel={panel} />
        <RowCaret row={row} panel={panel} />
        <RowExtraVisual row={row} />
        {viewportSelected ? (
          <span
            className="outliner-row__sel-dot"
            data-testid={`outliner-sel-dot-${row.id}`}
            aria-hidden="true"
          />
        ) : null}
        <RowName row={row} panel={panel} />
        <RowTrailingControls row={row} panel={panel} />
      </div>
      {panel.menuId === row.id ? <RowMenu row={row} panel={panel} anchorRef={rowRef} /> : null}
      <ConstraintRows row={row} panel={panel} />
    </div>
  );
}

export type { NodeId };
