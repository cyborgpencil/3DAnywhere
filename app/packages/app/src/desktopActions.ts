import {
  PASTE_OFFSET_MM,
  breakProjectionLinkCommand,
  buildCloneSketchEntitiesCommands,
  buildDeleteBodyCommands,
  buildDeleteSketchEntitiesCommands,
  buildDuplicateBodyCommands,
  findBodyForFeature,
  findBreakLinkTargets,
  getSketchNode,
  isFeatureEnabled,
  setNodeVisibilityCommand,
  type AppActionId,
  type DocumentStore,
} from '@3da/core';
import { setGridShown, setSnapEnabled } from '@3da/sketch';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { CanvasContextActions, OpenMenuKind, SelectionFilterState } from '@3da/ui';
import { pickSolidElementAt } from './model/pickFaceAdapter';
import type { AppRuntime } from './runtime';
import { getLoadedWorldView, loadWorldView } from './world/worldViewLoader';

type Clip =
  | { readonly kind: 'sketch'; readonly entityIds: readonly string[] }
  | { readonly kind: 'bodies'; readonly featureIds: readonly string[] };

type ClipSlot = { clip: Clip | null; pasteCount: number };

const clips = new WeakMap<DocumentStore, ClipSlot>();

function slot(store: DocumentStore): ClipSlot {
  const existing = clips.get(store);
  if (existing) return existing;
  const created: ClipSlot = { clip: null, pasteCount: 0 };
  clips.set(store, created);
  return created;
}

/** Drops the in-memory clipboard. Called from test reset. */
export function clearDesktopClipboard(store: DocumentStore): void {
  clips.delete(store);
}

export function clipboardHasItems(store: DocumentStore): boolean {
  return slot(store).clip !== null;
}

export type DesktopEditContext = {
  readonly runtime: AppRuntime;
  readonly sketchOpen: boolean;
  readonly toolBusy: boolean;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (next: ModelSelectionRef[]) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly onConstruct: () => void;
  /** Active Part-mode selection filters so click-hold / right-click respects Body mode. */
  readonly selectionFilters?: SelectionFilterState | undefined;
  /** Sets the Part-mode selection-bar mode; false when the bar is not showing. */
  readonly onSelectMode?: ((mode: 'vertex' | 'edge' | 'face' | 'toggle') => boolean) | undefined;
  /** Deletes the currently selected timeline feature when no sketch entities/bodies are selected. */
  readonly onDeleteSelectedFeature?: (() => boolean) | undefined;
};

/** Keys 1/2/3 pick a mode; Tab toggles Body and the last sub-element mode. */
const SELECT_MODE_ACTIONS: Partial<Record<AppActionId, 'vertex' | 'edge' | 'face' | 'toggle'>> = {
  'select.vertex': 'vertex',
  'select.edge': 'edge',
  'select.face': 'face',
  'select.toggleBody': 'toggle',
};

function sketchIds(runtime: AppRuntime): readonly string[] {
  return runtime.sketchSelection.getSnapshot().entityIds;
}

function selectedSketchEntityIds(runtime: AppRuntime): readonly string[] {
  const ids = sketchIds(runtime);
  if (ids.length > 0) return ids;
  const pointId = runtime.idleNodeController.getSnapshot().selectedPointId;
  return pointId ? [pointId] : [];
}

function resolveBreakLinkInfo(ctx: DesktopEditContext): {
  readonly sketchId: string;
  readonly entityIds: readonly string[];
  readonly count: number;
} | null {
  if (!ctx.sketchOpen || ctx.toolBusy) return null;
  const doc = ctx.runtime.store.getDocument();
  const sketchId = doc.activeSketchId;
  if (!sketchId) return null;
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch) return null;
  const entityIds = selectedSketchEntityIds(ctx.runtime);
  if (entityIds.length === 0) return null;
  const targets = findBreakLinkTargets(sketch, entityIds);
  const count = targets.lineIds.length > 0 ? targets.lineIds.length : targets.pointIds.length;
  return count > 0 ? { sketchId, entityIds, count } : null;
}

