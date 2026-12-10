import { describe, expect, it, vi } from 'vitest';
import { createDocument, createDefaultCamera, type Feature } from '@3da/core';
import { bodyRefsFor, captureWorkspace, type WorkspaceCaptureInput } from './captureWorkspace';
import {
  applyToolPanelDraft,
  buildToolPanelAdapters,
  captureToolPanel,
  draftAdapter,
  hasToolPanelAdapter,
  openAdapter,
  reopenToolPanel,
} from './toolPanelState';
import { buildExtraToolAdapters } from './extraToolAdapters';
import type { PlaceImageDraft, ScaleImageDraft } from '../images/imageSessionHelpers';

function input(over: Partial<WorkspaceCaptureInput>): WorkspaceCaptureInput {
  return {
    doc: createDocument({ name: 'C' }),
    uiMode: 'sketch',
    activeToolId: null,
    paramValues: {},
    toolPanel: null,
    outliner: { open: false, docked: true, selectedNodeId: null },
    featuresOpen: false,
    camera: createDefaultCamera(),
    viewLock: null,
    selectMode: 'body',
    xray: false,
    selectedSolids: [],
    solids: [],
    sketchEntityIds: [],
    ghostedIds: [],
    ...over,
  };
}

describe('captureWorkspace', () => {
  it('keeps the sketch tool with only its locked fields, and sketch selection in Sketch', () => {
    const ws = captureWorkspace(
      input({
        activeToolId: 'sketch.rect',
        paramValues: { width: { value: 30, locked: true }, height: { value: 8, locked: false } },
        sketchEntityIds: ['e1'],
        ghostedIds: new Set(['z', 'a']),
      }),
    );
    expect(ws.sketchTool).toEqual({ id: 'sketch.rect', lockedParams: { width: 30 } });
    expect(ws.selection.sketchEntityIds).toEqual(['e1']);
    expect(ws.ghostedIds).toEqual(['a', 'z']);
  });

  it('keeps Part panels and selected bodies by feature id, never kernel handles', () => {
    const panel = { tool: 'extrude', draft: { distanceMm: 5 }, editingFeatureId: null };
    const ws = captureWorkspace(
      input({
        uiMode: 'part',
        activeToolId: 'sketch.line',
        toolPanel: panel,
        selectedSolids: [
          { kind: 'body', handleId: 'h1' },
          { kind: 'face', handleId: 'h2' },
        ],
        solids: [
          { handleId: 'h1', featureId: 'f1' },
          { handleId: 'h2', featureId: 'f2' },
        ],
        sketchEntityIds: ['ignored'],
        outliner: { open: true, docked: false, selectedNodeId: 'n1' },
        featuresOpen: true,
      }),
    );
    expect(ws.sketchTool).toBeNull();
    expect(ws.toolPanel).toEqual(panel);
    expect(ws.selection.bodyFeatureIds).toEqual(['f1']);
    expect(ws.selection.sketchEntityIds).toEqual([]);
    expect(ws.panels).toEqual({ outliner: true, outlinerDocked: false, features: true });
    expect(bodyRefsFor(['f1', 'gone'], [{ handleId: 'h9', featureId: 'f1' }])).toEqual([
      { kind: 'body', handleId: 'h9' },
    ]);
  });

  it('captures optional per-mode modeStates cleanly when provided', () => {
    const ws = captureWorkspace(
      input({
        uiMode: 'mesh',
        modeStates: { mesh: { selectionLevel: 'edge' } },
      }),
    );
    expect(ws.mode).toBe('mesh');
    expect(ws.modeStates).toEqual({ mesh: { selectionLevel: 'edge' } });
  });

  it('captures the saved 2-point measurements only when there are some', () => {
    const saved = [
      { id: 'm1', n: 1, a: { x: 0, y: 0, z: 0 }, b: { x: 3, y: 4, z: 0 }, visible: true },
    ];
    expect(captureWorkspace(input({ measurements: saved })).measurements).toEqual(saved);
    expect('measurements' in captureWorkspace(input({ measurements: [] }))).toBe(false);
    expect('measurements' in captureWorkspace(input({}))).toBe(false);
  });
});

