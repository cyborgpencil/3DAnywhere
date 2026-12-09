import { describe, expect, it, vi } from 'vitest';
import type { ModeId, ModeModule } from '@3da/core';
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
      { id: 'svg', label: 'SVG', shortcut: 'Alt+4', digit: 'Digit4' },
      { id: 'cam', label: 'CAM', shortcut: 'Alt+6', digit: 'Digit6' },
    ]);
    expect(options.every((o) => o.disabledReason === undefined)).toBe(true);
    expect(getModeManifest('part')?.ownObjectTypes).toEqual(['body']);
    expect(getModeManifest('sketch')?.ghostableObjectTypes).toEqual(['body']);
  });

  it('filters disabled modes and caches lazy module loads by ModeId', async () => {
    const loadDisabled = vi.fn(() =>
      Promise.resolve({
        id: 'scan' as const,
        manifest: {
          id: 'scan' as const,
          label: 'Scan',
          shortcut: 'Alt+5',
          digit: 'Digit5',
          order: 5,
          enabled: false,
          ownObjectTypes: ['scan' as const],
          ghostableObjectTypes: ['body' as const],
          commands: [],
          keys: [],
        },
      }),
    );
    const meshMod: ModeModule = {
      id: 'mesh',
      manifest: {
        id: 'mesh',
        label: 'Mesh',
        shortcut: 'Alt+3',
        digit: 'Digit3',
        order: 3,
        enabled: true,
        ownObjectTypes: ['mesh'],
        ghostableObjectTypes: ['body'],
        commands: [{ id: 'tool.leave', label: 'Mesh Dummy' }],
        keys: [],
      },
    };
    const loadMesh = vi.fn(() => Promise.resolve(meshMod));
    const custom: readonly RegisteredModeEntry[] = [
      ...MODE_REGISTRY,
      { manifest: meshMod.manifest, loadModule: loadMesh },
      {
        manifest: {
          id: 'scan',
          label: 'Scan',
          shortcut: 'Alt+5',
          digit: 'Digit5',
          order: 5,
          enabled: false,
          ownObjectTypes: ['scan'],
          ghostableObjectTypes: ['body'],
          commands: [{ id: 'scan.import', label: 'Import Scan' }],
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
      'cam',
    ]);

    const cache = new Map<ModeId, Promise<ModeModule>>();
    const first = await loadModeModule('mesh', custom, cache);
    const second = await loadModeModule('mesh', custom, cache);
    expect(first).toBe(meshMod);
    expect(second).toBe(meshMod);
    expect(loadMesh).toHaveBeenCalledTimes(1);

    expect(await loadModeModule('scan', custom, cache)).toBeNull();
    expect(loadDisabled).not.toHaveBeenCalled();
  });

  it('collects mode commands and deduplicated key bindings cleanly', () => {
    const cmds = collectModeCommands();
    expect(cmds.some((c) => c.id === 'tool.line')).toBe(true);
    expect(cmds.some((c) => c.id === 'tool.extrude')).toBe(true);
    const keys = collectModeKeyBindings();
    expect(keys.some((k) => k.action === 'tool.extrude' && k.key === 'e')).toBe(true);
  });
});