/** Breaks projection links on selected linked lines and their endpoints in one undo step. */
export function breakDesktopLink(ctx: DesktopEditContext): boolean {
  if (ctx.toolBusy) return false;
  const info = resolveBreakLinkInfo(ctx);
  if (!info) {
    ctx.showToast('Select a linked line to break its link', 'warn');
    return false;
  }
  const ok = ctx.runtime.store.dispatch(breakProjectionLinkCommand(info.sketchId, info.entityIds));
  if (!ok) return false;
  const noun = info.count === 1 ? 'line is' : 'lines are';
  ctx.showToast(`Break link \u00b7 ${String(info.count)} ${noun} now ordinary`);
  return true;
}

/** Selection context-menu payload for Break link; undefined when no linked entity is selected. */
export function buildBreakLinkAction(ctx: DesktopEditContext): CanvasContextActions['breakLink'] {
  const info = resolveBreakLinkInfo(ctx);
  if (!info) return undefined;
  return {
    count: info.count,
    onBreak: () => {
      breakDesktopLink(ctx);
    },
  };
}

function selectedFeatureIds(
  solids: readonly WorldSolidMesh[],
  selected: readonly ModelSelectionRef[],
): string[] {
  const ids = new Set<string>();
  for (const ref of selected) {
    const solid = solids.find((item) => item.handleId === ref.handleId);
    if (solid?.featureId) ids.add(solid.featureId);
  }
  return [...ids];
}

function pasteOffset(count: number): { x: number; y: number } {
  const delta = PASTE_OFFSET_MM * Math.max(1, count);
  return { x: delta, y: delta };
}

function commitSketchCopy(
  ctx: DesktopEditContext,
  entityIds: readonly string[],
  offset: { x: number; y: number },
): boolean {
  const sketchId = ctx.runtime.store.getDocument().activeSketchId;
  if (!sketchId || entityIds.length === 0) return false;
  const copy = buildCloneSketchEntitiesCommands(
    ctx.runtime.store.getDocument(),
    sketchId,
    entityIds,
    ctx.runtime.nextId,
    offset,
  );
  if (copy.commands.length === 0) return false;
  const ok = ctx.runtime.store.dispatchBatch('Duplicate sketch geometry', [...copy.commands]);
  if (ok) ctx.runtime.sketchSelection.replace(copy.newIds);
  return ok;
}

function commitBodyCopy(
  ctx: DesktopEditContext,
  featureIds: readonly string[],
  offset: { x: number; y: number },
): boolean {
  const commands = featureIds.flatMap((featureId) =>
    buildDuplicateBodyCommands(
      ctx.runtime.store.getDocument(),
      featureId,
      ctx.runtime.nextId,
      offset,
    ),
  );
  if (commands.length === 0) return false;
  return ctx.runtime.store.dispatchBatch('Duplicate body', commands);
}

function currentClipSource(ctx: DesktopEditContext): Clip | null {
  if (ctx.sketchOpen) {
    const entityIds = sketchIds(ctx.runtime);
    return entityIds.length > 0 ? { kind: 'sketch', entityIds: [...entityIds] } : null;
  }
  const featureIds = selectedFeatureIds(ctx.solids, ctx.selectedSolids);
  return featureIds.length > 0 ? { kind: 'bodies', featureIds } : null;
}

/** Copies the current sketch selection or selected bodies into the in-memory clipboard. */
export function copyDesktopSelection(ctx: DesktopEditContext): boolean {
  if (ctx.toolBusy) return false;
  const clip = currentClipSource(ctx);
  if (!clip) return false;
  const held = slot(ctx.runtime.store);
  held.clip = clip;
  held.pasteCount = 0;
  ctx.showToast('Copied');
  return true;
}

/** Pastes the clipboard with a 10 mm stack offset. */
export function pasteDesktopClipboard(ctx: DesktopEditContext): boolean {
  if (ctx.toolBusy) return false;
  const held = slot(ctx.runtime.store);
  if (!held.clip) return false;
  held.pasteCount += 1;
  const offset = pasteOffset(held.pasteCount);
  const ok =
    held.clip.kind === 'sketch'
      ? commitSketchCopy(ctx, held.clip.entityIds, offset)
      : commitBodyCopy(ctx, held.clip.featureIds, offset);
  if (ok) ctx.showToast('Pasted');
  else held.pasteCount -= 1;
  return ok;
}

