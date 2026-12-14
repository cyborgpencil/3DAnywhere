import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import { isFeatureEnabled, removeImageCommand, type NodeId, type ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { OutlinerPanel, getFoldCreaseZone, type OutlinerRow } from '@3da/ui';
import {
  addComponent,
  buildOutlinerRows,
  hasHiddenNodes,
  setActiveComponentCommand,
  setActiveSketchCommand,
  type OutlinerFilter,
} from '../../../features/3d-view/src/outliner';
import { NewComponentCard } from './NewComponentCard';
import { getImageEntriesSnapshot, subscribeImages } from '../images/imageRegistry';
import {
  triggerGoToImage,
  triggerImageImportPicker,
  triggerOpenPlaceImage,
  triggerOpenScaleImage,
} from '../images/imageUiBridge';
import {
  getLoadedProjectImagesFeature,
  loadProjectImagesFeature,
  type ProjectImagesFeatureModule,
} from '../images/projectImagesLoader';
import type { AppRuntime } from '../runtime';
import { isEditableConstructNode } from '../construct/constructEditHelpers';
import { useModeView } from '../modeView/useModeView';
import { buildOutlinerActions } from './outlinerActions';

export type OutlinerWorkspacePanelProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly viewportSolids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedId: NodeId | null;
  readonly selectedIds?: ReadonlySet<NodeId> | undefined;
  readonly viewportSelectedIds?: ReadonlySet<NodeId> | undefined;
  readonly scrollToId?: NodeId | null | undefined;
  readonly scrollVersion?: number | undefined;
  readonly search: string;
  readonly filter: OutlinerFilter;
  readonly collapsedIds: ReadonlySet<NodeId>;
  readonly docked: boolean;
  readonly floatLeft: number;
  readonly floatTop: number;
  readonly menuId: NodeId | null;
  readonly renamingId: NodeId | null;
  readonly renameValue: string;
  readonly onBodyPick?: ((featureId: NodeId) => void) | undefined;
  readonly onViewportSelectBody?: ((bodyId: NodeId) => boolean) | undefined;
  readonly onViewportSelectRow?: ((rowId: NodeId) => boolean) | undefined;
  readonly onClearViewportSelection?: (() => void) | undefined;
  readonly onEditSketch?: ((sketchId: NodeId) => void) | undefined;
  readonly onChangeSketchPlane?: ((sketchId: NodeId) => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly onEditConstructNode?: ((nodeId: NodeId) => void) | undefined;
  readonly onSelectNodeOverride?: ((nodeId: NodeId) => boolean) | undefined;
  readonly onSketchPick?: ((sketchId: NodeId) => boolean) | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly setSearch: (value: string) => void;
  readonly setFilter: (value: OutlinerFilter) => void;
  readonly onToggleCollapse: (id: NodeId) => void;
  readonly setDocked: (value: boolean | ((current: boolean) => boolean)) => void;
  readonly setFloatLeft: (value: number) => void;
  readonly setFloatTop: (value: number) => void;
  readonly setMenuId: (id: NodeId | null) => void;
  readonly setRenamingId: (id: NodeId | null) => void;
  readonly setRenameValue: (value: string) => void;
  readonly setOpen: (value: boolean) => void;
};

function selectNode(
  runtime: AppRuntime,
  nodeId: NodeId,
  onBodyPick?: (featureId: NodeId) => void,
  onViewportSelectBody?: (bodyId: NodeId) => boolean,
  onViewportSelectRow?: (rowId: NodeId) => boolean,
  onClearViewportSelection?: () => void,
  onSketchPick?: (sketchId: NodeId) => boolean,
): void {
  const node = runtime.store.getDocument().nodes[nodeId];
  if (node?.kind === 'body') {
    if (onViewportSelectBody?.(nodeId)) return;
    if (node.sourceFeatureId && onBodyPick) {
      onBodyPick(node.sourceFeatureId);
    }
    return;
  }
  if (node?.kind === 'component') {
    onClearViewportSelection?.();
    runtime.store.applyTransient(setActiveComponentCommand(nodeId));
    return;
  }
  if (node?.kind === 'sketch') {
    if (onSketchPick?.(nodeId)) return;
    onClearViewportSelection?.();
    runtime.store.applyTransient(setActiveSketchCommand(nodeId));
    runtime.setLockedFace(null);
    return;
  }
  if (onViewportSelectRow?.(nodeId)) return;
  onClearViewportSelection?.();
}

function bindHeaderDrag(
  runtime: AppRuntime,
  docked: boolean,
  floatLeft: number,
  floatTop: number,
  setDocked: (value: boolean | ((current: boolean) => boolean)) => void,
  setFloatLeft: (value: number) => void,
  setFloatTop: (value: number) => void,
): (event: ReactPointerEvent<HTMLDivElement>) => void {
  return (event) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const canvasSize = runtime.getCanvasSize();
    const originLeft = docked ? Math.max(16, canvasSize.width - 86 - 276) : floatLeft;
    const originTop = docked ? 56 : floatTop;
    const cleanup = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', onKeyDown, true);
    };
    const move = (ev: PointerEvent): void => {
      setDocked(false);
      setFloatLeft(Math.max(0, originLeft + ev.clientX - startX));
      setFloatTop(Math.max(0, originTop + ev.clientY - startY));
    };
    const up = (ev: PointerEvent): void => {
      cleanup();
      const crease = getFoldCreaseZone(canvasSize);
      const redockX = crease ? crease.right : canvasSize.width / 2;
      if (ev.clientX > redockX) {
        setDocked(true);
      }
    };
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      cleanup();
      setDocked(docked);
      setFloatLeft(floatLeft);
      setFloatTop(floatTop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', onKeyDown, true);
  };
}