type CountDraft = { distanceMm: number; mode: 'a' | 'b'; picks: readonly string[]; note?: string };
type FakeFeature = Extract<Feature, { readonly kind: 'split' }>;

function fakeSplitFeature(id: string): FakeFeature {
  return {
    id,
    kind: 'split',
    name: 'Split 1',
    suppressed: false,
    targetBodyIds: [],
    plane: { kind: 'base', plane: 'xy' },
    offsetMm: 0,
    keep: 'both',
  } as unknown as FakeFeature;
}

function draftFake() {
  const session = {
    draft: null as CountDraft | null,
    editingFeatureId: null as string | null,
    updateDraft: vi.fn<(patch: Partial<CountDraft>) => void>(),
  };
  const open = vi.fn<(tool: string, feature: FakeFeature | undefined) => void>();
  const adapter = draftAdapter<CountDraft, FakeFeature>({
    tools: ['count'],
    toolOf: () => 'count',
    session,
    isFeature: (feature): feature is FakeFeature => feature.kind === 'split',
    open,
  });
  return { session, open, adapter };
}

describe('tool panel capture and restore', () => {
  it('captures the open panel draft and reopens it in two steps', () => {
    const { session, open, adapter } = draftFake();
    expect(captureToolPanel([adapter])).toBeNull();
    session.draft = { distanceMm: 7, mode: 'b', picks: ['x'] };
    expect(captureToolPanel([adapter])).toEqual({
      tool: 'count',
      draft: { distanceMm: 7, mode: 'b', picks: ['x'] },
      editingFeatureId: null,
    });
    const panel = {
      tool: 'count',
      draft: { distanceMm: 9, mode: 'a', picks: ['y', 'z'] },
      editingFeatureId: null,
    };
    session.draft = null;
    expect(reopenToolPanel([adapter], panel, [])).toBe(true);
    expect(open).toHaveBeenCalledWith('count', undefined);
    expect(applyToolPanelDraft([adapter], panel)).toBe(false);
    session.draft = { distanceMm: 10, mode: 'b', picks: [] };
    expect(applyToolPanelDraft([adapter], panel)).toBe(true);
    expect(session.updateDraft).toHaveBeenCalledWith({
      distanceMm: 9,
      mode: 'a',
      picks: ['y', 'z'],
    });
  });

  it('drops saved fields of another type and prototype keys, keeps unknown optional ones', () => {
    const { session, adapter } = draftFake();
    session.draft = { distanceMm: 10, mode: 'b', picks: [] };
    const hostile = {
      tool: 'count',
      draft: { distanceMm: 'far', picks: 'none', note: 'kept', mode: 'a' },
      editingFeatureId: null,
    };
    expect(applyToolPanelDraft([adapter], hostile)).toBe(true);
    expect(session.updateDraft).toHaveBeenCalledWith({ note: 'kept', mode: 'a' });
  });

  it('opens a panel without a draft (Boolean, Split) and reports it while open', () => {
    const openSplit = vi.fn<(feature: FakeFeature | undefined) => void>();
    const session = { open: false, editingFeatureId: null as string | null };
    const adapter = openAdapter<FakeFeature>({
      tool: 'split',
      session,
      isFeature: (feature): feature is FakeFeature => feature.kind === 'split',
      open: openSplit,
    });
    expect(captureToolPanel([adapter])).toBeNull();
    session.open = true;
    session.editingFeatureId = 'f1';
    expect(captureToolPanel([adapter])).toEqual({
      tool: 'split',
      draft: null,
      editingFeatureId: 'f1',
    });
    const feature = fakeSplitFeature('f1');
    expect(
      reopenToolPanel([adapter], { tool: 'split', draft: null, editingFeatureId: 'f1' }, [feature]),
    ).toBe(true);
    expect(openSplit).toHaveBeenCalledWith(feature);
  });

  it('skips a feature that is gone, an unknown tool and a feature of the wrong kind', () => {
    const { adapter, open } = draftFake();
    const gone = { tool: 'count', draft: null, editingFeatureId: 'gone' };
    expect(reopenToolPanel([adapter], gone, [])).toBe(false);
    expect(
      reopenToolPanel([adapter], { tool: 'unknown', draft: null, editingFeatureId: null }, []),
    ).toBe(false);
    const other = { id: 'f2', kind: 'hole' } as unknown as Feature;
    expect(
      reopenToolPanel([adapter], { tool: 'count', draft: null, editingFeatureId: 'f2' }, [other]),
    ).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it('captures and restores Move, Move gizmo, and artwork tools without touching sketchId, and detects missing adapters', () => {
    let offsetDraft: {
      sketchId: string;
      pickedRegionIds: readonly string[];
      distanceMm: number;
      side: 'outside' | 'inside';
      corners: 'round' | 'sharp';
      original: 'keep' | 'remove';
      putOn: 'same' | 'new';
    } | null = {
      sketchId: 'sk-old',
      pickedRegionIds: ['r1'],
      distanceMm: 4.5,
      side: 'inside',
      corners: 'round',
      original: 'keep',
      putOn: 'same',
    };
    const updateOffset = vi.fn((patch: Partial<NonNullable<typeof offsetDraft>>) => {
      if (offsetDraft) offsetDraft = { ...offsetDraft, ...patch };
    });
    let gizmoOpen = true;
    const updateDeltaMm = vi.fn();
    const setSnapMode = vi.fn();
    const adapters = buildExtraToolAdapters({
      move: {
        open: false,
        draft: null,
        selectionName: '',
        start: vi.fn(),
        updateDraft: vi.fn(),
      },
      moveGizmo: {
        get open() {
          return gizmoOpen;
        },
        canMove: true,
        deltaMm: { x: 10, y: 0, z: 5 },
        snapMode: 'grid',
        openMove: () => {
          gizmoOpen = true;
        },
        updateDeltaMm,
        setSnapMode,
      },
      offset: {
        draft: offsetDraft,
        openOffset: () => {
          offsetDraft = {
            sketchId: 'sk-new',
            pickedRegionIds: [],
            distanceMm: 1,
            side: 'outside',
            corners: 'round',
            original: 'keep',
            putOn: 'same',
          };
        },
        updateDraft: updateOffset,
      },
      hatch: { draft: null, openHatch: vi.fn(), updateDraft: vi.fn() },
      strokeOutline: { draft: null, openStrokeOutline: vi.fn(), updateDraft: vi.fn() },
      combineRegions: { draft: null, openCombineRegions: vi.fn(), updateDraft: vi.fn() },
      project: { draft: null, openProject: vi.fn(), updateDraft: vi.fn() },
    });

    const capturedGizmo = captureToolPanel(adapters);
    expect(capturedGizmo?.tool).toBe('move-gizmo');
    if (!capturedGizmo) throw new Error('Expected captured move-gizmo panel');
    gizmoOpen = false;
    expect(reopenToolPanel(adapters, capturedGizmo, [])).toBe(true);
    expect(applyToolPanelDraft(adapters, capturedGizmo)).toBe(true);
    expect(updateDeltaMm).toHaveBeenCalledWith({ x: 10, y: 0, z: 5 });
    expect(setSnapMode).toHaveBeenCalledWith('grid');

    offsetDraft = {
      sketchId: 'sk-old',
      pickedRegionIds: ['r1'],
      distanceMm: 4.5,
      side: 'inside',
      corners: 'round',
      original: 'keep',
      putOn: 'same',
    };
    const capturedOffset = captureToolPanel(adapters.slice(2));
    expect(capturedOffset?.tool).toBe('offset');
    if (!capturedOffset) throw new Error('Expected captured offset panel');
    offsetDraft = null;
    expect(reopenToolPanel(adapters, capturedOffset, [])).toBe(true);
    expect(applyToolPanelDraft(adapters, capturedOffset)).toBe(true);
    expect(updateOffset).toHaveBeenCalledWith({
      pickedRegionIds: ['r1'],
      distanceMm: 4.5,
      side: 'inside',
      corners: 'round',
      original: 'keep',
      putOn: 'same',
    });
    expect(offsetDraft).toMatchObject({ sketchId: 'sk-new' });

    expect(hasToolPanelAdapter(adapters, 'offset')).toBe(true);
    expect(hasToolPanelAdapter(adapters, 'export-machine')).toBe(false);
  });

  it('captures, reopens, and restores image-place and image-scale drafts safely', () => {
    let placeDraft: PlaceImageDraft | null = {
      imageId: 'img-1',
      placement: {
        planeSource: { kind: 'base', plane: 'XZ' },
        originMm: { x: 0, y: 0, z: 0 },
        normal: { x: 0, y: -1, z: 0 },
        xAxis: { x: 1, y: 0, z: 0 },
        offsetMm: 12.5,
        rotationDeg: 0,
      },
      opacity: 0.45,
      locked: true,
      pickingFace: true,
      selectedFaceLabel: 'Extrude 1 · Top',
      focusOpacity: false,
    };
    let scaleDraft: ScaleImageDraft | null = null;
    const getScaleDraft = (): ScaleImageDraft | null => scaleDraft;
    const openPlace = vi.fn((imageId: string) => {
      placeDraft = {
        imageId,
        placement: {
          planeSource: { kind: 'base', plane: 'XY' },
          originMm: { x: 0, y: 0, z: 0 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
          offsetMm: 0,
          rotationDeg: 0,
        },
        opacity: 0.65,
        locked: false,
        pickingFace: false,
        selectedFaceLabel: null,
        focusOpacity: false,
      };
    });
    const openScale = vi.fn((imageId: string) => {
      scaleDraft = { imageId, point1: null, point2: null, distanceMm: 50 };
    });
    const adapters = buildExtraToolAdapters({
      move: { open: false, draft: null, selectionName: '', start: vi.fn(), updateDraft: vi.fn() },
      moveGizmo: {
        open: false,
        canMove: false,
        deltaMm: { x: 0, y: 0, z: 0 },
        snapMode: 'off',
        openMove: vi.fn(),
        updateDeltaMm: vi.fn(),
        setSnapMode: vi.fn(),
      },
      offset: { draft: null, openOffset: vi.fn(), updateDraft: vi.fn() },
      hatch: { draft: null, openHatch: vi.fn(), updateDraft: vi.fn() },
      strokeOutline: { draft: null, openStrokeOutline: vi.fn(), updateDraft: vi.fn() },
      combineRegions: { draft: null, openCombineRegions: vi.fn(), updateDraft: vi.fn() },
      project: { draft: null, openProject: vi.fn(), updateDraft: vi.fn() },
      projectImages: {
        get placeDraft() {
          return placeDraft;
        },
        get scaleDraft() {
          return scaleDraft;
        },
        openPlace,
        openScale,
        updatePlaceDraft: (patch) => {
          if (placeDraft) placeDraft = { ...placeDraft, ...patch };
        },
        updateScaleDraft: (patch) => {
          if (scaleDraft) scaleDraft = { ...scaleDraft, ...patch };
        },
      },
    });

    const capturedPlace = captureToolPanel(adapters);
    expect(capturedPlace?.tool).toBe('image-place');
    if (!capturedPlace) throw new Error('Expected captured image-place panel');
    placeDraft = null;
    expect(reopenToolPanel(adapters, capturedPlace, [])).toBe(true);
    expect(openPlace).toHaveBeenCalledWith('img-1');
    expect(applyToolPanelDraft(adapters, capturedPlace)).toBe(true);
    expect(placeDraft).toMatchObject({
      imageId: 'img-1',
      opacity: 0.45,
      locked: true,
      pickingFace: false,
      placement: { planeSource: { kind: 'base', plane: 'XZ' }, offsetMm: 12.5 },
    });

    placeDraft = null;
    scaleDraft = {
      imageId: 'img-1',
      point1: { planeMm: { x: 0, y: 0 }, pixel: { x: 100, y: 200 } },
      point2: { planeMm: { x: 30, y: 0 }, pixel: { x: 250, y: 200 } },
      distanceMm: 120,
    };
    const capturedScale = captureToolPanel(adapters);
    expect(capturedScale?.tool).toBe('image-scale');
    if (!capturedScale) throw new Error('Expected captured image-scale panel');
    scaleDraft = null;
    expect(reopenToolPanel(adapters, capturedScale, [])).toBe(true);
    expect(openScale).toHaveBeenCalledWith('img-1');
    expect(applyToolPanelDraft(adapters, capturedScale)).toBe(true);
    expect(scaleDraft).toMatchObject({
      imageId: 'img-1',
      distanceMm: 120,
      point1: { pixel: { x: 100, y: 200 } },
      point2: { pixel: { x: 250, y: 200 } },
    });

    expect(
      applyToolPanelDraft(adapters, {
        tool: 'image-scale',
        draft: { imageId: 'img-1', distanceMm: -5, point1: 'bad' },
        editingFeatureId: null,
      }),
    ).toBe(true);
    expect(getScaleDraft()?.distanceMm).toBe(120);
  });

  it('captures and reopens bridge, solidTools, move, and move-gizmo with editingFeatureId', () => {
    const patchSolidDraft = vi.fn();
    const openSolidFeature = vi.fn();
    const openBridge = vi.fn();
    const openEditMove = vi.fn();
    const updateRot = vi.fn();
    const updateDelta = vi.fn();
    const openMoveEdit = vi.fn();
    const moveDraft = { deltaMm: { x: 5, y: 0, z: 0 }, distanceMm: 5 };
    const solidFeature: Feature = {
      id: 'loft-1',
      kind: 'loft',
      name: 'Loft 1',
      suppressed: false,
      profileSketchIds: ['s1', 's2'],
      ruled: true,
      operation: 'new-body',
    };
    const bridgeFeature: Feature = {
      id: 'br-1',
      kind: 'bridge',
      name: 'Bridge 1',
      suppressed: false,
      nodeA: { sketchId: 's1', pointId: 'p1' },
      nodeB: { sketchId: 's2', pointId: 'p2' },
      profile: { kind: 'round', diameterMm: 4 },
      rotationDeg: 0,
      operation: 'new-body',
    };
    const moveFeature: Feature = {
      id: 'mv-1',
      kind: 'move',
      name: 'Move 1',
      suppressed: false,
      targetKind: 'solid',
      targetIds: ['b1'],
      deltaMm: { x: 3, y: 4, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 15 },
    };

    const adapters = [
      ...buildToolPanelAdapters({
        extrude: {
          draft: null,
          editingFeatureId: null,
          openExtrude: vi.fn(),
          updateDraft: vi.fn(),
        },
        revolve: {
          draft: null,
          editingFeatureId: null,
          openRevolve: vi.fn(),
          updateDraft: vi.fn(),
        },
        hole: { draft: null, editingFeatureId: null, openHole: vi.fn(), updateDraft: vi.fn() },
        fillet: { draft: null, editingFeatureId: null, openFillet: vi.fn(), updateDraft: vi.fn() },
        booleanSession: { open: false, editingFeatureId: null, openBoolean: vi.fn() },
        split: { open: false, editingFeatureId: null, openSplit: vi.fn() },
        bridge: {
          draft: {
            editingFeatureId: 'br-1',
            mode: 'two-nodes',
            nodeA: { ref: { sketchId: 's1', pointId: 'p1' }, label: 'P1' },
            nodeB: { ref: { sketchId: 's2', pointId: 'p2' }, label: 'P2' },
            direction: null,
            breakawayGapMm: 0,
            contactEnd: 'none',
            profileKind: 'circle',
            diameterMm: 4,
            widthMm: 4,
            heightMm: 4,
            wallMm: 1,
            rotationDeg: 0,
            operation: 'new-body',
            operationAuto: false,
            pickingSlot: null,
            warning: null,
          } as never,
          openBridge,
          updateDraft: vi.fn(),
        },
        solidTools: {
          draft: {
            kind: 'loft',
            data: { editingFeatureId: 'loft-1', sketchAId: 's1', sketchBId: 's2', ruled: true },
          } as never,
          editingFeatureId: 'loft-1',
          openTool: vi.fn(),
          openFeature: openSolidFeature,
          patchDraft: patchSolidDraft,
        },
      }),
      ...buildExtraToolAdapters({
        move: {
          open: false,
          editingFeatureId: 'mv-sk',
          draft: moveDraft as never,
          selectionName: 'Sketch 1',
          start: vi.fn(),
          openEdit: openMoveEdit,
          updateDraft: vi.fn(),
        },
        moveGizmo: {
          open: true,
          editingFeatureId: 'mv-1',
          canMove: true,
          deltaMm: { x: 3, y: 4, z: 0 },
          rotationDeg: { x: 0, y: 0, z: 15 },
          snapMode: '1mm',
          openMove: vi.fn(),
          openEditMove,
          updateDeltaMm: updateDelta,
          updateRotationDeg: updateRot,
          setSnapMode: vi.fn(),
        },
        offset: { draft: null, openOffset: vi.fn(), updateDraft: vi.fn() },
        hatch: { draft: null, openHatch: vi.fn(), updateDraft: vi.fn() },
        strokeOutline: { draft: null, openStrokeOutline: vi.fn(), updateDraft: vi.fn() },
        combineRegions: { draft: null, openCombineRegions: vi.fn(), updateDraft: vi.fn() },
        project: { draft: null, openProject: vi.fn(), updateDraft: vi.fn() },
      }),
    ];

    const brPanel = { tool: 'bridge', draft: { diameterMm: 6 }, editingFeatureId: 'br-1' };
    expect(reopenToolPanel(adapters, brPanel, [bridgeFeature])).toBe(true);
    expect(openBridge).toHaveBeenCalledWith(bridgeFeature);

    const loftPanel = { tool: 'loft', draft: { ruled: false }, editingFeatureId: 'loft-1' };
    expect(reopenToolPanel(adapters, loftPanel, [solidFeature])).toBe(true);
    expect(openSolidFeature).toHaveBeenCalledWith(solidFeature);
    expect(applyToolPanelDraft(adapters, loftPanel)).toBe(true);
    expect(patchSolidDraft).toHaveBeenCalledWith({ ruled: false });

    const gizmoPanel = {
      tool: 'move-gizmo',
      draft: {
        deltaMm: { x: 9, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 30 },
        snapMode: 'grid',
      },
      editingFeatureId: 'mv-1',
    };
    expect(reopenToolPanel(adapters, gizmoPanel, [moveFeature])).toBe(true);
    expect(openEditMove).toHaveBeenCalledWith(moveFeature);
    expect(applyToolPanelDraft(adapters, gizmoPanel)).toBe(true);
    expect(updateDelta).toHaveBeenCalledWith({ x: 9, y: 0, z: 0 });
    expect(updateRot).toHaveBeenCalledWith({ x: 0, y: 0, z: 30 });
  });
});
