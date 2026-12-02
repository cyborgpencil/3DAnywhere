import { describe, expect, it } from 'vitest';
import type { InputModifiers } from '@3da/core';
import { resolveKeyAction } from '../index';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('resolveKeyAction', () => {
  it('resolves CAD shortcuts, modifier combos, and editable-field suppression', () => {
    const cases = [
      { key: 'Escape', mods: NO_MODS, editable: false, expected: 'tool.leave' },
      { key: 'Enter', mods: NO_MODS, editable: false, expected: 'session.apply' },
      { key: 'z', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'edit.undo' },
      {
        key: 'Z',
        mods: { ...NO_MODS, ctrl: true, shift: true },
        editable: false,
        expected: 'edit.redo',
      },
      { key: 'y', mods: { ...NO_MODS, meta: true }, editable: false, expected: 'edit.redo' },
      { key: 'Delete', mods: NO_MODS, editable: false, expected: 'edit.delete' },
      { key: 'Backspace', mods: NO_MODS, editable: false, expected: 'edit.delete' },
      { key: 'L', mods: NO_MODS, editable: false, expected: 'tool.line' },
      { key: 'r', mods: NO_MODS, editable: false, expected: 'tool.rect' },
      { key: 'c', mods: NO_MODS, editable: false, expected: 'tool.circle' },
      { key: 'a', mods: NO_MODS, editable: false, expected: 'tool.arc' },
      { key: 'n', mods: NO_MODS, editable: false, expected: 'tool.node' },
      { key: 'd', mods: NO_MODS, editable: false, expected: 'tool.dimension' },
      { key: 'e', mods: NO_MODS, editable: false, expected: 'tool.extrude' },
      { key: 'g', mods: NO_MODS, editable: false, expected: 'tool.move' },
      { key: 'G', mods: NO_MODS, editable: false, expected: 'tool.move' },
      { key: 'g', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: 'g', mods: NO_MODS, editable: true, expected: null },
      { key: 'p', mods: NO_MODS, editable: false, expected: 'view.toggleProjection' },
      { key: 'P', mods: NO_MODS, editable: false, expected: 'view.toggleProjection' },
      { key: '=', mods: NO_MODS, editable: false, expected: 'view.zoomIn' },
      { key: '=', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'view.zoomIn' },
      { key: '+', mods: NO_MODS, editable: false, expected: 'view.zoomIn' },
      { key: '+', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'view.zoomIn' },
      { key: '-', mods: NO_MODS, editable: false, expected: 'view.zoomOut' },
      { key: 'f', mods: NO_MODS, editable: false, expected: 'view.fitAll' },
      { key: 'F', mods: NO_MODS, editable: false, expected: 'view.fitAll' },
      { key: 'Home', mods: NO_MODS, editable: false, expected: 'view.fitAll' },
      { key: 's', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'project.export' },
      { key: 'i', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'svg.import' },
      {
        key: 'e',
        mods: { ...NO_MODS, ctrl: true, shift: true },
        editable: false,
        expected: 'svg.export',
      },
      { key: 'e', mods: NO_MODS, editable: false, expected: 'tool.extrude' },
      { key: '=', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: '=', mods: { ...NO_MODS, meta: true }, editable: false, expected: null },
      { key: '+', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: '-', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: '-', mods: { ...NO_MODS, meta: true }, editable: false, expected: null },
      { key: '=', mods: { ...NO_MODS, alt: true }, editable: false, expected: null },
      { key: 'f', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: 'f', mods: { ...NO_MODS, shift: true }, editable: false, expected: null },
      { key: 'Home', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: 'Home', mods: { ...NO_MODS, shift: true }, editable: false, expected: null },
      { key: '/', mods: NO_MODS, editable: false, expected: 'command.search' },
      { key: 'k', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'command.search' },
      { key: 'm', mods: NO_MODS, editable: false, expected: 'tool.measure' },
      { key: 'm', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: 'k', mods: NO_MODS, editable: false, expected: 'tool.construct' },
      { key: 'k', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'command.search' },
      { key: 'd', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'edit.duplicate' },
      { key: 'c', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'edit.copy' },
      { key: 'v', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'edit.paste' },
      { key: 'a', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: 'edit.selectAll' },
      { key: '/', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'help.shortcuts' },
      { key: '?', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'help.shortcuts' },
      { key: 'F1', mods: NO_MODS, editable: false, expected: 'help.shortcuts' },
      { key: 'g', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'view.toggleGrid' },
      { key: 's', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'view.toggleSnap' },
      { key: 's', mods: NO_MODS, editable: false, expected: null },
      { key: 'c', mods: { ...NO_MODS, ctrl: true }, editable: true, expected: null },
      { key: 'F1', mods: NO_MODS, editable: true, expected: null },
      { key: 'k', mods: NO_MODS, editable: true, expected: null },
      { key: 'l', mods: NO_MODS, editable: true, expected: null },
      { key: 'p', mods: NO_MODS, editable: true, expected: null },
      { key: '=', mods: NO_MODS, editable: true, expected: null },
      { key: '+', mods: { ...NO_MODS, shift: true }, editable: true, expected: null },
      { key: 'f', mods: NO_MODS, editable: true, expected: null },
      { key: 'Home', mods: NO_MODS, editable: true, expected: null },
      { key: 'z', mods: { ...NO_MODS, ctrl: true }, editable: true, expected: null },
      { key: 'Escape', mods: NO_MODS, editable: true, expected: 'tool.leave' },
    ] as const;

    for (const { key, mods, editable, expected } of cases) {
      expect(
        resolveKeyAction({
          key,
          modifiers: mods,
          isEditableTarget: editable,
          timestampMs: 1,
        }),
      ).toBe(expected);
    }
  });
});
