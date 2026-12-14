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
import {
  CanvasContextItems,
  SelectOtherItem,
  SelectionContextItems,
} from './CanvasContextMenuItems';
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
  /** Opens Send sketch picker to move selected sketch entities to another sketch or Outliner item. */
  readonly sendSketch?:
    | {
        readonly onSendSketch: () => void;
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
      (props.contextActions.sendSketch ? 1 : 0) +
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
  const hasSendSketch = Boolean(props.contextActions?.sendSketch);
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
    hasSendSketch,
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
    (props.contextActions?.sketchOnFace ? 36 : 0) +
    (props.contextActions?.breakLink ? 36 : 0) +
    (props.contextActions?.sendSketch ? 36 : 0);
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
