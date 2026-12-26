import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocument, createDocumentStore, type ProjectDocument } from '@3da/core';
import type { OutlinerRow } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import {
  BLUEPRINTS_FOLDER_ID,
  blueprintRowId,
  buildBlueprintOutlinerRows,
  handleBlueprintRowSelect,
  isBlueprintOutlinerRowId,
  parseBlueprintRowId,
  registerBlueprintRowHandlers,
} from './blueprintOutliner';
import { patchBlueprintUi, resetBlueprintUi } from './blueprintUiState';

function row(id: string, kind: OutlinerRow['kind'], name: string): OutlinerRow {
  return {
    id,
    name,
    kind,
    depth: 2,
    visible: true,
    locked: false,
    parentId: 'asm',
    canDuplicate: false,
    canDelete: true,
    canReparent: false,
    constraints: [],
  };
}

function docWith(names: readonly string[]): ProjectDocument {
  return {
    ...createDocument({ name: 'T' }),
    blueprints: names.map((name, i) => ({ id: `bp-${String(i)}`, name, boxes: [] })),
  };
}

const runtime = { store: createDocumentStore(createDocument()) } as unknown as AppRuntime;
const opts = { search: '', filter: 'all', collapsedIds: new Set<string>(), runtime };

beforeEach(() => {
  resetBlueprintUi();
});
afterEach(() => {
  resetBlueprintUi();
  registerBlueprintRowHandlers(null);
});

describe('blueprint Outliner rows', () => {
  it('always shows an own Blueprints folder, listing every blueprint under it', () => {
    const base = [row('body-1', 'body', 'Body 1')];
    const empty = buildBlueprintOutlinerRows(docWith([]), base, opts);
    const folderOnly = empty.find((r) => r.id === BLUEPRINTS_FOLDER_ID);
    expect(folderOnly?.role).toBe('blueprints');
    expect(folderOnly?.hasChildren).toBe(false);
    expect(folderOnly?.extraButton?.testId).toBe('outliner-add-blueprint');

    const rows = buildBlueprintOutlinerRows(docWith(['Blueprint 1', 'Blueprint 2']), base, opts);
    const ids = rows.map((r) => r.id);
    expect(ids).toEqual([
      'body-1',
      BLUEPRINTS_FOLDER_ID,
      blueprintRowId('bp-0'),
      blueprintRowId('bp-1'),
    ]);
    const bp = rows.find((r) => r.id === blueprintRowId('bp-1'));
    expect(bp?.kind).toBe('blueprint');
    expect(bp?.parentId).toBe(BLUEPRINTS_FOLDER_ID);
    expect(bp?.menuActions?.map((a) => a.key)).toEqual(['open', 'delete']);
  });

  it('collapses the folder and filters by search', () => {
    const collapsed = buildBlueprintOutlinerRows(docWith(['Blueprint 1']), [], {
      ...opts,
      collapsedIds: new Set([BLUEPRINTS_FOLDER_ID]),
    });
    expect(collapsed.map((r) => r.id)).toEqual([BLUEPRINTS_FOLDER_ID]);
    expect(collapsed[0]?.collapsed).toBe(true);
    const none = buildBlueprintOutlinerRows(docWith(['Blueprint 1']), [], {
      ...opts,
      search: 'zzz',
    });
    expect(none).toEqual([]);
    const bySheet = buildBlueprintOutlinerRows(docWith(['Bracket sheet']), [], {
      ...opts,
      search: 'bracket',
    });
    expect(bySheet.map((r) => r.id)).toEqual([BLUEPRINTS_FOLDER_ID, blueprintRowId('bp-0')]);
    const hiddenFilter = buildBlueprintOutlinerRows(docWith(['Blueprint 1']), [], {
      ...opts,
      filter: 'hidden',
    });
    expect(hiddenFilter).toEqual([]);
  });

  it('attaches a hold action to body, parametric and component rows only while the sheet is open', () => {
    const addModel = vi.fn(() => true);
    registerBlueprintRowHandlers({
      addModel,
      selectBlueprint: vi.fn(),
      newBlueprint: vi.fn(),
      removeBlueprint: vi.fn(),
    });
    const base = [
      row('body-1', 'body', 'Body 1'),
      row('param:x', 'parametric', 'Bolt'),
      row('comp-1', 'component', 'Part 1'),
      row('sk-1', 'sketch', 'Sketch 1'),
    ];
    const closed = buildBlueprintOutlinerRows(docWith([]), base, opts);
    expect(closed.some((r) => r.onHold)).toBe(false);

    patchBlueprintUi({ open: true });
    const open = buildBlueprintOutlinerRows(docWith([]), base, opts);
    expect(open.filter((r) => r.onHold).map((r) => r.id)).toEqual(['body-1', 'param:x', 'comp-1']);
    open.find((r) => r.id === 'body-1')?.onHold?.();
    expect(addModel).toHaveBeenCalledWith('body-1', 'Body 1');
  });

  it('routes clicks on the folder and blueprint rows to the Blueprints handlers', () => {
    const selectBlueprint = vi.fn();
    registerBlueprintRowHandlers({
      addModel: vi.fn(() => true),
      selectBlueprint,
      newBlueprint: vi.fn(),
      removeBlueprint: vi.fn(),
    });
    expect(handleBlueprintRowSelect('body-1')).toBe(false);
    expect(handleBlueprintRowSelect(BLUEPRINTS_FOLDER_ID)).toBe(true);
    expect(selectBlueprint).not.toHaveBeenCalled();
    expect(handleBlueprintRowSelect(blueprintRowId('bp-9'))).toBe(true);
    expect(selectBlueprint).toHaveBeenCalledWith('bp-9');
    expect(parseBlueprintRowId(blueprintRowId('bp-9'))).toBe('bp-9');
    expect(isBlueprintOutlinerRowId('body-1')).toBe(false);
  });
});
