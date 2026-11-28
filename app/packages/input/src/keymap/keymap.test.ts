import { describe, expect, it } from 'vitest';
import type { InputModifiers } from '@3da/core';
import { resolveKeyAction } from '../index';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('resolveKeyAction', () => {
  it('resolves starter CAD shortcuts and modifier combos', () => {
    expect(
      resolveKeyAction({
        key: 'Escape',
        modifiers: NO_MODS,
        isEditableTarget: false,
        timestampMs: 1,
      }),
    ).toBe('tool.leave');

    expect(
      resolveKeyAction({
        key: 'z',
        modifiers: { ...NO_MODS, ctrl: true },
        isEditableTarget: false,
        timestampMs: 2,
      }),
    ).toBe('edit.undo');

    expect(
      resolveKeyAction({
        key: 'Z',
        modifiers: { ...NO_MODS, ctrl: true, shift: true },
        isEditableTarget: false,
        timestampMs: 3,
      }),
    ).toBe('edit.redo');

    expect(
      resolveKeyAction({
        key: 'y',
        modifiers: { ...NO_MODS, meta: true },
        isEditableTarget: false,
        timestampMs: 4,
      }),
    ).toBe('edit.redo');

    expect(
      resolveKeyAction({
        key: 'L',
        modifiers: NO_MODS,
        isEditableTarget: false,
        timestampMs: 5,
      }),
    ).toBe('tool.line');

    expect(
      resolveKeyAction({
        key: '/',
        modifiers: NO_MODS,
        isEditableTarget: false,
        timestampMs: 6,
      }),
    ).toBe('command.search');
  });

  it('suppresses non-Escape shortcuts while typing in an editable element', () => {
    expect(
      resolveKeyAction({
        key: 'l',
        modifiers: NO_MODS,
        isEditableTarget: true,
        timestampMs: 1,
      }),
    ).toBeNull();

    expect(
      resolveKeyAction({
        key: 'Escape',
        modifiers: NO_MODS,
        isEditableTarget: true,
        timestampMs: 2,
      }),
    ).toBe('tool.leave');
  });
});
