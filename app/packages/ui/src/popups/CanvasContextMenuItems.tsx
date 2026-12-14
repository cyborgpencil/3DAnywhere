import type { ReactElement } from 'react';
import type { CanvasContextActions, CanvasContextMenuProps } from './CanvasContextMenu';

export function ContextMenuButton({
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

export function SelectOtherItem(props: {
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

function CanvasContextSketchLeading(props: {
  readonly actions: CanvasContextActions | undefined;
  readonly hideShortcuts?: boolean | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const { actions, hideShortcuts, onClose } = props;
  return (
    <>
      {actions?.editSketch ? (
        <>
          <ContextMenuButton
            testId="canvas-ctx-edit-sketch"
            label={actions.editSketch.label ?? 'Edit sketch'}
            shortcut="dbl-click"
            hideShortcut={hideShortcuts}
            onClose={onClose}
            onSelect={actions.editSketch.onEditSketch}
          />
          <hr className="cmenu__sep" />
        </>
      ) : null}
      {actions?.changePlane ? (
        <>
          <ContextMenuButton
            testId="canvas-ctx-change-plane"
            label="Change sketch plane…"
            hideShortcut={hideShortcuts}
            onClose={onClose}
            onSelect={actions.changePlane.onChangePlane}
          />
          <hr className="cmenu__sep" />
        </>
      ) : null}
    </>
  );
}

export function CanvasContextItems(
  props: CanvasContextMenuProps & { readonly hideShortcuts?: boolean | undefined },
): ReactElement {
  const actions = props.contextActions;
  return (
    <>
      <CanvasContextSketchLeading
        actions={actions}
        hideShortcuts={props.hideShortcuts}
        onClose={props.onClose}
      />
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
      {actions.sendSketch ? (
        <ContextMenuButton
          testId="canvas-ctx-send-sketch"
          label="Send sketch…"
          hideShortcut={hideShortcuts}
          tooltip="Move selected sketch entities to a new sketch or Outliner item"
          onClose={props.onClose}
          onSelect={actions.sendSketch.onSendSketch}
        />
      ) : null}
    </>
  );
}

export function SelectionContextItems(props: {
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
