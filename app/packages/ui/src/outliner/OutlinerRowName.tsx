import {
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from 'react';
import { isMousePointerEvent } from '../shell/useTouchLongPress';
import { constraintIndentPx, formatConstraintLabel } from './constraintRows';
import type { OutlinerPanelProps, OutlinerSelectModifiers } from './OutlinerPanel';
import { triggerRowDoubleSelect, type OutlinerTapTracker } from './outlinerTapTracker';
import type { OutlinerRow } from './types';

const DOUBLE_TAP_MS = 350;
const DOUBLE_DEDUPE_MS = 150;

function modifiersFromEvent(event: {
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}): OutlinerSelectModifiers {
  return { additive: event.ctrlKey || event.metaKey, range: event.shiftKey };
}

function handleRowNameClick(
  event: ReactMouseEvent<HTMLButtonElement>,
  row: OutlinerRow,
  panel: OutlinerPanelProps,
  tracker: OutlinerTapTracker,
): void {
  const modifiers = modifiersFromEvent(event);
  panel.onSelect(row.id, modifiers);
  const now = Date.now();
  const isTouchRepeat =
    !tracker.lastPointerIsMouse &&
    tracker.lastRowId === row.id &&
    now - tracker.lastTapMs <= DOUBLE_TAP_MS &&
    !(tracker.lastDoubleRowId === row.id && now - tracker.lastDoubleMs <= DOUBLE_DEDUPE_MS);
  if (isTouchRepeat) {
    tracker.lastDoubleRowId = row.id;
    tracker.lastDoubleMs = now;
    tracker.lastRowId = null;
    tracker.lastTapMs = 0;
    triggerRowDoubleSelect(row, panel, modifiers);
    return;
  }
  tracker.lastRowId = row.id;
  tracker.lastTapMs = now;
}

function handleRowNameDoubleClick(
  event: ReactMouseEvent<HTMLButtonElement>,
  row: OutlinerRow,
  panel: OutlinerPanelProps,
  tracker: OutlinerTapTracker,
): void {
  const now = Date.now();
  if (tracker.lastDoubleRowId === row.id && now - tracker.lastDoubleMs <= DOUBLE_DEDUPE_MS) {
    return;
  }
  tracker.lastDoubleRowId = row.id;
  tracker.lastDoubleMs = now;
  tracker.lastRowId = null;
  tracker.lastTapMs = 0;
  triggerRowDoubleSelect(row, panel, modifiersFromEvent(event));
}

function handleRenameInputKeyDown(
  event: ReactKeyboardEvent<HTMLInputElement>,
  row: OutlinerRow,
  panel: OutlinerPanelProps,
  cancelledRef: { current: boolean },
): void {
  if (event.key === 'Enter') {
    event.preventDefault();
    event.stopPropagation();
    panel.onCommitRename();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    cancelledRef.current = true;
    if (panel.onCancelRename) panel.onCancelRename();
    else {
      panel.onRenameValue(row.name);
      panel.onCommitRename();
    }
  }
}

/** Interactive Outliner row label supporting single select, multi modifiers, double-tap, and inline rename. */
export function RowName(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
  readonly tapTrackerRef: { readonly current: OutlinerTapTracker };
}): ReactElement {
  const { row, panel, tapTrackerRef } = props;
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
          handleRenameInputKeyDown(event, row, panel, cancelledRef);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className="outliner-row__name"
      data-testid={`outliner-name-${row.id}`}
      onPointerDown={(event) => {
        tapTrackerRef.current.lastPointerIsMouse = isMousePointerEvent(event);
      }}
      onClick={(event) => {
        handleRowNameClick(event, row, panel, tapTrackerRef.current);
      }}
      onDoubleClick={(event) => {
        handleRowNameDoubleClick(event, row, panel, tapTrackerRef.current);
      }}
    >
      {row.name}
    </button>
  );
}

/** A sketch's constraint list, indented one level under the sketch row. */
export function ConstraintRows(props: {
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
