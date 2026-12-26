import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocument, createDocumentStore, type CameraState } from '@3da/core';
import type { AppRuntime } from '../runtime';
import { createBlueprintActions, type BlueprintActions } from './blueprintActions';
import { createBlueprintCameraBinding, BLUEPRINT_VIEW_PERSIST_MS } from './blueprintCameraBinding';
import { getBlueprintUiState, patchBlueprintUi, resetBlueprintUi } from './blueprintUiState';
import { blueprintViewFromCamera, cameraFromBlueprintView } from './blueprintViewMath';

const TOP: CameraState = {
  position: { x: 0, y: 0, z: 200 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  projection: 'orthographic',
  zoom: 1,
};

function setup() {
  const store = createDocumentStore(createDocument({ name: 'T' }), { initialCamera: TOP });
  let n = 0;
  const runtime = { store, nextId: () => `id-${String(++n)}` } as unknown as AppRuntime;
  const camera = createBlueprintCameraBinding(runtime, () => store.getDocument());
  const toasts: string[] = [];
  const actions: BlueprintActions = createBlueprintActions({
    runtime,
    getDoc: () => store.getDocument(),
    camera,
    showToast: (text) => toasts.push(text),
  });
  return { store, camera, actions, toasts };
}

beforeEach(() => {
  resetBlueprintUi();
  patchBlueprintUi({ open: true });
});
afterEach(() => {
  vi.useRealTimers();
  resetBlueprintUi();
});

describe('blueprint actions', () => {
  it('creates numbered blueprints and makes the new one active', () => {
    const { store, actions } = setup();
    actions.newBlueprint();
    actions.newBlueprint();
    expect(store.getDocument().blueprints?.map((b) => b.name)).toEqual([
      'Blueprint 1',
      'Blueprint 2',
    ]);
    expect(getBlueprintUiState().activeBlueprintId).toBe(store.getDocument().blueprints?.[1]?.id);
  });

  it('adds boxes (creating a blueprint when none exists), selects each and caps at three', () => {
    const { store, actions, toasts } = setup();
    actions.addBox();
    expect(store.getDocument().blueprints).toHaveLength(1);
    actions.addBox();
    actions.addBox();
    const boxes = store.getDocument().blueprints?.[0]?.boxes ?? [];
    expect(boxes).toHaveLength(3);
    expect(getBlueprintUiState().selectedBoxId).toBe(boxes[2]?.id);
    actions.addBox();
    expect(store.getDocument().blueprints?.[0]?.boxes).toHaveLength(3);
    expect(getBlueprintUiState().capNotice).toBe(true);
    expect(toasts.at(-1)).toMatch(/3 models at most/);
  });

  it('places a held model in the selected empty box, then the next empty box, then a new box', () => {
    const { store, actions, toasts } = setup();
    actions.addBox();
    actions.addBox();
    const [first, second] = store.getDocument().blueprints?.[0]?.boxes ?? [];
    actions.selectBox(second?.id ?? null);
    expect(actions.addModel('body-a', 'Body A')).toBe(true);
    expect(store.getDocument().blueprints?.[0]?.boxes[1]?.modelRowId).toBe('body-a');
    expect(actions.addModel('body-b', 'Body B')).toBe(true);
    expect(store.getDocument().blueprints?.[0]?.boxes[0]?.modelRowId).toBe('body-b');
    expect(first?.id).toBe(store.getDocument().blueprints?.[0]?.boxes[0]?.id);
    expect(actions.addModel('body-c', 'Body C')).toBe(true);
    expect(store.getDocument().blueprints?.[0]?.boxes).toHaveLength(3);
    expect(actions.addModel('body-d', 'Body D')).toBe(false);
    expect(getBlueprintUiState().capNotice).toBe(true);
    expect(toasts).toHaveLength(1);
  });

  it('creates a blueprint and a box when a model is held with no blueprint', () => {
    const { store, actions } = setup();
    expect(actions.addModel('body-a', 'Body A')).toBe(true);
    const bp = store.getDocument().blueprints?.[0];
    expect(bp?.name).toBe('Blueprint 1');
    expect(bp?.boxes[0]?.modelName).toBe('Body A');
  });

  it('removes a box and moves the selection to a remaining box', () => {
    const { store, actions } = setup();
    actions.addBox();
    actions.addBox();
    const [a, b] = store.getDocument().blueprints?.[0]?.boxes ?? [];
    actions.selectBox(b?.id ?? null);
    actions.removeBox(b?.id ?? '');
    expect(store.getDocument().blueprints?.[0]?.boxes.map((x) => x.id)).toEqual([a?.id]);
    expect(getBlueprintUiState().selectedBoxId).toBe(a?.id);
  });
});

describe('per-box ViewCube binding', () => {
  it('snaps the main camera to the selected box view and keeps each box independent', () => {
    vi.useFakeTimers();
    const { store, camera, actions } = setup();
    actions.addBox();
    actions.addBox();
    const [a, b] = store.getDocument().blueprints?.[0]?.boxes ?? [];
    const stop = camera.start();

    actions.selectBox(a?.id ?? null);
    // Orbit the main camera (the ViewCube) to look along +X: this moves only box A.
    store.setCamera(
      cameraFromBlueprintView(store.getCamera(), {
        dir: { x: 1, y: 0, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        zoom: 2,
      }),
    );
    expect(getBlueprintUiState().liveViews[a?.id ?? '']?.dir.x).toBeCloseTo(1, 6);
    expect(getBlueprintUiState().liveViews[b?.id ?? '']).toBeUndefined();

    // Selecting box B snaps the main camera to B's (default isometric) view, not A's.
    actions.selectBox(b?.id ?? null);
    const afterB = blueprintViewFromCamera(store.getCamera());
    expect(afterB.dir.x).toBeCloseTo(0.5774, 3);
    expect(afterB.zoom).toBe(1);
    // Orbiting B must not change A.
    store.setCamera(
      cameraFromBlueprintView(store.getCamera(), {
        dir: { x: 0, y: 1, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        zoom: 1,
      }),
    );
    expect(getBlueprintUiState().liveViews[a?.id ?? '']?.dir.x).toBeCloseTo(1, 6);

    // Going back to A snaps the cube to A's view again.
    actions.selectBox(a?.id ?? null);
    expect(blueprintViewFromCamera(store.getCamera()).dir.x).toBeCloseTo(1, 6);
    expect(blueprintViewFromCamera(store.getCamera()).zoom).toBe(2);
    stop();
  });

  it('saves the live view into the document after the orbit settles and on flush', () => {
    vi.useFakeTimers();
    const { store, camera, actions } = setup();
    actions.addBox();
    const box = store.getDocument().blueprints?.[0]?.boxes[0];
    const stop = camera.start();
    store.setCamera(
      cameraFromBlueprintView(store.getCamera(), {
        dir: { x: 0, y: -1, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        zoom: 1,
      }),
    );
    expect(store.getDocument().blueprints?.[0]?.boxes[0]?.view.dir.y).not.toBe(-1);
    vi.advanceTimersByTime(BLUEPRINT_VIEW_PERSIST_MS + 5);
    expect(store.getDocument().blueprints?.[0]?.boxes[0]?.view.dir.y).toBeCloseTo(-1, 6);
    expect(box?.id).toBe(store.getDocument().blueprints?.[0]?.boxes[0]?.id);
    // The saved view is a transient change: it is not an undo step.
    expect(store.getHistorySnapshot().nextUndoLabel).not.toMatch(/view/i);
    stop();
  });

  it('does not mutate the main camera when selectBox runs while the sheet is closed', () => {
    const { store, actions } = setup();
    actions.addBox();
    const boxId = store.getDocument().blueprints?.[0]?.boxes[0]?.id ?? null;
    patchBlueprintUi({ open: false });
    const camBefore = store.getCamera();
    actions.selectBox(boxId);
    expect(store.getCamera()).toEqual(camBefore);
    expect(getBlueprintUiState().selectedBoxId).toBe(boxId);
  });

  it('restores the Part camera when the sheet closes', () => {
    const { store, camera, actions } = setup();
    camera.saveMainCamera();
    actions.addBox();
    store.setCamera(
      cameraFromBlueprintView(store.getCamera(), {
        dir: { x: 1, y: 0, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        zoom: 3,
      }),
    );
    camera.restoreMainCamera();
    expect(store.getCamera().position).toEqual(TOP.position);
    expect(store.getCamera().zoom).toBe(1);
  });
});
