import { describe, expect, it, vi } from 'vitest';
import {
  addSketchEntitiesCommand,
  createDocument,
  createSketchCommand,
  findBasePlaneId,
  getSketchNode,
  isReferenceEntity,
  type SketchEntity,
} from '@3da/core';
import { COMMAND_CATALOG, filterCommands } from './commandCatalog';
import {
  breakDesktopLink,
  buildBreakLinkAction,
  runDesktopAction,
  type DesktopEditContext,
} from './desktopActions';
import { createAppRuntime } from './runtime';

function setupSketchWithLinkedLines() {
  const runtime = createAppRuntime({ useFakeKernel: true });
  const doc0 = createDocument();
  const xyId = findBasePlaneId(doc0, 'XY') ?? '';
  runtime.store.replaceDocument(doc0);
  runtime.store.dispatch(createSketchCommand({ id: 'sk-1', planeId: xyId }));
  const projectedFrom = { ref: { featureId: 'f-1', roleA: 'a', roleB: 'b' } };
  const entities: readonly SketchEntity[] = [
    {
      id: 'p0',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
      reference: true,
      projectedFrom,
    },
    {
      id: 'p1',
      kind: 'point',
      xMm: 10,
      yMm: 0,
      construction: false,
      reference: true,
      projectedFrom,
    },
    {
      id: 'l0',
      kind: 'line',
      startPointId: 'p0',
      endPointId: 'p1',
      construction: false,
      reference: true,
      projectedFrom,
    },
    { id: 'u0', kind: 'point', xMm: 0, yMm: 5, construction: false },
    { id: 'u1', kind: 'point', xMm: 10, yMm: 5, construction: false },
    { id: 'ul', kind: 'line', startPointId: 'u0', endPointId: 'u1', construction: false },
  ];
  runtime.store.dispatch(addSketchEntitiesCommand('sk-1', entities));
  const showToast = vi.fn();
  const ctx: DesktopEditContext = {
    runtime,
    sketchOpen: true,
    toolBusy: false,
    solids: [],
    selectedSolids: [],
    setSelectedSolids: vi.fn(),
    showToast,
    setOpenMenu: vi.fn(),
    onConstruct: vi.fn(),
  };
  return { runtime, ctx, showToast };
}

describe('Break link desktop wiring and command catalog', () => {
  it('registers tool.break-link in COMMAND_CATALOG without a shortcut', () => {
    const matches = filterCommands(COMMAND_CATALOG, 'break link');
    expect(matches).toEqual([{ id: 'tool.break-link', label: 'Break link' }]);
  });

  it('shows breakLink only when a linked line or its point is selected, and breaks on action', () => {
    const { runtime, ctx, showToast } = setupSketchWithLinkedLines();
    expect(buildBreakLinkAction(ctx)).toBeUndefined();

    runtime.sketchSelection.replace(['ul']);
    expect(buildBreakLinkAction(ctx)).toBeUndefined();

    runtime.sketchSelection.replace(['p0']);
    const action = buildBreakLinkAction(ctx);
    expect(action?.count).toBe(1);

    action?.onBreak();
    const sk = getSketchNode(runtime.store.getDocument(), 'sk-1');
    expect(isReferenceEntity(sk?.entities['l0'])).toBe(false);
    expect(isReferenceEntity(sk?.entities['p0'])).toBe(false);
    expect(isReferenceEntity(sk?.entities['p1'])).toBe(false);
    expect(showToast).toHaveBeenCalledWith('Break link · 1 line is now ordinary');
    expect(buildBreakLinkAction(ctx)).toBeUndefined();
  });

  it('runs tool.break-link from command search and warns when nothing linked is selected', () => {
    const { runtime, ctx, showToast } = setupSketchWithLinkedLines();
    expect(runDesktopAction(ctx, 'tool.break-link')).toBe(false);
    expect(showToast).toHaveBeenCalledWith('Select a linked line to break its link', 'warn');

    runtime.sketchSelection.replace(['l0']);
    expect(breakDesktopLink(ctx)).toBe(true);
    expect(showToast).toHaveBeenLastCalledWith('Break link · 1 line is now ordinary');
  });
});
