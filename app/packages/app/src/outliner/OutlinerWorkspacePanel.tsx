import { useEffect, useMemo, useState, useSyncExternalStore, type ReactElement } from 'react';
import { isFeatureEnabled, removeImageCommand, type NodeId, type ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { OutlinerPanel, type OutlinerRow, type OutlinerSelectModifiers } from '@3da/ui';
import {
  addComponent,
  buildOutlinerRows,
  hasHiddenNodes,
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
import { ALL_EDITABLE_FEATURE_KINDS } from '../model/featureEditRegistry';
import { useModeView } from '../modeView/useModeView';
import { loadSendSketchFeature } from '../sendSketch/sendSketchLoader';
import {
  getDrawLayersUiSnapshot,
  openDocumentSettingsPanel,
  openDrawLayersPanel,
  subscribeDrawLayersUi,
} from '../draw/drawLayersState';
import { decorateDrawOutlinerRows } from '../draw/drawOutlinerHelpers';
import {
  buildBlueprintOutlinerRows,
  handleBlueprintRowSelect,
} from '../blueprints/blueprintOutliner';
import { getBlueprintUiState, subscribeBlueprintUi } from '../blueprints/blueprintUiState';
import { buildOutlinerActions } from './outlinerActions';
import { addNodesHere, bindOutlinerHeaderDrag, canAddNodesHere } from './outlinerAddHere';

export type OutlinerWorkspacePanelProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly viewportSolids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedId: NodeId | null;
  readonly selectedIds?: ReadonlySet<NodeId> | undefined;
  readonly viewportSelectedIds?: ReadonlySet<NodeId> | undefined;
  readonly ghostOutlinedIds?: ReadonlySet<NodeId> | undefined;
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
  readonly onSelectRow?: ((id: NodeId, modifiers?: OutlinerSelectModifiers) => void) | undefined;
  readonly onDoubleSelectRow?:
    ((id: NodeId, modifiers?: OutlinerSelectModifiers) => void) | undefined;
  readonly onBeforeHideNode?: ((id: NodeId) => void) | undefined;
  readonly onBodyPick?: ((featureId: NodeId) => void) | undefined;
  readonly onViewportSelectBody?: ((bodyId: NodeId) => boolean) | undefined;
  readonly onViewportSelectRow?: ((rowId: NodeId) => boolean) | undefined;
  readonly onClearViewportSelection?: (() => void) | undefined;
  readonly onEditSketch?: ((sketchId: NodeId) => void) | undefined;
  readonly onEditFeature?: ((featureId: NodeId) => void) | undefined;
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
    selectNode: (_rt, id, modifiers) => {
      if (handleBlueprintRowSelect(id)) return;
      if (props.onSelectNodeOverride?.(id)) return;
      props.onSelectRow?.(id, modifiers);
    },
    doubleSelectNode: (_rt, id, modifiers) => {
      if (handleBlueprintRowSelect(id)) return;
      if (props.onSelectNodeOverride?.(id)) return;
      props.onDoubleSelectRow?.(id, modifiers);
    },
    onBeforeHideNode: props.onBeforeHideNode,
    onOpenNewComponent,
    onOpenAddPlane: props.onOpenAddPlane,
    onOpenAddAxis: props.onOpenAddAxis,
    onOpenAddPoint: props.onOpenAddPoint,
    showToast: props.showToast,
    onHeaderPointerDown: bindOutlinerHeaderDrag(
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

const EDITABLE_FEATURE_KIND_SET = new Set<string>(ALL_EDITABLE_FEATURE_KINDS);

function collectEditableFeatureIds(
  nodes: OutlinerWorkspacePanelProps['doc']['nodes'],
): ReadonlySet<NodeId> {
  const ids = new Set<NodeId>();
  for (const node of Object.values(nodes)) {
    if (node.kind !== 'component') continue;
    for (const feat of node.features) {
      if (EDITABLE_FEATURE_KIND_SET.has(feat.kind)) ids.add(feat.id);
    }
  }
  return ids;
}

function styleOutlinerRow(
  row: OutlinerRow,
  doc: OutlinerWorkspacePanelProps['doc'],
  editableFeatureIds: ReadonlySet<NodeId>,
  styles: OutlinerWorkspacePanelProps['doc']['bodyStyles'] | undefined,
): OutlinerRow {
  const node = doc.nodes[row.id];
  const canEditConstruct = isEditableConstructNode(node);
  const srcFeatId =
    row.kind === 'body'
      ? node?.kind === 'body'
        ? node.sourceFeatureId
        : row.sourceFeatureId
      : row.booleanFeatureId;
  const editableFeatureId = srcFeatId && editableFeatureIds.has(srcFeatId) ? srcFeatId : undefined;
  const colorDotHex =
    styles && row.kind === 'body'
      ? node?.kind === 'body'
        ? (styles[node.sourceFeatureId ?? node.id]?.colorHex ?? styles[row.id]?.colorHex)
        : row.sourceFeatureId
          ? styles[row.sourceFeatureId]?.colorHex
          : undefined
      : undefined;
  if (!canEditConstruct && !colorDotHex && !editableFeatureId) return row;
  return {
    ...row,
    ...(canEditConstruct ? { canEditConstruct: true } : {}),
    ...(editableFeatureId ? { editableFeatureId } : {}),
    ...(colorDotHex ? { colorDotHex } : {}),
  };
}

function useOutlinerRows(
  props: OutlinerWorkspacePanelProps,
  imagesMod: ProjectImagesFeatureModule | null,
  imageEntries: ReturnType<typeof getImageEntriesSnapshot>,
  setRemoveImageId: (id: NodeId | null) => void,
  activeLayerId: NodeId | null,
  activeDocumentId: NodeId | null,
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
  const editableFeatureIds = useMemo(
    () => collectEditableFeatureIds(props.doc.nodes),
    [props.doc.nodes],
  );
  const styledRows = useMemo((): readonly OutlinerRow[] => {
    const decorated = decorateDrawOutlinerRows(
      props.doc,
      baseRows,
      activeLayerId,
      props.runtime,
      activeDocumentId,
    );
    return decorated.map((row) =>
      styleOutlinerRow(row, props.doc, editableFeatureIds, props.doc.bodyStyles),
    );
  }, [activeDocumentId, activeLayerId, baseRows, editableFeatureIds, props.doc, props.runtime]);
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

function useAddHereHandlers(
  props: OutlinerWorkspacePanelProps,
  sketchEntityIds: readonly string[],
) {
  const selectedSceneNodeIds = useMemo(() => {
    const out: NodeId[] = [];
    const seen = new Set<NodeId>();
    const push = (id: NodeId | null | undefined): void => {
      if (!id || seen.has(id) || !props.doc.nodes[id]) return;
      seen.add(id);
      out.push(id);
    };
    props.viewportSelectedIds?.forEach(push);
    props.selectedIds?.forEach(push);
    push(props.selectedId);
    return out;
  }, [props.doc.nodes, props.selectedId, props.selectedIds, props.viewportSelectedIds]);

  const canAddHere = (row: OutlinerRow): boolean => {
    if (
      sketchEntityIds.length > 0 &&
      props.doc.activeSketchId !== null &&
      row.id !== props.doc.activeSketchId &&
      Boolean(props.doc.nodes[row.id])
    ) {
      return true;
    }
    return canAddNodesHere(props.doc, selectedSceneNodeIds, row.id);
  };

  const onAddHere = (targetRowId: NodeId): void => {
    props.setMenuId(null);
    if (sketchEntityIds.length > 0 && props.doc.activeSketchId !== null) {
      void loadSendSketchFeature()
        .then((mod) => {
          mod.executeSendSketch(
            props.runtime,
            { kind: 'node', nodeId: targetRowId },
            props.showToast,
          );
        })
        .catch(() => {
          props.showToast?.('Send sketch could not be loaded.', 'warn');
        });
      return;
    }
    const result = addNodesHere(props.runtime, selectedSceneNodeIds, targetRowId);
    if (result.movedCount > 0) {
      if (result.intoContainer && props.collapsedIds.has(targetRowId)) {
        props.onToggleCollapse(targetRowId);
      }
      const noun = result.movedCount === 1 ? 'item' : 'items';
      props.showToast?.(`Added ${String(result.movedCount)} ${noun} to ${result.targetName}`);
      return;
    }
    props.showToast?.('Select an object or sketch part first, or pick a valid target.', 'warn');
  };

  return { canAddHere, onAddHere };
}

function useBlueprintAnnotatedRows(
  props: OutlinerWorkspacePanelProps,
  baseRows: readonly OutlinerRow[],
): readonly OutlinerRow[] {
  const blueprintUi = useSyncExternalStore(subscribeBlueprintUi, getBlueprintUiState);
  return useMemo(
    (): readonly OutlinerRow[] =>
      buildBlueprintOutlinerRows(props.doc, baseRows, {
        search: props.search,
        filter: props.filter,
        collapsedIds: props.collapsedIds,
        runtime: props.runtime,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- blueprintUi re-derives the hold rows and the active blueprint
    [
      props.doc,
      baseRows,
      props.search,
      props.filter,
      props.collapsedIds,
      props.runtime,
      blueprintUi,
    ],
  );
}

/** Lazy-loaded Outliner panel wired to document tree rows and actions. */
export function OutlinerWorkspacePanel(props: OutlinerWorkspacePanelProps): ReactElement {
  const imageEntries = useSyncExternalStore(subscribeImages, getImageEntriesSnapshot);
  const drawLayersUi = useSyncExternalStore(subscribeDrawLayersUi, getDrawLayersUiSnapshot);
  const sketchSelection = useSyncExternalStore(
    props.runtime.sketchSelection.subscribe,
    props.runtime.sketchSelection.getSnapshot,
  );
  const imagesMod = useOutlinerImageFeature();
  const [removeImageId, setRemoveImageId] = useState<NodeId | null>(null);
  const [newCompParentId, setNewCompParentId] = useState<NodeId | null>(null);
  const baseRows = useOutlinerRows(
    props,
    imagesMod,
    imageEntries,
    setRemoveImageId,
    drawLayersUi.activeLayerId,
    drawLayersUi.activeDocumentId,
  );
  const rows = useBlueprintAnnotatedRows(props, baseRows);
  const actions = buildWorkspaceOutlinerActions(props, setNewCompParentId);
  const docHasHidden = useMemo(() => hasHiddenNodes(props.doc), [props.doc]);
  const addHere = useAddHereHandlers(props, sketchSelection.entityIds);
  const drawEnabled = isFeatureEnabled('drawMode');
  const drawLayersTrigger = drawEnabled ? openDrawLayersPanel : undefined;
  const drawDocTrigger = drawEnabled
    ? () => {
        openDocumentSettingsPanel();
      }
    : undefined;
  return (
    <>
      <OutlinerPanel
        rows={rows}
        hasHidden={docHasHidden}
        selectedId={props.selectedId}
        selectedIds={props.selectedIds}
        viewportSelectedIds={props.viewportSelectedIds}
        ghostOutlinedIds={props.ghostOutlinedIds}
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
        onEditFeature={props.onEditFeature}
        onChangeSketchPlane={props.onChangeSketchPlane}
        onEditConstructNode={props.onEditConstructNode}
        canAddHere={addHere.canAddHere}
        onAddHere={addHere.onAddHere}
        onOpenDrawLayers={drawLayersTrigger}
        onOpenDrawDocument={drawDocTrigger}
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