function useOutlinerImageFeature(): ProjectImagesFeatureModule | null {
  const [imagesMod, setImagesMod] = useState<ProjectImagesFeatureModule | null>(() =>
    getLoadedProjectImagesFeature(),
  );
  useEffect(() => {
    if (imagesMod) return undefined;
    let active = true;
    void loadProjectImagesFeature().then(
      (mod) => {
        if (active) setImagesMod(mod);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [imagesMod]);
  return imagesMod;
}

function buildWorkspaceOutlinerActions(
  props: OutlinerWorkspacePanelProps,
  onOpenNewComponent: (parentId: NodeId) => void,
) {
  return buildOutlinerActions({
    runtime: props.runtime,
    viewportSolids: props.viewportSolids,
    selectedId: props.selectedId,
    setSelectedId: props.setSelectedId,
    setMenuId: props.setMenuId,
    setRenamingId: props.setRenamingId,
    setRenameValue: props.setRenameValue,
    renameValue: props.renameValue,
    renamingId: props.renamingId,
    setOpen: props.setOpen,
    setDocked: props.setDocked,
    selectNode: (rt, id) => {
      if (props.onSelectNodeOverride?.(id)) return;
      selectNode(
        rt,
        id,
        props.onBodyPick,
        props.onViewportSelectBody,
        props.onViewportSelectRow,
        props.onClearViewportSelection,
        props.onSketchPick,
      );
    },
    onOpenNewComponent,
    onOpenAddPlane: props.onOpenAddPlane,
    onOpenAddAxis: props.onOpenAddAxis,
    onOpenAddPoint: props.onOpenAddPoint,
    showToast: props.showToast,
    onHeaderPointerDown: bindHeaderDrag(
      props.runtime,
      props.docked,
      props.floatLeft,
      props.floatTop,
      props.setDocked,
      props.setFloatLeft,
      props.setFloatTop,
    ),
  });
}

function OutlinerExtraDialogs(props: {
  readonly doc: ProjectDocument;
  readonly runtime: AppRuntime;
  readonly selectedId: NodeId | null;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly newCompParentId: NodeId | null;
  readonly setNewCompParentId: (id: NodeId | null) => void;
  readonly imagesMod: ProjectImagesFeatureModule | null;
  readonly removeImageId: NodeId | null;
  readonly setRemoveImageId: (id: NodeId | null) => void;
}): ReactElement {
  const removingNode = props.removeImageId ? props.doc.nodes[props.removeImageId] : undefined;
  return (
    <>
      {props.newCompParentId !== null ? (
        <NewComponentCard
          doc={props.doc}
          initialParentId={props.newCompParentId}
          onCancel={() => {
            props.setNewCompParentId(null);
          }}
          onCreate={({ name, parentId, activate }) => {
            const id = addComponent(props.runtime.store, props.selectedId, props.runtime.nextId, {
              name,
              parentId,
              activate,
            });
            props.setSelectedId(id);
            props.setNewCompParentId(null);
          }}
        />
      ) : null}
      {props.imagesMod && removingNode?.kind === 'image' ? (
        <props.imagesMod.RemoveImageDialog
          visible
          imageName={removingNode.name}
          onConfirm={() => {
            props.runtime.store.dispatch(removeImageCommand(removingNode.id));
            if (props.selectedId === removingNode.id) props.setSelectedId(null);
            props.setRemoveImageId(null);
          }}
          onCancel={() => {
            props.setRemoveImageId(null);
          }}
        />
      ) : null}
    </>
  );
}

function useOutlinerRows(
  props: OutlinerWorkspacePanelProps,
  imagesMod: ProjectImagesFeatureModule | null,
  imageEntries: ReturnType<typeof getImageEntriesSnapshot>,
  setRemoveImageId: (id: NodeId | null) => void,
): readonly OutlinerRow[] {
  const modeView = useModeView(props.runtime);
  const { setRenamingId, setRenameValue } = props;
  const baseRows = useMemo(
    () =>
      buildOutlinerRows(
        props.doc,
        props.search,
        modeView,
        props.filter,
        props.collapsedIds,
        props.viewportSolids,
      ) as readonly OutlinerRow[],
    [props.doc, props.search, modeView, props.filter, props.collapsedIds, props.viewportSolids],
  );
  const styledRows = useMemo((): readonly OutlinerRow[] => {
    const styles = isFeatureEnabled('materialsMode') ? props.doc.bodyStyles : undefined;
    return baseRows.map((row) => {
      const node = props.doc.nodes[row.id];
      const canEditConstruct = isEditableConstructNode(node);
      const colorDotHex =
        styles && row.kind === 'body'
          ? node?.kind === 'body'
            ? (styles[node.sourceFeatureId ?? node.id]?.colorHex ?? styles[row.id]?.colorHex)
            : row.sourceFeatureId
              ? styles[row.sourceFeatureId]?.colorHex
              : undefined
          : undefined;
      if (!canEditConstruct && !colorDotHex) return row;
      return {
        ...row,
        ...(canEditConstruct ? { canEditConstruct: true } : {}),
        ...(colorDotHex ? { colorDotHex } : {}),
      };
    });
  }, [baseRows, props.doc]);
  return useMemo((): readonly OutlinerRow[] => {
    if (!imagesMod) return styledRows;
    return imagesMod.buildProjectImageOutlinerRows(
      props.doc,
      styledRows,
      props.search,
      imageEntries,
      {
        onAddImage: () => {
          triggerImageImportPicker();
        },
        onPlaceImage: (id, focusOpacity) => {
          triggerOpenPlaceImage(id, focusOpacity);
        },
        onScaleImage: triggerOpenScaleImage,
        onGoToImage: triggerGoToImage,
        onStartRename: (id, name) => {
          setRenamingId(id);
          setRenameValue(name);
        },
        onRequestRemove: setRemoveImageId,
      },
      props.filter,
    );
  }, [
    styledRows,
    imagesMod,
    props.doc,
    props.search,
    props.filter,
    imageEntries,
    setRenamingId,
    setRenameValue,
    setRemoveImageId,
  ]);
}

/** Lazy-loaded Outliner panel wired to document tree rows and actions. */
export function OutlinerWorkspacePanel(props: OutlinerWorkspacePanelProps): ReactElement {
  const imageEntries = useSyncExternalStore(subscribeImages, getImageEntriesSnapshot);
  const imagesMod = useOutlinerImageFeature();
  const [removeImageId, setRemoveImageId] = useState<NodeId | null>(null);
  const [newCompParentId, setNewCompParentId] = useState<NodeId | null>(null);
  const rows = useOutlinerRows(props, imagesMod, imageEntries, setRemoveImageId);
  const actions = buildWorkspaceOutlinerActions(props, setNewCompParentId);
  const docHasHidden = useMemo(() => hasHiddenNodes(props.doc), [props.doc]);
  return (
    <>
      <OutlinerPanel
        rows={rows}
        hasHidden={docHasHidden}
        selectedId={props.selectedId}
        selectedIds={props.selectedIds}
        viewportSelectedIds={props.viewportSelectedIds}
        scrollToId={props.scrollToId}
        scrollVersion={props.scrollVersion}
        search={props.search}
        filter={props.filter}
        docked={props.docked}
        floatLeft={props.floatLeft}
        floatTop={props.floatTop}
        renamingId={props.renamingId}
        renameValue={props.renameValue}
        menuId={props.menuId}
        onSearch={props.setSearch}
        onFilter={props.setFilter}
        onToggleCollapse={props.onToggleCollapse}
        onEditSketch={props.onEditSketch}
        onChangeSketchPlane={props.onChangeSketchPlane}
        onEditConstructNode={props.onEditConstructNode}
        {...actions}
      />
      <OutlinerExtraDialogs
        doc={props.doc}
        runtime={props.runtime}
        selectedId={props.selectedId}
        setSelectedId={props.setSelectedId}
        newCompParentId={newCompParentId}
        setNewCompParentId={setNewCompParentId}
        imagesMod={imagesMod}
        removeImageId={removeImageId}
        setRemoveImageId={setRemoveImageId}
      />
    </>
  );
}