/** Duplicates the selection by 10 mm without changing the clipboard. */
export function duplicateDesktopSelection(ctx: DesktopEditContext): boolean {
  if (ctx.toolBusy) return false;
  const clip = currentClipSource(ctx);
  if (!clip) return false;
  const offset = pasteOffset(1);
  const ok =
    clip.kind === 'sketch'
      ? commitSketchCopy(ctx, clip.entityIds, offset)
      : commitBodyCopy(ctx, clip.featureIds, offset);
  if (ok) ctx.showToast('Duplicated');
  return ok;
}

function deleteSketchSelection(ctx: DesktopEditContext): boolean {
  const ids = sketchIds(ctx.runtime);
  const doc = ctx.runtime.store.getDocument();
  const sketchId = doc.activeSketchId;
  if (!sketchId || ids.length === 0) return false;
  const sketch = doc.nodes[sketchId];
  const hasRef =
    sketch?.kind === 'sketch' && ids.some((id) => sketch.entities[id]?.reference === true);
  const commands = buildDeleteSketchEntitiesCommands(doc, sketchId, ids);
  if (commands.length === 0) {
    if (hasRef) {
      ctx.showToast('Reference geometry is locked and cannot be deleted', 'warn');
      return true;
    }
    return false;
  }
  const ok = ctx.runtime.store.dispatchBatch('Delete selection', commands);
  if (ok) {
    ctx.runtime.sketchSelection.clear();
    ctx.runtime.idleNodeController.clearSelection();
  }
  return ok;
}

function deleteBodies(ctx: DesktopEditContext): boolean {
  const featureIds = selectedFeatureIds(ctx.solids, ctx.selectedSolids);
  const commands = featureIds.flatMap((featureId) =>
    buildDeleteBodyCommands(ctx.runtime.store.getDocument(), featureId),
  );
  if (commands.length === 0) return false;
  const ok = ctx.runtime.store.dispatchBatch('Delete body', commands);
  if (ok) ctx.setSelectedSolids([]);
  return ok;
}

/** Deletes the sketch selection, otherwise selected bodies, otherwise selected timeline feature. */
export function deleteDesktopSelection(ctx: DesktopEditContext): boolean {
  if (ctx.toolBusy) return false;
  if (ctx.sketchOpen && sketchIds(ctx.runtime).length > 0) return deleteSketchSelection(ctx);
  if (deleteBodies(ctx)) return true;
  return ctx.onDeleteSelectedFeature?.() ?? false;
}

/** Hides the sketch, or toggles each selected body. Sketch entities have no per-entity visibility. */
export function hideDesktopSelection(ctx: DesktopEditContext): boolean {
  const doc = ctx.runtime.store.getDocument();
  if (ctx.sketchOpen && doc.activeSketchId) {
    const sketch = doc.nodes[doc.activeSketchId];
    if (sketch?.kind !== 'sketch') return false;
    ctx.runtime.store.dispatch(setNodeVisibilityCommand(sketch.id, !sketch.visible));
    ctx.showToast(sketch.visible ? 'Sketch hidden' : 'Sketch shown');
    return true;
  }
  let changed = false;
  if (isFeatureEnabled('partSketchInputs')) {
    const toggledSketches = new Set<string>();
    for (const ref of ctx.selectedSolids) {
      if (ref.kind !== 'sketch' || !ref.sketchId || toggledSketches.has(ref.sketchId)) continue;
      const sketchNode = doc.nodes[ref.sketchId];
      if (sketchNode?.kind !== 'sketch') continue;
      toggledSketches.add(sketchNode.id);
      ctx.runtime.store.dispatch(setNodeVisibilityCommand(sketchNode.id, !sketchNode.visible));
      changed = true;
    }
  }
  for (const featureId of selectedFeatureIds(ctx.solids, ctx.selectedSolids)) {
    const body = findBodyForFeature(ctx.runtime.store.getDocument(), featureId);
    if (!body) continue;
    ctx.runtime.store.dispatch(setNodeVisibilityCommand(body.id, !body.visible));
    changed = true;
  }
  if (changed) ctx.showToast('Visibility updated');
  return changed;
}

/** Selects every sketch entity, or every visible body when no sketch is open. */
export function selectAllDesktop(ctx: DesktopEditContext): boolean {
  if (ctx.toolBusy) return false;
  if (ctx.sketchOpen) {
    ctx.runtime.sketchSelection.selectAll();
    return ctx.runtime.sketchSelection.getSnapshot().entityIds.length > 0;
  }
  const bodies = ctx.solids
    .filter((solid) => solid.featureId || solid.handleId)
    .map((solid) => ({ kind: 'body' as const, handleId: solid.handleId }));
  ctx.setSelectedSolids(bodies);
  return bodies.length > 0;
}

