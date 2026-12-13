import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldSolidMesh } from '@3da/render';
import * as pickFaceAdapter from './model/pickFaceAdapter';
import * as worldViewLoader from './world/worldViewLoader';
import { classifyContextTarget, runDesktopAction, type DesktopEditContext } from './desktopActions';

function ctx(overrides: Partial<DesktopEditContext> = {}): DesktopEditContext {
  return {
    runtime: {} as DesktopEditContext['runtime'],
    sketchOpen: false,
    toolBusy: false,
    solids: [],
    selectedSolids: [],
    setSelectedSolids: vi.fn(),
    showToast: vi.fn(),
    setOpenMenu: vi.fn(),
    onConstruct: vi.fn(),
    ...overrides,
  };
}

describe('select.* desktop actions (keys 1/2/3)', () => {
  it('maps 1/2/3 to vertex, edge and face, and Tab to the Body toggle', () => {
    const onSelectMode = vi.fn((mode: string) => mode.length > 0);
    const c = ctx({ onSelectMode });
    expect(runDesktopAction(c, 'select.vertex')).toBe(true);
    expect(runDesktopAction(c, 'select.edge')).toBe(true);
    expect(runDesktopAction(c, 'select.face')).toBe(true);
    expect(runDesktopAction(c, 'select.toggleBody')).toBe(true);
    expect(onSelectMode.mock.calls.map((call) => call[0])).toEqual([
      'vertex',
      'edge',
      'face',
      'toggle',
    ]);
  });

  it('leaves the key alone when the bar is hidden or a tool is busy', () => {
    expect(runDesktopAction(ctx({ onSelectMode: () => false }), 'select.edge')).toBe(false);
    expect(runDesktopAction(ctx(), 'select.edge')).toBe(false);
    const onSelectMode = vi.fn((mode: string) => mode.length > 0);
    expect(runDesktopAction(ctx({ toolBusy: true, onSelectMode }), 'select.face')).toBe(false);
    expect(onSelectMode).not.toHaveBeenCalled();
  });
});

describe('classifyContextTarget selection filter preservation', () => {
  const solid: WorldSolidMesh = {
    handleId: 'body-disc',
    featureId: 'ext-disc',
    mesh: {
      positionsMm: new Float32Array(0),
      normals: new Float32Array(0),
      indices: new Uint32Array(0),
      triangleCount: 0,
    },
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(worldViewLoader, 'getLoadedWorldView').mockReturnValue(
      {} as NonNullable<ReturnType<typeof worldViewLoader.getLoadedWorldView>>,
    );
  });

  it('passes active Body selectionFilters and selects whole body on click-hold/contextmenu', () => {
    const pickSpy = vi.spyOn(pickFaceAdapter, 'pickSolidElementAt').mockImplementation((_m, a) => {
      expect(a.filters).toEqual({ body: true, face: false, edge: false, vertex: false });
      return { kind: 'body', handleId: 'body-disc' };
    });
    const setSelectedSolids = vi.fn();
    const target = classifyContextTarget(
      ctx({
        runtime: {
          store: { getCamera: () => ({}) as never },
          getCanvasSize: () => ({ width: 800, height: 600 }),
        } as unknown as DesktopEditContext['runtime'],
        solids: [solid],
        selectionFilters: { body: true, face: false, edge: false, vertex: false },
        setSelectedSolids,
      }),
      { x: 200, y: 200 },
    );
    expect(target).toBe('selection');
    expect(pickSpy).toHaveBeenCalledOnce();
    expect(setSelectedSolids).toHaveBeenCalledWith([{ kind: 'body', handleId: 'body-disc' }]);
  });

  it('keeps an already-selected whole body instead of downgrading to face or edge', () => {
    vi.spyOn(pickFaceAdapter, 'pickSolidElementAt').mockReturnValue({
      kind: 'face',
      handleId: 'body-disc',
      faceId: 2,
    });
    const setSelectedSolids = vi.fn();
    const target = classifyContextTarget(
      ctx({
        runtime: {
          store: { getCamera: () => ({}) as never },
          getCanvasSize: () => ({ width: 800, height: 600 }),
        } as unknown as DesktopEditContext['runtime'],
        solids: [solid],
        selectedSolids: [{ kind: 'body', handleId: 'body-disc' }],
        selectionFilters: { body: false, face: true, edge: true, vertex: true },
        setSelectedSolids,
      }),
      { x: 200, y: 200 },
    );
    expect(target).toBe('selection');
    expect(setSelectedSolids).not.toHaveBeenCalled();
  });

  it('allows explicit Face mode right-click to select the clicked face even when the parent body is selected', () => {
    vi.spyOn(pickFaceAdapter, 'pickSolidElementAt').mockReturnValue({
      kind: 'face',
      handleId: 'body-disc',
      faceId: 3,
    });
    const setSelectedSolids = vi.fn();
    const target = classifyContextTarget(
      ctx({
        runtime: {
          store: { getCamera: () => ({}) as never },
          getCanvasSize: () => ({ width: 800, height: 600 }),
        } as unknown as DesktopEditContext['runtime'],
        solids: [solid],
        selectedSolids: [{ kind: 'body', handleId: 'body-disc' }],
        selectionFilters: { body: false, face: true, edge: false, vertex: false },
        setSelectedSolids,
      }),
      { x: 200, y: 200 },
    );
    expect(target).toBe('selection');
    expect(setSelectedSolids).toHaveBeenCalledWith([
      { kind: 'face', handleId: 'body-disc', faceId: 3, edgeId: undefined, vertexId: undefined },
    ]);
  });
});
