import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';
import { placeCanvasContextMenu } from '../shell/contextMenuPlace';
import type { ViewportSize } from '../shell/layout';
import { handleMenuKeyDown, useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type CanvasContextMenuProps = {
  readonly position: { readonly x: number; readonly y: number };
  readonly viewport: ViewportSize;
  readonly coarse?: boolean | undefined;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly hasActiveTool: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onFitAll: () => void;
  readonly onLeaveTool: () => void;
  readonly onClose: () => void;
  readonly contextActions?: CanvasContextActions | undefined;
};

export type CanvasContextActions = {
  readonly target: 'canvas' | 'selection';
  readonly canPaste: boolean;
  readonly onMove: () => void;
  readonly onDuplicate: () => void;
  readonly onCopy: () => void;
  readonly onPaste: () => void;
  readonly onConstruct: () => void;
  readonly onHide: () => void;
  readonly onDelete: () => void;
  readonly onToggleGrid: () => void;
  readonly onToggleSnap: () => void;
  readonly sketchOnFace?:
    | {
        readonly enabled: boolean;
        readonly reason?: string | undefined;
        readonly onSketchOnFace: () => void;
      }
    | undefined;
  /** Opens the Select other list at the menu's position (right-click, or long-press on touch). */
  readonly selectOther?:
    | {
        readonly enabled: boolean;
        readonly reason?: string | undefined;
        readonly onOpen: (position: { readonly x: number; readonly y: number }) => void;
      }
    | undefined;
  /** Breaks projection links on selected linked lines/points, turning them into ordinary copies. */
  readonly breakLink?:
    | {
        readonly count: number;
        readonly onBreak: () => void;
      }
    | undefined;
  /** Re-enters a sketch without snapping the camera (Item 7). */
  readonly editSketch?:
    | {
        readonly label?: string | undefined;
        readonly onEditSketch: () => void;
      }
    | undefined;
  readonly changePlane?:
    | {
        readonly onChangePlane: () => void;
      }
    | undefined;
};

function ContextMenuButton({
  testId,
  label,
  shortcut,
  hideShortcut,
  disabled,
  tooltip,
  danger,
  onClose,
  onSelect,
}: {
  readonly testId: string;
  readonly danger?: boolean | undefined;
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly hideShortcut?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly onClose: () => void;
  readonly onSelect: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      role="menuitem"
      className={danger ? 'cmenu__item cmenu__item--danger' : 'cmenu__item'}
      disabled={disabled}
      title={tooltip}
      data-testid={testId}
      onClick={() => {
        onClose();
        onSelect();
      }}
    >
      <span>{label}</span>
      {shortcut && !hideShortcut ? <span>{shortcut}</span> : null}
    </button>
  );
}

function estimateCoarseMenuSize(props: CanvasContextMenuProps): {
  readonly width: number;
  readonly height: number;
} {
  const other = props.contextActions?.selectOther ? 1 : 0;
  if (props.contextActions?.target === 'selection') {
    const rows =
      7 +
      (props.contextActions.sketchOnFace ? 1 : 0) +
      (props.contextActions.breakLink ? 1 : 0) +
      other;
    return { width: 196, height: rows * 44 + 10 };
  }
  const rows =
    3 +
    (props.contextActions ? 3 : 0) +
    (props.contextActions?.changePlane ? 1 : 0) +
    (props.hasActiveTool ? 1 : 0) +
    other;
  const seps = 1 + (props.hasActiveTool ? 1 : 0) + other;
  return { width: 196, height: rows * 44 + seps * 7 + 10 };
}

function useCoarseMenuSize(
  menuRef: RefObject<HTMLDivElement | null>,
  props: CanvasContextMenuProps,
): { readonly width: number; readonly height: number } {
  const [measured, setMeasured] = useState<{
    readonly width: number;
    readonly height: number;
  } | null>(null);
  const hasSketchOnFace = Boolean(props.contextActions?.sketchOnFace);
  const hasBreakLink = Boolean(props.contextActions?.breakLink);
  const hasSelectOther = Boolean(props.contextActions?.selectOther);
  const hasChangePlane = Boolean(props.contextActions?.changePlane);
  useLayoutEffect(() => {
    if (!props.coarse || !menuRef.current) return;
    const width = menuRef.current.offsetWidth;
    const height = menuRef.current.offsetHeight;
    if (width > 0 && height > 0) {
      setMeasured((prev) =>
        prev?.width === width && prev.height === height ? prev : { width, height },
      );
    }
  }, [
    menuRef,
    props.coarse,
    props.hasActiveTool,
    props.contextActions?.target,
    hasSketchOnFace,
    hasBreakLink,
    hasSelectOther,
    hasChangePlane,
  ]);
  return measured ?? estimateCoarseMenuSize(props);
}

/** Canvas context menu (mouse right-click or touch/pen long-press). */
export function CanvasContextMenu(props: CanvasContextMenuProps): ReactElement {
  const menuRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(menuRef, { onEscape: props.onClose });
  const coarseSize = useCoarseMenuSize(menuRef, props);

  useEffect(() => {
    const onOutsidePointerDown = (event: PointerEvent): void => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        menuRef.current.contains(event.target)
      ) {
        return;
      }
      props.onClose();
    };
    window.addEventListener('pointerdown', onOutsidePointerDown, true);
    return () => {
      window.removeEventListener('pointerdown', onOutsidePointerDown, true);
    };
  }, [props]);

  const extra =
    (props.contextActions?.selectOther ? 36 : 0) + (props.contextActions?.changePlane ? 36 : 0);
  const selectionExtra =
    (props.contextActions?.sketchOnFace ? 36 : 0) + (props.contextActions?.breakLink ? 36 : 0);
  const selectionHeight = 280 + selectionExtra + extra;
  const pos = placeCanvasContextMenu(
    Boolean(props.coarse),
    props.position,
    coarseSize,
    props.contextActions?.target === 'selection' ? selectionHeight : 248 + extra,
    props.viewport,
  );

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Canvas actions"
      tabIndex={-1}
      className={`cmenu${props.coarse ? ' cmenu--coarse' : ''}`}
      data-coarse={props.coarse ? 'true' : undefined}
      style={{ left: `${String(pos.x)}px`, top: `${String(pos.y)}px` }}
      data-testid="canvas-context-menu"
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      onKeyDown={(e) => {
        handleMenuKeyDown(e, menuRef.current, props.onClose);
      }}
    >
      {props.contextActions ? (
        <SelectOtherItem
          actions={props.contextActions}
          position={props.position}
          hideShortcuts={props.coarse}
          onClose={props.onClose}
        />
      ) : null}
      {props.contextActions?.target === 'selection' ? (
        <SelectionContextItems
          onClose={props.onClose}
          actions={props.contextActions}
          hideShortcuts={props.coarse}
        />
      ) : (
        <CanvasContextItems {...props} hideShortcuts={props.coarse} />
      )}
    </div>
  );
}

