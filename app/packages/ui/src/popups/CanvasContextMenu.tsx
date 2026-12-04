import { useEffect, useRef, type ReactElement } from 'react';
import { clampContextMenuPosition, type ViewportSize } from '../shell/layout';
import { handleMenuKeyDown, useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type CanvasContextMenuProps = {
  readonly position: { readonly x: number; readonly y: number };
  readonly viewport: ViewportSize;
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
};

function ContextMenuButton({
  testId,
  label,
  shortcut,
  disabled,
  tooltip,
  onClose,
  onSelect,
}: {
  readonly testId: string;
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly onClose: () => void;
  readonly onSelect: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      role="menuitem"
      className="cmenu__item"
      disabled={disabled}
      title={tooltip}
      data-testid={testId}
      onClick={() => {
        onClose();
        onSelect();
      }}
    >
      <span>{label}</span>
      {shortcut ? <span>{shortcut}</span> : null}
    </button>
  );
}

/** Desktop empty-canvas context menu (Undo, Redo, Fit all, and Leave tool while a tool is on). */
export function CanvasContextMenu(props: CanvasContextMenuProps): ReactElement {
  const menuRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(menuRef, { onEscape: props.onClose });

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

  const selectionHeight = props.contextActions?.sketchOnFace ? 316 : 280;
  const pos = clampContextMenuPosition(
    props.position,
    { width: 220, height: props.contextActions?.target === 'selection' ? selectionHeight : 248 },
    props.viewport,
  );

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Canvas actions"
      tabIndex={-1}
      className="cmenu"
      style={{ left: `${String(pos.x)}px`, top: `${String(pos.y)}px` }}
      data-testid="canvas-context-menu"
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      onKeyDown={(e) => {
        handleMenuKeyDown(e, menuRef.current, props.onClose);
      }}
    >
      {props.contextActions?.target === 'selection' ? (
        <SelectionContextItems {...props} actions={props.contextActions} />
      ) : (
        <CanvasContextItems {...props} />
      )}
    </div>
  );
}

function CanvasContextItems(props: CanvasContextMenuProps): ReactElement {
  const actions = props.contextActions;
  return (
    <>
      <ContextMenuButton
        testId="canvas-ctx-undo"
        label="Undo"
        shortcut="Ctrl+Z"
        disabled={!props.canUndo}
        onClose={props.onClose}
        onSelect={props.onUndo}
      />
      <ContextMenuButton
        testId="canvas-ctx-redo"
        label="Redo"
        shortcut="Ctrl+Y"
        disabled={!props.canRedo}
        onClose={props.onClose}
        onSelect={props.onRedo}
      />
      <hr className="cmenu__sep" />
      <ContextMenuButton
        testId="canvas-ctx-fit-all"
        label="Fit all"
        shortcut="F"
        onClose={props.onClose}
        onSelect={props.onFitAll}
      />
      {actions ? (
        <>
          <ContextMenuButton
            testId="canvas-ctx-paste"
            label="Paste"
            shortcut="Ctrl+V"
            disabled={!actions.canPaste}
            onClose={props.onClose}
            onSelect={actions.onPaste}
          />
          <ContextMenuButton
            testId="canvas-ctx-toggle-grid"
            label="Toggle grid"
            shortcut="Shift+G"
            onClose={props.onClose}
            onSelect={actions.onToggleGrid}
          />
          <ContextMenuButton
            testId="canvas-ctx-toggle-snap"
            label="Toggle snap"
            shortcut="Shift+S"
            onClose={props.onClose}
            onSelect={actions.onToggleSnap}
          />
        </>
      ) : null}
      {props.hasActiveTool ? (
        <>
          <hr className="cmenu__sep" />
          <ContextMenuButton
            testId="canvas-ctx-leave-tool"
            label="Leave tool"
            shortcut="Esc"
            onClose={props.onClose}
            onSelect={props.onLeaveTool}
          />
        </>
      ) : null}
    </>
  );
}

function SelectionContextItems(props: {
  readonly onClose: () => void;
  readonly actions: CanvasContextActions;
}): ReactElement {
  const { actions } = props;
  return (
    <>
      {actions.sketchOnFace ? (
        <ContextMenuButton
          testId="canvas-ctx-sketch-on-face"
          label="New sketch on face"
          shortcut="S"
          disabled={!actions.sketchOnFace.enabled}
          tooltip={
            actions.sketchOnFace.enabled ? 'New sketch on face (S)' : actions.sketchOnFace.reason
          }
          onClose={props.onClose}
          onSelect={actions.sketchOnFace.onSketchOnFace}
        />
      ) : null}
      <ContextMenuButton
        testId="canvas-ctx-move"
        label="Move"
        onClose={props.onClose}
        onSelect={actions.onMove}
      />
      <ContextMenuButton
        testId="canvas-ctx-duplicate"
        label="Duplicate"
        shortcut="Ctrl+D"
        onClose={props.onClose}
        onSelect={actions.onDuplicate}
      />
      <ContextMenuButton
        testId="canvas-ctx-copy"
        label="Copy"
        shortcut="Ctrl+C"
        onClose={props.onClose}
        onSelect={actions.onCopy}
      />
      <ContextMenuButton
        testId="canvas-ctx-paste"
        label="Paste"
        shortcut="Ctrl+V"
        disabled={!actions.canPaste}
        onClose={props.onClose}
        onSelect={actions.onPaste}
      />
      <ContextMenuButton
        testId="canvas-ctx-construct"
        label="Construct"
        shortcut="K"
        onClose={props.onClose}
        onSelect={actions.onConstruct}
      />
      <ContextMenuButton
        testId="canvas-ctx-hide"
        label="Hide"
        onClose={props.onClose}
        onSelect={actions.onHide}
      />
      <ContextMenuButton
        testId="canvas-ctx-delete"
        label="Delete"
        shortcut="Del"
        onClose={props.onClose}
        onSelect={actions.onDelete}
      />
    </>
  );
}
