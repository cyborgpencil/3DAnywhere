import {
  DEFAULT_WORKSPACE_NAVIGATION,
  type NavigationPresetId,
  type WorkspaceNavigation,
} from '@3da/core';
import type { KeyBinding } from '../keymap/keymap';
import type { RawPointerDevice } from '../pointer/types';
import type { InputProfile } from './profiles';

export type NavigationBindingRow = {
  readonly action: string;
  readonly binding: string;
};

export type NavigationPresetSpec = {
  readonly id: NavigationPresetId;
  readonly label: string;
  readonly summary: string;
  readonly mouseKeyboardRows: readonly NavigationBindingRow[];
  readonly touchRows: readonly NavigationBindingRow[];
  readonly profiles: Partial<Record<RawPointerDevice, Partial<InputProfile>>>;
};

/**
 * Verified against Blender `blender_default.py` (`km_view3d`) & `rna_userdef.cc`:
 * - Numpad 1/3/7 (+Ctrl opposite), 5 (persp/ortho), Home (view_all) already in DEFAULT_KEYMAP
 * - Numpad 2/4/6/8 orbit 15 deg, Ctrl+Numpad 2/4/6/8 pan, Shift+Numpad 4/6 roll
 * - Numpad 9 opposite 180 deg, Numpad . view selected, Numpad +/- zoom
 */
export const BLENDER_EXTRA_KEYMAP: readonly KeyBinding[] = [
  {
    key: '2',
    code: 'Numpad2',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.orbitDown',
  },
  {
    key: '8',
    code: 'Numpad8',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.orbitUp',
  },
  {
    key: '4',
    code: 'Numpad4',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.orbitLeft',
  },
  {
    key: '6',
    code: 'Numpad6',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.orbitRight',
  },
  {
    key: '9',
    code: 'Numpad9',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.orbitOpposite',
  },
  { key: '2', code: 'Numpad2', ctrlOrMeta: true, shift: false, alt: false, action: 'view.panDown' },
  { key: '8', code: 'Numpad8', ctrlOrMeta: true, shift: false, alt: false, action: 'view.panUp' },
  { key: '4', code: 'Numpad4', ctrlOrMeta: true, shift: false, alt: false, action: 'view.panLeft' },
  {
    key: '6',
    code: 'Numpad6',
    ctrlOrMeta: true,
    shift: false,
    alt: false,
    action: 'view.panRight',
  },
  { key: '4', code: 'Numpad4', ctrlOrMeta: false, shift: true, alt: false, action: 'view.rollCcw' },
  { key: '6', code: 'Numpad6', ctrlOrMeta: false, shift: true, alt: false, action: 'view.rollCw' },
  {
    key: '.',
    code: 'NumpadPeriod',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.frameSelected',
  },
  {
    key: '+',
    code: 'NumpadAdd',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.zoomIn',
  },
  {
    key: '-',
    code: 'NumpadSubtract',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.zoomOut',
  },
];

export const NAVIGATION_PRESETS: Readonly<Record<NavigationPresetId, NavigationPresetSpec>> = {
  default: {
    id: 'default',
    label: 'Default',
    summary: 'Current 3DAnywhere mouse, keyboard & touch bindings.',
    mouseKeyboardRows: [
      { action: 'Orbit', binding: 'Middle drag' },
      { action: 'Pan', binding: 'Shift + Middle drag' },
      { action: 'Zoom', binding: 'Wheel / + -' },
      { action: 'Views / Fit', binding: 'Numpad 1, 3, 5, 7 / F' },
    ],
    touchRows: [
      { action: 'Orbit', binding: '1-finger empty drag' },
      { action: 'Pan & Zoom', binding: '2-finger drag & pinch' },
    ],
    profiles: {
      mouse: {
        ctrlMiddleDragAction: 'none',
        emulateThreeButtonMouse: false,
      },
      touch: {
        primaryDragWithoutTool: 'orbit',
        twoFingerPanZoom: true,
        twoFingerDragAction: 'pan',
        threeFingerPan: false,
      },
    },
  },
  blender: {
    id: 'blender',
    label: 'Blender',
    summary: 'Matches Blender 3D Viewport navigation, Numpad views & 3-button mouse emulation.',
    mouseKeyboardRows: [
      { action: 'Orbit', binding: 'Middle drag (or Alt+Left*)' },
      { action: 'Pan', binding: 'Shift + Middle (or Shift+Alt+Left*)' },
      { action: 'Zoom', binding: 'Wheel / Ctrl+Middle (or Ctrl+Alt+Left*)' },
      { action: 'Numpad', binding: '1/3/7 Views · 2/4/6/8/9 Orbit · 5 Ortho · .' },
    ],
    touchRows: [
      { action: 'Orbit & Zoom', binding: '2-finger drag & pinch' },
      { action: 'Pan', binding: '3-finger drag (1-finger = select)' },
    ],
    profiles: {
      mouse: {
        ctrlMiddleDragAction: 'zoom',
        emulateThreeButtonMouse: false,
      },
      touch: {
        primaryDragWithoutTool: 'select-or-none',
        twoFingerPanZoom: true,
        twoFingerDragAction: 'orbit',
        threeFingerPan: true,
      },
    },
  },
};

export type ResolvedNavigationConfig = {
  readonly prefs: WorkspaceNavigation;
  readonly profiles: Partial<Record<RawPointerDevice, Partial<InputProfile>>>;
  readonly extraKeymap: readonly KeyBinding[];
};

/** Resolves effective `@3da/input` profiles and extra key bindings from workspace navigation prefs. */
export function resolveNavigationConfig(
  prefs: WorkspaceNavigation = DEFAULT_WORKSPACE_NAVIGATION,
): ResolvedNavigationConfig {
  const spec = NAVIGATION_PRESETS[prefs.preset];
  const emulate = prefs.emulateThreeButtonMouse;
  return {
    prefs,
    profiles: {
      ...spec.profiles,
      mouse: {
        ...spec.profiles.mouse,
        emulateThreeButtonMouse: emulate,
      },
    },
    extraKeymap: spec.id === 'blender' ? BLENDER_EXTRA_KEYMAP : [],
  };
}