function SelectOtherItem(props: {
  readonly actions: CanvasContextActions;
  readonly position: { readonly x: number; readonly y: number };
  readonly hideShortcuts?: boolean | undefined;
  readonly onClose: () => void;
}): ReactElement | null {
  const other = props.actions.selectOther;
  if (!other) return null;
  return (
    <>
      <ContextMenuButton
        testId="canvas-ctx-select-other"
        label="Select other…"
        hideShortcut={props.hideShortcuts}
        disabled={!other.enabled}
        tooltip={other.enabled ? 'Pick what is under the pointer, ghosts included' : other.reason}
        onClose={props.onClose}
        onSelect={() => {
          other.onOpen(props.position);
        }}
      />
      <hr className="cmenu__sep" />
    </>
  );
}

function EditSketchMenuItem(props: {
  readonly action: NonNullable<CanvasContextActions['editSketch']>;
  readonly hideShortcuts?: boolean | undefined;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <>
      <ContextMenuButton
        testId="canvas-ctx-edit-sketch"
        label={props.action.label ?? 'Edit sketch'}
        shortcut="dbl-click"
        hideShortcut={props.hideShortcuts}
        onClose={props.onClose}
        onSelect={props.action.onEditSketch}
      />
      <hr className="cmenu__sep" />
    </>
  );
}

