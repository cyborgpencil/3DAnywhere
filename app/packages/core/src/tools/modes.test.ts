import { describe, expect, it } from 'vitest';
import { isModeId, MODE_IDS, toModeOption, type ModeManifest } from './modes';

describe('mode framework contracts (core)', () => {
  it('recognizes only valid ModeId strings', () => {
    for (const id of MODE_IDS) {
      expect(isModeId(id)).toBe(true);
    }
    expect(isModeId('sketch')).toBe(true);
    expect(isModeId('draw')).toBe(true);
    expect(isModeId('part')).toBe(true);
    expect(isModeId('mesh')).toBe(true);
    expect(isModeId('bogus')).toBe(false);
    expect(isModeId(null)).toBe(false);
    expect(isModeId(42)).toBe(false);
  });

  it('derives ModeOptionDescriptor from a ModeManifest', () => {
    const manifest: ModeManifest = {
      id: 'mesh',
      label: 'Mesh',
      shortcut: 'Alt+3',
      digit: 'Digit3',
      order: 3,
      enabled: true,
      ownObjectTypes: ['mesh'],
      ghostableObjectTypes: ['body', 'sketch'],
      commands: [{ id: 'mesh.merge', label: 'Merge', shortcut: 'Alt+M' }],
      keys: [{ key: 'm', alt: true, action: 'tool.leave' }],
    };
    expect(toModeOption(manifest)).toEqual({
      id: 'mesh',
      label: 'Mesh',
      shortcut: 'Alt+3',
      digit: 'Digit3',
    });
  });
});
