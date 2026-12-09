import { useRef, useState, type PointerEvent, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
import type { OutlinerRow } from './types';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus, useOutsideClickClose } from '../popups/dialogHooks';
import { OutlinerRowView } from './OutlinerRowView';
import './outliner.css';

export type OutlinerPanelProps = {
  readonly rows: readonly OutlinerRow[];
  readonly selectedId: NodeId | null;
  readonly search: string;
  readonly docked: boolean;
  readonly floatLeft: number;
  readonly floatTop: number;
  readonly renamingId: NodeId | null;
  readonly renameValue: string;
  readonly menuId: NodeId | null;
  readonly onSearch: (value: string) => void;
  readonly onSelect: (id: NodeId) => void;
  readonly onToggleVisible: (id: NodeId) => void;
  readonly onToggleLock: (id: NodeId) => void;
  readonly onToggleMenu: (id: NodeId | null) => void;
  readonly onIsolate: (id: NodeId) => void;
  readonly onStartRename: (id: NodeId, name: string) => void;
  readonly onRenameValue: (value: string) => void;
  readonly onCommitRename: () => void;
  readonly onDuplicate: (id: NodeId) => void;
  readonly onDelete: (id: NodeId) => void;
  readonly onMove: (id: NodeId, direction: -1 | 1) => void;
  readonly onDeleteConstraint: (sketchId: NodeId, constraintId: NodeId) => void;
  readonly onAddFolder: () => void;
  readonly onAddComponent: () => void;
  readonly onOpenNewComponent?: ((parentId: NodeId) => void) | undefined;
  readonly onActivateComponent?: ((componentId: NodeId) => void) | undefined;
  readonly onReparent?: ((nodeId: NodeId, newParentId: NodeId) => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly onShowAll: () => void;
  readonly onEditSketch?: ((id: NodeId) => void) | undefined;
  readonly onClose: () => void;
  readonly onToggleDock: () => void;
  readonly onHeaderPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
};

function OutlinerConstructMenu(props: {
  readonly constructOpen: boolean;
  readonly onToggleConstruct: () => void;
  readonly onCloseConstruct: () => void;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
}): ReactElement {
  return (
    <div className="outliner-construct-slot">
      <button
        type="button"
        data-testid="outliner-construct"
        aria-expanded={props.constructOpen}
        onClick={props.onToggleConstruct}
      >
        Construct ▾
      </button>
      {props.constructOpen ? (
        <div className="outliner-construct-menu" role="menu" data-testid="outliner-construct-menu">
          {props.onOpenAddPlane ? (
            <button
              type="button"
              role="menuitem"
              data-testid="outliner-add-plane"
              onClick={() => {
                props.onCloseConstruct();
                props.onOpenAddPlane?.();
              }}
            >
              Add plane…
            </button>
          ) : null}
          {props.onOpenAddAxis ? (
            <button
              type="button"
              role="menuitem"
              data-testid="outliner-add-axis"
              onClick={() => {
                props.onCloseConstruct();
                props.onOpenAddAxis?.();
              }}
            >
              Add axis…
            </button>
          ) : null}
          {props.onOpenAddPoint ? (
            <button
              type="button"
              role="menuitem"
              data-testid="outliner-add-point"
              onClick={() => {
                props.onCloseConstruct();
                props.onOpenAddPoint?.();
              }}
            >
              Add point…
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function OutlinerToolbar(
  props: OutlinerPanelProps & {
    readonly hasHidden: boolean;
    readonly constructOpen: boolean;
    readonly onToggleConstruct: () => void;
    readonly onCloseConstruct: () => void;
  },
): ReactElement {
  const hasConstruct = Boolean(props.onOpenAddPlane || props.onOpenAddAxis || props.onOpenAddPoint);
  return (
    <div className="outliner-toolbar">
      <button type="button" data-testid="outliner-add-folder" onClick={props.onAddFolder}>
        Folder
      </button>
      <button type="button" data-testid="outliner-add-component" onClick={props.onAddComponent}>
        Component
      </button>
      {hasConstruct ? (
        <OutlinerConstructMenu
          constructOpen={props.constructOpen}
          onToggleConstruct={props.onToggleConstruct}
          onCloseConstruct={props.onCloseConstruct}
          onOpenAddPlane={props.onOpenAddPlane}
          onOpenAddAxis={props.onOpenAddAxis}
          onOpenAddPoint={props.onOpenAddPoint}
        />
      ) : null}
      <button
        type="button"
        data-testid="outliner-show-all"
        data-tooltip={props.hasHidden ? 'Show all hidden items' : 'All items are visible'}
        disabled={!props.hasHidden}
        onClick={props.onShowAll}
      >
        Show all
      </button>
    </div>
  );
}

function OutlinerPanelHeader(props: {
  readonly docked: boolean;
  readonly onHeaderPointerDown: OutlinerPanelProps['onHeaderPointerDown'];
  readonly onToggleDock: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <div
      className="outliner-header"
      onPointerDown={props.onHeaderPointerDown}
      data-testid="outliner-header"
    >
      <div className="outliner-header__title">Outliner</div>
      <button
        type="button"
        data-testid="outliner-dock"
        data-tooltip={props.docked ? 'Undock Outliner' : 'Dock Outliner'}
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onClick={props.onToggleDock}
        aria-label="Dock or undock"
      >
        <UiIcon name="dock" size={14} />
      </button>
      <button
        type="button"
        data-testid="outliner-close"
        data-tooltip="Close Outliner (Esc)"
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={props.onClose}
        aria-label="Close Outliner"
      >
        <UiIcon name="x" size={14} />
      </button>
    </div>
  );
}

/** Dockable Outliner tree for assemblies, components, sketches, and bodies. */
export function OutlinerPanel(props: OutlinerPanelProps): ReactElement {
  const panelRef = useRef<HTMLElement>(null);
  const [constructOpen, setConstructOpen] = useState(false);
  useDialogAutoFocus(panelRef, { onEscape: props.onClose });
  useOutsideClickClose(panelRef, props.docked && props.renamingId === null, props.onClose, [
    'rail-pull-right',
    'features-open-outliner',
    'new-component-card',
    'image-remove-dialog',
  ]);
  const style = props.docked ? undefined : { left: props.floatLeft, top: props.floatTop };
  const hasHidden = props.rows.some((row) => !row.visible || row.ownVisible === false);
  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className={`outliner-panel${props.docked ? '' : ' outliner-panel--floating'}`}
      style={style}
      data-testid="outliner-panel"
      data-docked={props.docked ? 'true' : 'false'}
      aria-label="Outliner"
    >
      <OutlinerPanelHeader
        docked={props.docked}
        onHeaderPointerDown={props.onHeaderPointerDown}
        onToggleDock={props.onToggleDock}
        onClose={props.onClose}
      />
      <OutlinerToolbar
        {...props}
        hasHidden={hasHidden}
        constructOpen={constructOpen}
        onToggleConstruct={() => {
          setConstructOpen((open) => !open);
        }}
        onCloseConstruct={() => {
          setConstructOpen(false);
        }}
      />
      <div className="outliner-search">
        <UiIcon name="search" size={13} />
        <input
          data-testid="outliner-search"
          value={props.search}
          placeholder="Search"
          onChange={(event) => {
            props.onSearch(event.target.value);
          }}
        />
      </div>
      <div className="outliner-list" data-testid="outliner-list">
        {props.rows.map((row) => (
          <OutlinerRowView key={row.id} row={row} panel={props} />
        ))}
      </div>
    </section>
  );
}