function CanvasViewActionItems(props: {
  readonly actions: CanvasContextActions;
  readonly hideShortcuts?: boolean | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const { actions, hideShortcuts, onClose } = props;
  return (
    <>
      <ContextMenuButton
        testId="canvas-ctx-paste"
        label="Paste"
        shortcut="Ctrl+V"
        hideShortcut={hideShortcuts}
        disabled={!actions.canPaste}
        onClose={onClose}
        onSelect={actions.onPaste}
      />
      <ContextMenuButton
        testId="canvas-ctx-toggle-grid"
        label="Toggle grid"
        shortcut="Shift+G"
        hideShortcut={hideShortcuts}
        onClose={onClose}
        onSelect={actions.onToggleGrid}
      />
      <ContextMenuButton
        testId="canvas-ctx-toggle-snap"
        label="Toggle snap"
        shortcut="Shift+S"
        hideShortcut={hideShortcuts}
        onClose={onClose}
        onSelect={actions.onToggleSnap}
      />
    </>
  );
}

function CanvasContextItems(
  props: CanvasContextMenuProps & { readonly hideShortcuts?: boolean | undefined },
): ReactElement {
  const actions = props.contextActions;
  return (
    <>
      {actions?.editSketch ? (
        <EditSketchMenuItem
          action={actions.editSketch}
          hideShortcuts={props.hideShortcuts}
          onClose={props.onClose}
        />
      ) : null}
      {actions?.changePlane ? (
        <>
          <ContextMenuButton
            testId="canvas-ctx-change-plane"
            label="Change sketch plane…"
            hideShortcut={props.hideShortcuts}
            onClose={props.onClose}
            onSelect={actions.changePlane.onChangePlane}
          />
          <hr className="cmenu__sep" />
        </>
      ) : null}
      <ContextMenuButton
        testId="canvas-ctx-undo"
        label="Undo"
        shortcut="Ctrl+Z"
        hideShortcut={props.hideShortcuts}
        disabled={!props.canUndo}
        onClose={props.onClose}
        onSelect={props.onUndo}
      />
      <ContextMenuButton
        testId="canvas-ctx-redo"
        label="Redo"
        shortcut="Ctrl+Y"
        hideShortcut={props.hideShortcuts}
        disabled={!props.canRedo}
        onClose={props.onClose}
        onSelect={props.onRedo}
      />
      <hr className="cmenu__sep" />
      <ContextMenuButton
        testId="canvas-ctx-fit-all"
        label="Fit all"
        shortcut="F"
        hideShortcut={props.hideShortcuts}
        onClose={props.onClose}
        onSelect={props.onFitAll}
      />
      {actions ? (
        <CanvasViewActionItems
          actions={actions}
          hideShortcuts={props.hideShortcuts}
          onClose={props.onClose}
        />
      ) : null}
      {props.hasActiveTool ? (
        <>
          <hr className="cmenu__sep" />
          <ContextMenuButton
            testId="canvas-ctx-leave-tool"
            label="Leave tool"
            shortcut="Esc"
            hideShortcut={props.hideShortcuts}
            onClose={props.onClose}
            onSelect={props.onLeaveTool}
          />
        </>
      ) : null}
    </>
  );
}

function SelectionLeadingItems(props: {
  readonly onClose: () => void;
  readonly actions: CanvasContextActions;
  readonly hideShortcuts?: boolean | undefined;
}): ReactElement {
  const { actions, hideShortcuts } = props;
  return (
    <>
      {actions.sketchOnFace ? (
        <ContextMenuButton
          testId="canvas-ctx-sketch-on-face"
          label="New sketch on face"
          shortcut="S"
          hideShortcut={hideShortcuts}
          disabled={!actions.sketchOnFace.enabled}
          tooltip={
            actions.sketchOnFace.enabled ? 'New sketch on face (S)' : actions.sketchOnFace.reason
          }
          onClose={props.onClose}
          onSelect={actions.sketchOnFace.onSketchOnFace}
        />
      ) : null}
      {actions.breakLink ? (
        <ContextMenuButton
          testId="canvas-ctx-break-link"
          label="Break link"
          hideShortcut={hideShortcuts}
          tooltip={
            actions.breakLink.count === 1
              ? 'Turn linked line into an ordinary copy'
              : `Turn ${String(actions.breakLink.count)} linked lines into ordinary copies`
          }
          onClose={props.onClose}
          onSelect={actions.breakLink.onBreak}
        />
      ) : null}
    </>
  );
}

function SelectionContextItems(props: {
  readonly onClose: () => void;
  readonly actions: CanvasContextActions;
  readonly hideShortcuts?: boolean | undefined;
}): ReactElement {
  const { actions, hideShortcuts } = props;
  return (
    <>
      <SelectionLeadingItems
        onClose={props.onClose}
        actions={actions}
        hideShortcuts={hideShortcuts}
      />
      <ContextMenuButton
        testId="canvas-ctx-move"
        label="Move"
        hideShortcut={hideShortcuts}
        onClose={props.onClose}
        onSelect={actions.onMove}
      />
      <ContextMenuButton
        testId="canvas-ctx-duplicate"
        label="Duplicate"
        shortcut="Ctrl+D"
        hideShortcut={hideShortcuts}
        onClose={props.onClose}
        onSelect={actions.onDuplicate}
      />
      <ContextMenuButton
        testId="canvas-ctx-copy"
        label="Copy"
        shortcut="Ctrl+C"
        hideShortcut={hideShortcuts}
        onClose={props.onClose}
        onSelect={actions.onCopy}
      />
      <ContextMenuButton
        testId="canvas-ctx-paste"
        label="Paste"
        shortcut="Ctrl+V"
        hideShortcut={hideShortcuts}
        disabled={!actions.canPaste}
        onClose={props.onClose}
        onSelect={actions.onPaste}
      />
      <ContextMenuButton
        testId="canvas-ctx-construct"
        label="Construct"
        shortcut="K"
        hideShortcut={hideShortcuts}
        onClose={props.onClose}
        onSelect={actions.onConstruct}
      />
      <ContextMenuButton
        testId="canvas-ctx-hide"
        label="Hide"
        hideShortcut={hideShortcuts}
        onClose={props.onClose}
        onSelect={actions.onHide}
      />
      <hr className="cmenu__sep" />
      <ContextMenuButton
        testId="canvas-ctx-delete"
        danger
        label="Delete"
        shortcut="Del"
        hideShortcut={hideShortcuts}
        onClose={props.onClose}
        onSelect={actions.onDelete}
      />
    </>
  );
}
