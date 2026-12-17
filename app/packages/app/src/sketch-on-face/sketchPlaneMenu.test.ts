// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { setActiveSketchCommand } from '@3da/core';
import { createAppRuntime } from '../runtime';
import { buildSketchPlaneMenu } from './sketchPlaneMenu';

describe('buildSketchPlaneMenu', () => {
  it('returns undefined outside sketch/draw mode', () => {
    const rt = createAppRuntime({ useFakeKernel: true });
    expect(
      buildSketchPlaneMenu({
        uiMode: 'part',
        doc: rt.store.getDocument(),
        runtime: rt,
        activeFaceChrome: null,
        setOpenMenu: vi.fn(),
        onStartChangePlane: vi.fn(),
        onChangeSketchBasePlane: vi.fn(),
        showToast: vi.fn(),
      }),
    ).toBeUndefined();
  });

  it('describes active XY base plane and exposes Change…, quick XY/XZ/YZ, Look at plane, and Finish', () => {
    const rt = createAppRuntime({ useFakeKernel: true });
    const setOpenMenu = vi.fn();
    const onStartChangePlane = vi.fn();
    const onChangeSketchBasePlane = vi.fn();
    const onCreate3DSketch = vi.fn();
    const showToast = vi.fn();

    const menu = buildSketchPlaneMenu({
      uiMode: 'sketch',
      doc: rt.store.getDocument(),
      runtime: rt,
      activeFaceChrome: null,
      setOpenMenu,
      onStartChangePlane,
      onChangeSketchBasePlane,
      onCreate3DSketch,
      showToast,
    });

    expect(menu).toBeDefined();
    expect(menu?.shortLabel).toBe('XY');
    expect(menu?.activeKind).toBe('XY');
    expect(menu?.hasActiveSketch).toBe(true);
    expect(menu?.canChangePlane).toBe(true);
    expect(menu?.canLookAtPlane).toBe(true);

    menu?.onPickOrChangePlane();
    expect(onStartChangePlane).toHaveBeenCalledTimes(1);

    menu?.onChooseQuickPlane('XZ');
    expect(onChangeSketchBasePlane).toHaveBeenCalledWith('XZ');

    menu?.onChooseAuto();
    expect(rt.store.getDocument().activeSketchId).toBeNull();
    expect(showToast).toHaveBeenCalledWith('Auto plane — tap any face or plane');
  });

  it('describes Auto mode when activeSketchId is null and opens new-sketch on Pick plane…', () => {
    const rt = createAppRuntime({ useFakeKernel: true });
    rt.store.dispatch(setActiveSketchCommand(null));
    const setOpenMenu = vi.fn();
    const menu = buildSketchPlaneMenu({
      uiMode: 'sketch',
      doc: rt.store.getDocument(),
      runtime: rt,
      activeFaceChrome: {
        sourceLabel: null,
        outlineSegments: [],
        errorMessage: null,
        referenceChip: null,
        referenceStatus: 'linked',
        autoMode: true,
      },
      autoPlaneLabel: 'Extrude 1 · top face',
      setOpenMenu,
      onStartChangePlane: vi.fn(),
      onChangeSketchBasePlane: vi.fn(),
      onCreate3DSketch: vi.fn(),
      showToast: vi.fn(),
    });

    expect(menu?.shortLabel).toBe('Auto');
    expect(menu?.fullLabel).toBe('Extrude 1 · top face');
    expect(menu?.hasActiveSketch).toBe(false);
    expect(menu?.canChangePlane).toBe(false);
    expect(menu?.canLookAtPlane).toBe(false);

    menu?.onPickOrChangePlane();
    expect(setOpenMenu).toHaveBeenCalledWith('new-sketch');

    menu?.onChooseQuickPlane('XZ');
    expect(rt.store.getDocument().activeSketchId).not.toBeNull();
  });
});
