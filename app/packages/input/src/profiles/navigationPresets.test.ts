import { describe, expect, it } from 'vitest';
import {
  createDefaultWorkspace,
  DEFAULT_WORKSPACE_NAVIGATION,
  parseWorkspace,
  type InputModifiers,
} from '@3da/core';
import {
  BLENDER_EXTRA_KEYMAP,
  NAVIGATION_PRESETS,
  createInputNormalizer,
  resolveNavigationConfig,
} from '../index';

const NO_MODS: InputModifiers = { shift: false, alt: false, ctrl: false, meta: false };

describe('navigationPresets (Item 13)', () => {
  it('defines only Default and Blender presets (no Mobile preset), each with mouse/keyboard and touch rows', () => {
    expect(Object.keys(NAVIGATION_PRESETS).sort()).toEqual(['blender', 'default']);
    for (const key of ['default', 'blender'] as const) {
      expect(NAVIGATION_PRESETS[key].mouseKeyboardRows.length).toBeGreaterThan(0);
      expect(NAVIGATION_PRESETS[key].touchRows.length).toBeGreaterThan(0);
    }
  });

  it('supports Alt+Left emulate 3-button mouse orbit, Shift+Alt+Left pan, and Ctrl+Alt+Left zoom', () => {
    const cfg = resolveNavigationConfig({
      preset: 'blender',
      emulateThreeButtonMouse: true,
      zoomToCursor: true,
    });
    const norm = createInputNormalizer({
      profiles: cfg.profiles,
      keymap: cfg.extraKeymap,
      hasActiveTool: () => true,
    });

    // Alt + Left drag -> orbit
    norm.handlePointer({
      pointerId: 1,
      device: 'mouse',
      phase: 'down',
      button: 0,
      buttons: 1,
      position: { x: 100, y: 100 },
      modifiers: { ...NO_MODS, alt: true },
      timestampMs: 10,
    });
    const orbit = norm.handlePointer({
      pointerId: 1,
      device: 'mouse',
      phase: 'move',
      button: 0,
      buttons: 1,
      position: { x: 130, y: 110 },
      modifiers: { ...NO_MODS, alt: true },
      timestampMs: 20,
    });
    expect(orbit[0]?.channel).toBe('view');
    expect(orbit[0]?.channel === 'view' && orbit[0].event.kind).toBe('orbit');
    norm.reset();

    // Shift + Alt + Left drag -> pan
    norm.handlePointer({
      pointerId: 2,
      device: 'mouse',
      phase: 'down',
      button: 0,
      buttons: 1,
      position: { x: 100, y: 100 },
      modifiers: { ...NO_MODS, alt: true, shift: true },
      timestampMs: 30,
    });
    const pan = norm.handlePointer({
      pointerId: 2,
      device: 'mouse',
      phase: 'move',
      button: 0,
      buttons: 1,
      position: { x: 125, y: 120 },
      modifiers: { ...NO_MODS, alt: true, shift: true },
      timestampMs: 40,
    });
    expect(pan[0]?.channel === 'view' && pan[0].event.kind).toBe('pan');
    norm.reset();

    // Ctrl + Alt + Left drag -> zoom
    norm.handlePointer({
      pointerId: 3,
      device: 'mouse',
      phase: 'down',
      button: 0,
      buttons: 1,
      position: { x: 100, y: 100 },
      modifiers: { ...NO_MODS, alt: true, ctrl: true },
      timestampMs: 50,
    });
    const zoom = norm.handlePointer({
      pointerId: 3,
      device: 'mouse',
      phase: 'move',
      button: 0,
      buttons: 1,
      position: { x: 100, y: 80 },
      modifiers: { ...NO_MODS, alt: true, ctrl: true },
      timestampMs: 60,
    });
    expect(zoom[0]?.channel === 'view' && zoom[0].event.kind).toBe('zoom');
  });

  it('uses Blender 2-finger orbit + 3-finger pan on touch and Blender Numpad keys on desktop', () => {
    const cfg = resolveNavigationConfig({
      preset: 'blender',
      emulateThreeButtonMouse: false,
      zoomToCursor: false,
    });
    const norm = createInputNormalizer({
      profiles: cfg.profiles,
      keymap: BLENDER_EXTRA_KEYMAP,
      hasActiveTool: () => false,
    });

    // 2-finger touch drag -> orbit
    norm.handlePointer({
      pointerId: 10,
      device: 'touch',
      phase: 'down',
      button: 0,
      buttons: 1,
      position: { x: 100, y: 100 },
      modifiers: NO_MODS,
      timestampMs: 10,
    });
    norm.handlePointer({
      pointerId: 11,
      device: 'touch',
      phase: 'down',
      button: 0,
      buttons: 1,
      position: { x: 140, y: 100 },
      modifiers: NO_MODS,
      timestampMs: 12,
    });
    const twoOrbit = norm.handlePointer({
      pointerId: 10,
      device: 'touch',
      phase: 'move',
      button: 0,
      buttons: 1,
      position: { x: 120, y: 100 },
      modifiers: NO_MODS,
      timestampMs: 20,
    });
    expect(twoOrbit.some((i) => i.channel === 'view' && i.event.kind === 'orbit')).toBe(true);

    // 3rd finger down -> 3-finger pan
    norm.handlePointer({
      pointerId: 12,
      device: 'touch',
      phase: 'down',
      button: 0,
      buttons: 1,
      position: { x: 130, y: 140 },
      modifiers: NO_MODS,
      timestampMs: 25,
    });
    const threePan = norm.handlePointer({
      pointerId: 12,
      device: 'touch',
      phase: 'move',
      button: 0,
      buttons: 1,
      position: { x: 160, y: 170 },
      modifiers: NO_MODS,
      timestampMs: 30,
    });
    expect(threePan[0]?.channel === 'view' && threePan[0].event.kind).toBe('pan');

    // Blender Numpad keys
    const keyOrbit = norm.handleKey({
      key: '4',
      code: 'Numpad4',
      modifiers: NO_MODS,
      isEditableTarget: false,
      timestampMs: 40,
    });
    expect(keyOrbit[0]).toEqual({ channel: 'action', action: 'view.orbitLeft', timestampMs: 40 });
    const keyFrame = norm.handleKey({
      key: '.',
      code: 'NumpadPeriod',
      modifiers: NO_MODS,
      isEditableTarget: false,
      timestampMs: 50,
    });
    expect(keyFrame[0]).toEqual({
      channel: 'action',
      action: 'view.frameSelected',
      timestampMs: 50,
    });

    // Unknown preset names in damaged workspace safely fall back to Default
    const parsed = parseWorkspace({
      ...createDefaultWorkspace('part'),
      navigation: { preset: 'mobile', emulateThreeButtonMouse: true, zoomToCursor: false },
    });
    expect(parsed?.navigation).toEqual({
      ...DEFAULT_WORKSPACE_NAVIGATION,
      emulateThreeButtonMouse: true,
      zoomToCursor: false,
    });
  });
});
