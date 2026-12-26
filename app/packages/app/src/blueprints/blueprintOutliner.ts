import { removeBlueprintCommand, type NodeId, type ProjectDocument } from '@3da/core';
import type { OutlinerRow } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import { getBlueprintUiState } from './blueprintUiState';

export const BLUEPRINTS_FOLDER_ID: NodeId = 'blueprints-folder';
export const BLUEPRINT_ROW_PREFIX = 'blueprint:';
export const BLUEPRINTS_FOLDER_NAME = 'Blueprints';

/** Outliner row kinds a long-press can add to the open blueprint sheet as a model. */
const HOLDABLE_KINDS: ReadonlySet<OutlinerRow['kind']> = new Set([
  'body',
  'parametric',
  'component',
]);

export function blueprintRowId(blueprintId: string): NodeId {
  return `${BLUEPRINT_ROW_PREFIX}${blueprintId}`;
}

export function parseBlueprintRowId(rowId: NodeId): string | null {
  return rowId.startsWith(BLUEPRINT_ROW_PREFIX) ? rowId.slice(BLUEPRINT_ROW_PREFIX.length) : null;
}

export function isBlueprintOutlinerRowId(rowId: NodeId): boolean {
  return rowId === BLUEPRINTS_FOLDER_ID || rowId.startsWith(BLUEPRINT_ROW_PREFIX);
}

/** Handlers the Blueprints session registers so the lazy Outliner panel can reach it. */
export type BlueprintRowHandlers = {
  readonly addModel: (rowId: string, name: string) => boolean;
  readonly selectBlueprint: (blueprintId: string) => void;
  readonly newBlueprint: () => void;
  readonly removeBlueprint: (blueprintId: string) => void;
};

let handlers: BlueprintRowHandlers | null = null;

export function registerBlueprintRowHandlers(next: BlueprintRowHandlers | null): () => void {
  handlers = next;
  return () => {
    if (handlers === next) handlers = null;
  };
}

/** Outliner row click on the Blueprints folder or a blueprint row; true when it was handled here. */
export function handleBlueprintRowSelect(rowId: NodeId): boolean {
  if (!isBlueprintOutlinerRowId(rowId)) return false;
  const blueprintId = parseBlueprintRowId(rowId);
  if (blueprintId !== null) handlers?.selectBlueprint(blueprintId);
  return true;
}

/** Deletes a blueprint (used by the Outliner row menu) and fixes the active selection. */
export function removeBlueprintFromOutliner(runtime: AppRuntime, blueprintId: string): void {
  if (handlers) {
    handlers.removeBlueprint(blueprintId);
    return;
  }
  runtime.store.dispatch(removeBlueprintCommand(blueprintId));
}

function buildBlueprintFolderRow(
  parentId: NodeId,
  hasChildren: boolean,
  collapsed: boolean,
): OutlinerRow {
  return {
    id: BLUEPRINTS_FOLDER_ID,
    name: BLUEPRINTS_FOLDER_NAME,
    kind: 'folder',
    role: 'blueprints',
    depth: 1,
    visible: true,
    locked: false,
    parentId,
    hasChildren,
    collapsed,
    canDuplicate: false,
    canDelete: false,
    canReparent: false,
    constraints: [],
    modeTag: null,
    extraButton: {
      label: '+ Add blueprint',
      testId: 'outliner-add-blueprint',
      onClick: () => {
        handlers?.newBlueprint();
      },
    },
  };
}

function buildBlueprintItemRow(
  blueprint: { readonly id: string; readonly name: string },
  active: boolean,
  runtime: AppRuntime,
): OutlinerRow {
  const rowId = blueprintRowId(blueprint.id);
  return {
    id: rowId,
    name: blueprint.name,
    kind: 'blueprint',
    depth: 2,
    visible: true,
    locked: false,
    parentId: BLUEPRINTS_FOLDER_ID,
    canDuplicate: false,
    canDelete: true,
    canReparent: false,
    constraints: [],
    modeTag: null,
    isActiveComponent: active,
    menuActions: [
      {
        key: 'open',
        label: 'Open',
        testId: `outliner-open-${rowId}`,
        run: () => {
          handlers?.selectBlueprint(blueprint.id);
        },
      },
      {
        key: 'delete',
        label: 'Delete',
        testId: `outliner-delete-${rowId}`,
        danger: true,
        run: () => {
          removeBlueprintFromOutliner(runtime, blueprint.id);
        },
      },
    ],
  };
}

/**
 * Adds the Outliner `Blueprints` folder (own section, saved with the project) with one row per
 * blueprint, and, while the sheet is open, makes model rows long-press (hold) add-to-blueprint.
 */
export function buildBlueprintOutlinerRows(
  doc: ProjectDocument,
  baseRows: readonly OutlinerRow[],
  options: {
    readonly search: string;
    readonly filter: string;
    readonly collapsedIds: ReadonlySet<NodeId>;
    readonly runtime: AppRuntime;
  },
): readonly OutlinerRow[] {
  const ui = getBlueprintUiState();
  const rows = baseRows.map((row): OutlinerRow => {
    if (!ui.open || !HOLDABLE_KINDS.has(row.kind) || !handlers) return row;
    return {
      ...row,
      onHold: () => {
        handlers?.addModel(row.id, row.name);
      },
    };
  });
  const blueprints = doc.blueprints ?? [];
  const query = options.search.trim().toLowerCase();
  const showFolder =
    options.filter === 'all' &&
    (query.length === 0 ||
      BLUEPRINTS_FOLDER_NAME.toLowerCase().includes(query) ||
      blueprints.some((b) => b.name.toLowerCase().includes(query)));
  if (!showFolder) return rows;
  const collapsed = options.collapsedIds.has(BLUEPRINTS_FOLDER_ID);
  const folder = buildBlueprintFolderRow(doc.rootAssemblyId, blueprints.length > 0, collapsed);
  const children = collapsed
    ? []
    : blueprints
        .filter((b) => query.length === 0 || b.name.toLowerCase().includes(query))
        .map((b) => {
          const active =
            ui.activeBlueprintId === b.id || (ui.activeBlueprintId === null && b === blueprints[0]);
          return buildBlueprintItemRow(b, active, options.runtime);
        });
  return [...rows, folder, ...children];
}
