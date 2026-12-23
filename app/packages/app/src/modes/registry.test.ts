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
      { id: 'draw', label: 'Draw', shortcut: 'Alt+1', digit: 'Digit1' },
      { id: 'part', label: 'Part', shortcut: 'Alt+2', digit: 'Digit2' },
      {
        id: 'materials',
        label: 'Materials',
        shortLabel: 'Mat.',
        shortcut: 'Alt+8',
        digit: 'Digit8',
      },
      { id: 'mesh', label: 'Mesh', shortcut: 'Alt+3', digit: 'Digit3' },
      { id: 'scan', label: 'Scan', shortcut: 'Alt+5', digit: 'Digit5' },
      { id: 'cam', label: 'CAM', shortcut: 'Alt+6', digit: 'Digit6' },
      { id: 'motion', label: 'Motion', shortcut: 'Alt+7', digit: 'Digit7' },
      { id: 'measure', label: 'Measure', shortcut: 'Alt+9', digit: 'Digit9' },
      { id: 'render', label: 'Render', shortcut: 'Alt+0', digit: 'Digit0' },
      {
        id: 'electronics',
        label: 'Electronics',
        shortLabel: 'Elec',
        shortcut: '',
        digit: '',
      },
    ]);
    expect(options.every((o) => o.disabledReason === undefined)).toBe(true);
    expect(getModeManifest('part')?.ownObjectTypes).toEqual(['body']);
    expect(getModeManifest('draw')?.ghostableObjectTypes).toEqual(['body']);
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
      'measure',
      'render',
      'electronics',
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

  it('restores legacy Sketch (Alt+1) and SVG (Alt+4) when drawMode is opted out (?flag-drawMode=0)', async () => {
    try {
      setFeatureFlagOverride('drawMode', false);
      const options = enabledModeOptions();
      expect(options.map((o) => o.id)).toEqual([
        'sketch',
        'part',
        'materials',
        'mesh',
        'svg',
        'scan',
        'cam',
        'motion',
        'measure',
        'render',
        'electronics',
      ]);
      const cache = new Map<ModeId, Promise<ModeModule>>();
      expect(await loadModeModule('draw', MODE_REGISTRY, cache)).toBeNull();
    } finally {
      resetFeatureFlags();
    }
    const defaultCache = new Map<ModeId, Promise<ModeModule>>();
    expect(await loadModeModule('draw', MODE_REGISTRY, defaultCache)).toBe(drawModeModule);
    expect(await loadModeModule('svg', MODE_REGISTRY, defaultCache)).toBeNull();
  });
});

describe('Measure mode (measureMode flag)', () => {
  it('is enabled by default as Alt+9 and can be opted out via ?flag-measureMode=0', async () => {
    const measure = enabledModeOptions().find((o) => o.id === 'measure');
    expect(measure).toEqual({
      id: 'measure',
      label: 'Measure',
      shortcut: 'Alt+9',
      digit: 'Digit9',
    });
    const loaded = await loadModeModule('measure', MODE_REGISTRY, new Map());
    expect(loaded?.id).toBe('measure');
    expect(getModeManifest('measure')?.ownObjectTypes).toEqual([]);
    try {
      setFeatureFlagOverride('measureMode', false);
      expect(enabledModeOptions().some((o) => o.id === 'measure')).toBe(false);
      expect(await loadModeModule('measure')).toBeNull();
    } finally {
      resetFeatureFlags();
    }
  });
});

describe('Render mode (renderMode flag)', () => {
  it('is enabled by default as Alt+0 and can be opted out via ?flag-renderMode=0', async () => {
    const render = enabledModeOptions().find((o) => o.id === 'render');
    expect(render).toEqual({
      id: 'render',
      label: 'Render',
      shortcut: 'Alt+0',
      digit: 'Digit0',
    });
    const loaded = await loadModeModule('render', MODE_REGISTRY, new Map());
    expect(loaded?.id).toBe('render');
    expect(getModeManifest('render')?.ownObjectTypes).toEqual([]);
    expect(getModeManifest('render')?.ghostableObjectTypes).toEqual(['body', 'cam']);
    try {
      setFeatureFlagOverride('renderMode', false);
      expect(enabledModeOptions().some((o) => o.id === 'render')).toBe(false);
      expect(await loadModeModule('render')).toBeNull();
    } finally {
      resetFeatureFlags();
    }
  });
});

describe('Electronics mode (electronicsMode flag)', () => {
  it('is enabled by default as dropdown-only (no Alt+digit) and can be opted out via ?flag-electronicsMode=0', async () => {
    const electronics = enabledModeOptions().find((o) => o.id === 'electronics');
    expect(electronics).toEqual({
      id: 'electronics',
      label: 'Electronics',
      shortLabel: 'Elec',
      shortcut: '',
      digit: '',
    });
    expect(collectModeCommands().some((c) => c.id === 'mode.electronics')).toBe(true);
    const loaded = await loadModeModule('electronics', MODE_REGISTRY, new Map());
    expect(loaded?.id).toBe('electronics');
    try {
      setFeatureFlagOverride('electronicsMode', false);
      expect(enabledModeOptions().some((o) => o.id === 'electronics')).toBe(false);
      expect(await loadModeModule('electronics', MODE_REGISTRY, new Map())).toBeNull();
    } finally {
      resetFeatureFlags();
    }
  });
});
