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
};

function ContextMenuButton({
  testId,
  label,
  shortcut,
  disabled,
  onClose,
  onSelect,
}: {
  readonly testId: string;
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onClose: () => void;
  readonly onSelect: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      role="menuitem"
      className="cmenu__item"
      disabled={disabled}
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

  const pos = clampContextMenuPosition(
    props.position,
    { width: 196, height: props.hasActiveTool ? 152 : 112 },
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
    </div>
  );
}
