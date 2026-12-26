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
import { ROW_HOLD_OPTIONS, useTouchLongPress } from '../shell/useTouchLongPress';
import type { OutlinerPanelProps } from './OutlinerPanel';
import { ConstraintRows, RowName } from './OutlinerRowName';
import { createOutlinerTapTracker, type OutlinerTapTracker } from './outlinerTapTracker';
import { RowMenu } from './OutlinerRowMenu';

type DropZone = 'before' | 'inside' | 'after';

function RowLockOrFolder({
  row,
  panel,
}: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  if (row.role === 'images' || row.role === '2d' || row.role === 'blueprints') {
    return (
      <span className="outliner-row__folder-icon" aria-hidden="true">
        <UiIcon name="folder" size={13} />
      </span>
    );
  }
  if (row.kind === 'blueprint') {
    return (
      <span className="outliner-row__folder-icon" aria-hidden="true">
        <UiIcon name="rect" size={13} />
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
  ghostOutlined,
}: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
  readonly ghostOutlined: boolean;
}): ReactElement {
  return (
    <>
      {ghostOutlined ? (
        <span
          className="outliner-row__tag outliner-row__tag--ghost-sel"
          data-testid={`outliner-ghost-tag-${row.id}`}
        >
          Ghost
        </span>
      ) : null}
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
      {row.role === 'images' || row.role === 'blueprints' ? null : (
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
    (row.kind === 'assembly' ||
      row.kind === 'component' ||
      row.kind === 'folder' ||
      row.kind === 'draw-layer' ||
      row.kind === 'svg-document') &&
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

function RowLeadingIcons({
  row,
  panel,
}: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
}): ReactElement {
  return (
    <>
      <span className="outliner-row__handle" aria-hidden="true">
        ⋮⋮
      </span>
      {row.kind === 'blueprint' || row.role === 'blueprints' ? (
        <span className="outliner-row__icon" aria-hidden="true" />
      ) : (
        <RowVisibilityButton row={row} panel={panel} />
      )}
      <RowLockOrFolder row={row} panel={panel} />
      <RowCaret row={row} panel={panel} />
      <RowExtraVisual row={row} />
    </>
  );
}

function rowClassName(
  row: OutlinerRow,
  selected: boolean,
  ghostOutlined: boolean,
  dropZone: string | null,
): string {
  const dropCls = dropZone ? ` outliner-row--drop-${dropZone}` : '';
  return `outliner-row${selected ? ' is-selected' : ''}${ghostOutlined ? ' outliner-row--ghost-selected' : ''}${row.locked ? ' outliner-row--locked' : ''}${!row.visible ? ' outliner-row--hidden' : ''}${row.modeTag === 'auto-hidden' ? ' outliner-row--auto-hidden' : ''}${dropCls}`;
}

/** One Outliner row with collapse caret, visibility, lock, name, drag drop, and menu. */
export function OutlinerRowView(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
  readonly tapTrackerRef?: { readonly current: OutlinerTapTracker } | undefined;
}): ReactElement {
  const { row, panel } = props;
  const fallbackTrackerRef = useRef<OutlinerTapTracker | null>(null);
  if (!fallbackTrackerRef.current) fallbackTrackerRef.current = createOutlinerTapTracker();
  const tapTrackerRef =
    props.tapTrackerRef ?? (fallbackTrackerRef as { readonly current: OutlinerTapTracker });
  const rowRef = useRef<HTMLDivElement>(null);
  const selected = panel.selectedIds ? panel.selectedIds.has(row.id) : panel.selectedId === row.id;
  const viewportSelected = panel.viewportSelectedIds?.has(row.id) ?? false;
  const ghostOutlined = panel.ghostOutlinedIds?.has(row.id) ?? false;
  useRowScrollIntoView(rowRef, panel, row.id);
  const drop = useRowDropBindings(row, panel);
  const touch = useTouchLongPress(
    () => {
      if (row.onHold) row.onHold();
      else panel.onToggleMenu(row.id);
    },
    isTouchLongPressTarget,
    row.onHold ? ROW_HOLD_OPTIONS : undefined,
  );
  return (
    <div>
      <div
        ref={rowRef}
        id={`outliner-row-${row.id}`}
        role="treeitem"
        aria-level={row.depth + 1}
        aria-expanded={row.hasChildren ? !row.collapsed : undefined}
        className={rowClassName(row, selected, ghostOutlined, drop.dropZone)}
        style={{ '--row-depth': row.depth } as Record<string, string | number>}
        data-testid={`outliner-row-${row.id}`}
        data-kind={row.kind}
        data-collapsible={row.hasChildren ? 'true' : 'false'}
        data-collapsed={row.collapsed ? 'true' : 'false'}
        data-selected={selected ? 'true' : 'false'}
        data-viewport-selected={viewportSelected ? 'true' : 'false'}
        data-ghost-outlined={ghostOutlined ? 'true' : 'false'}
        aria-selected={selected}
        data-drop-zone={drop.dropZone ?? undefined}
        draggable={row.canReparent}
        onDragStart={(e) => {
          touch.onPointerEnd();
          drop.onDragStart(e);
        }}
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
        <RowLeadingIcons row={row} panel={panel} />
        {viewportSelected ? (
          <span
            className="outliner-row__sel-dot"
            data-testid={`outliner-sel-dot-${row.id}`}
            aria-hidden="true"
          />
        ) : null}
        <RowName row={row} panel={panel} tapTrackerRef={tapTrackerRef} />
        <RowTrailingControls row={row} panel={panel} ghostOutlined={ghostOutlined} />
      </div>
      {panel.menuId === row.id ? <RowMenu row={row} panel={panel} anchorRef={rowRef} /> : null}
      <ConstraintRows row={row} panel={panel} />
    </div>
  );
}

export type { NodeId };
