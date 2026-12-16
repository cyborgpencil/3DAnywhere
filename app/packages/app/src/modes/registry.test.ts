import { describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride, type ModeId, type ModeModule } from '@3da/core';
import { drawModeModule } from './drawModeRuntime';
import {
  MODE_REGISTRY,
  collectModeCommands,
  collectModeKeyBindings,
  enabledModeManifests,
  enabledModeOptions,
  getModeManifest,
  loadModeModule,
  type RegisteredModeEntry,
} from './registry';

describe('MODE_REGISTRY (Chunk 0)', () => {
  it('lists only built/enabled modes with zero Coming soon options', () => {
    const options = enabledModeOptions();
    expect(options).toEqual([
      { id: 'sketch', label: 'Sketch', shortcut: 'Alt+1', digit: 'Digit1' },
      { id: 'part', label: 'Part', shortcut: 'Alt+2', digit: 'Digit2' },
      {
        id: 'materials',
        label: 'Materials',
        shortLabel: 'Mat.',
        shortcut: 'Alt+8',
        digit: 'Digit8',
      },
      { id: 'mesh', label: 'Mesh', shortcut: 'Alt+3', digit: 'Digit3' },
      { id: 'svg', label: 'SVG', shortcut: 'Alt+4', digit: 'Digit4' },
      { id: 'scan', label: 'Scan', shortcut: 'Alt+5', digit: 'Digit5' },
      { id: 'cam', label: 'CAM', shortcut: 'Alt+6', digit: 'Digit6' },
      { id: 'motion', label: 'Motion', shortcut: 'Alt+7', digit: 'Digit7' },
    ]);
    expect(options.every((o) => o.disabledReason === undefined)).toBe(true);
    expect(getModeManifest('part')?.ownObjectTypes).toEqual(['body']);
    expect(getModeManifest('sketch')?.ghostableObjectTypes).toEqual(['body']);
  });

  it('filters disabled modes and caches lazy module loads by ModeId', async () => {
    const loadDisabled = vi.fn(() =>
      Promise.resolve({
        id: 'motion' as const,
        manifest: {
          id: 'motion' as const,
          label: 'Motion',
          shortcut: 'Alt+7',
          digit: 'Digit7',
          order: 7,
          enabled: false,
          ownObjectTypes: ['body' as const],
          ghostableObjectTypes: ['body' as const],
          commands: [],
          keys: [],
        },
      }),
    );
    const customMod: ModeModule = {
      id: 'mesh',
      manifest: {
        id: 'mesh',
        label: 'Mesh',
        shortcut: 'Alt+3',
        digit: 'Digit3',
        order: 3.5,
        enabled: true,
        ownObjectTypes: ['mesh'],
        ghostableObjectTypes: ['body'],
        commands: [{ id: 'tool.leave', label: 'Mesh Dummy' }],
        keys: [],
      },
    };
    const loadCustom = vi.fn(() => Promise.resolve(customMod));
    const custom: readonly RegisteredModeEntry[] = [
      ...MODE_REGISTRY.filter(
        (entry) => entry.manifest.id !== 'mesh' && entry.manifest.id !== 'motion',
      ),
      { manifest: customMod.manifest, loadModule: loadCustom },
      {
        manifest: {
          id: 'motion',
          label: 'Motion',
          shortcut: 'Alt+7',
          digit: 'Digit7',
          order: 7,
          enabled: false,
          ownObjectTypes: ['body'],
          ghostableObjectTypes: ['body'],
          commands: [{ id: 'motion.play', label: 'Play' }],
          keys: [],
        },
        loadModule: loadDisabled,
      },
    ];
    expect(enabledModeManifests(custom).map((m) => m.id)).toEqual([
      'sketch',
      'part',
      'materials',
      'mesh',
      'svg',
      'scan',
      'cam',
    ]);

    const cache = new Map<ModeId, Promise<ModeModule>>();
    const first = await loadModeModule('mesh', custom, cache);
    const second = await loadModeModule('mesh', custom, cache);
    expect(first).toBe(customMod);
    expect(second).toBe(customMod);
    expect(loadCustom).toHaveBeenCalledTimes(1);

    expect(await loadModeModule('motion', custom, cache)).toBeNull();
    expect(loadDisabled).not.toHaveBeenCalled();
  });

  it('collects mode commands and deduplicated key bindings cleanly', () => {
    const cmds = collectModeCommands();
    expect(cmds.some((c) => c.id === 'tool.line')).toBe(true);
    expect(cmds.some((c) => c.id === 'tool.extrude')).toBe(true);
    const keys = collectModeKeyBindings();
    expect(keys.some((k) => k.action === 'tool.extrude' && k.key === 'e')).toBe(true);
  });

  it('switches Sketch and SVG to unified Draw mode (Alt+1) when drawMode is enabled', async () => {
    try {
      setFeatureFlagOverride('drawMode', true);
      const options = enabledModeOptions();
      expect(options.map((o) => o.id)).toEqual([
        'draw',
        'part',
        'materials',
        'mesh',
        'scan',
        'cam',
        'motion',
      ]);
      expect(options[0]).toEqual({
        id: 'draw',
        label: 'Draw',
        shortcut: 'Alt+1',
        digit: 'Digit1',
      });
      const cache = new Map<ModeId, Promise<ModeModule>>();
      expect(await loadModeModule('draw', MODE_REGISTRY, cache)).toBe(drawModeModule);
      expect(await loadModeModule('svg', MODE_REGISTRY, cache)).toBeNull();
    } finally {
      resetFeatureFlags();
    }
  });
});