export function toggleDesktopGrid(runtime: AppRuntime): void {
  runtime.snapSettings.update((settings) => setGridShown(settings, !settings.showGrid));
}

export function toggleDesktopSnap(runtime: AppRuntime): void {
  runtime.snapSettings.update((settings) => setSnapEnabled(settings, !settings.enabled));
}

/** Placeholder until the move-gizmo task fills the rail Move tool. */
export function promptDesktopMove(ctx: DesktopEditContext): void {
  ctx.showToast('Move: the drag gizmo is next', 'warn');
}

/** Keyboard actions added for desktop edit, view, and shortcut help. */
export function runDesktopAction(ctx: DesktopEditContext, action: AppActionId): boolean {
  const selectMode = SELECT_MODE_ACTIONS[action];
  if (selectMode) return !ctx.toolBusy && (ctx.onSelectMode?.(selectMode) ?? false);
  switch (action) {
    case 'edit.duplicate':
      return duplicateDesktopSelection(ctx);
    case 'edit.copy':
      return copyDesktopSelection(ctx);
    case 'edit.paste':
      return pasteDesktopClipboard(ctx);
    case 'edit.selectAll':
      return selectAllDesktop(ctx);
    case 'edit.delete':
      return deleteDesktopSelection(ctx);
    case 'view.toggleGrid':
      toggleDesktopGrid(ctx.runtime);
      return true;
    case 'view.toggleSnap':
      toggleDesktopSnap(ctx.runtime);
      return true;
    case 'help.shortcuts':
      ctx.setOpenMenu('shortcut-help');
      return true;
    case 'tool.break-link':
      return breakDesktopLink(ctx);
    default:
      return false;
  }
}

export type ContextTarget = 'canvas' | 'selection';

/** Right-click on a hit entity or solid selects it. Empty canvas stays the canvas menu. */
export function classifyContextTarget(
  ctx: DesktopEditContext,
  position: { readonly x: number; readonly y: number },
): ContextTarget {
  if (ctx.toolBusy) return 'canvas';
  if (ctx.sketchOpen) {
    const hit = ctx.runtime.sketchSelection.pickAt(position);
    if (!hit) return 'canvas';
    const ids = sketchIds(ctx.runtime);
    if (!ids.includes(hit)) ctx.runtime.sketchSelection.replace([hit]);
    return 'selection';
  }
  const worldView = getLoadedWorldView();
  if (!worldView) {
    void loadWorldView().catch(() => undefined);
    return 'canvas';
  }
  const filters = ctx.selectionFilters ?? { body: true, face: true, edge: true };
  const bodyOnly = filters.body && !filters.face && !filters.edge && !filters.vertex;
  const solidHit = pickSolidElementAt(worldView, {
    camera: ctx.runtime.store.getCamera(),
    viewport: ctx.runtime.getCanvasSize(),
    point: position,
    solids: ctx.solids,
    filters,
  });
  if (!solidHit) return 'canvas';
  const alreadyBodySelected = ctx.selectedSolids.some(
    (item) => item.kind === 'body' && item.handleId === solidHit.handleId,
  );
  const explicitSubMode = !filters.body && !(filters.face && filters.edge && filters.vertex);
  if (alreadyBodySelected && !explicitSubMode) return 'selection';
  const already = ctx.selectedSolids.some(
    (item) =>
      item.handleId === solidHit.handleId &&
      item.kind === solidHit.kind &&
      item.faceId === solidHit.faceId &&
      item.edgeId === solidHit.edgeId &&
      item.vertexId === solidHit.vertexId,
  );
  if (!already) {
    ctx.setSelectedSolids([
      bodyOnly || solidHit.kind === 'body'
        ? { kind: 'body', handleId: solidHit.handleId }
        : {
            kind: solidHit.kind,
            handleId: solidHit.handleId,
            faceId: solidHit.faceId,
            edgeId: solidHit.edgeId,
            vertexId: solidHit.vertexId,
          },
    ]);
  }
  return 'selection';
}
