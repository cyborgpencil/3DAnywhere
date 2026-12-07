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
      { key: 'b', mods: NO_MODS, editable: false, expected: 'tool.boolean' },
      { key: 'B', mods: NO_MODS, editable: false, expected: 'tool.boolean' },
      { key: 'b', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: 'b', mods: NO_MODS, editable: true, expected: null },
      { key: 'e', mods: NO_MODS, editable: false, expected: 'tool.extrude' },
      { key: 'g', mods: NO_MODS, editable: false, expected: 'tool.move' },
      { key: 'G', mods: NO_MODS, editable: false, expected: 'tool.move' },
      { key: 'g', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: 'g', mods: NO_MODS, editable: true, expected: null },
      { key: 'x', mods: NO_MODS, editable: false, expected: 'tool.split' },
      { key: 'X', mods: NO_MODS, editable: false, expected: 'tool.split' },
      { key: 'x', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: 'x', mods: NO_MODS, editable: true, expected: null },
      { key: 'p', mods: NO_MODS, editable: false, expected: 'view.toggleProjection' },
      { key: 'P', mods: NO_MODS, editable: false, expected: 'view.toggleProjection' },
      { key: '=', mods: NO_MODS, editable: false, expected: 'view.zoomIn' },
      { key: '=', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'view.zoomIn' },
      { key: '+', mods: NO_MODS, editable: false, expected: 'view.zoomIn' },
      { key: '+', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'view.zoomIn' },
      { key: '-', mods: NO_MODS, editable: false, expected: 'view.zoomOut' },
      { key: 'f', mods: NO_MODS, editable: false, expected: 'view.fitAll' },
      { key: '1', mods: NO_MODS, editable: false, expected: 'select.vertex' },
      { key: '2', mods: NO_MODS, editable: false, expected: 'select.edge' },
      { key: '3', mods: NO_MODS, editable: false, expected: 'select.face' },
      { key: '1', mods: { ...NO_MODS, alt: true }, editable: false, expected: null },
      { key: '2', mods: NO_MODS, editable: true, expected: null },
      { key: 'Tab', mods: NO_MODS, editable: false, expected: 'select.toggleBody' },
      { key: 'Tab', mods: { ...NO_MODS, shift: true }, editable: false, expected: null },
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
      { key: 'f', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'tool.fillet' },
      { key: 'c', mods: { ...NO_MODS, shift: true }, editable: false, expected: 'tool.chamfer' },
      { key: 's', mods: NO_MODS, editable: false, expected: 'sketch.newOnFace' },
      { key: 't', mods: NO_MODS, editable: false, expected: 'tool.trim' },
      { key: 'T', mods: NO_MODS, editable: false, expected: 'tool.trim' },
      { key: 't', mods: { ...NO_MODS, ctrl: true }, editable: false, expected: null },
      { key: 't', mods: NO_MODS, editable: true, expected: null },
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

    const numpadCases = [
      { key: '1', code: 'Numpad1', mods: NO_MODS, expected: 'view.front' },
      { key: 'End', code: 'Numpad1', mods: NO_MODS, expected: 'view.front' },
      { key: '1', code: 'Numpad1', mods: { ...NO_MODS, ctrl: true }, expected: 'view.back' },
      { key: '3', code: 'Numpad3', mods: NO_MODS, expected: 'view.right' },
      { key: '3', code: 'Numpad3', mods: { ...NO_MODS, ctrl: true }, expected: 'view.left' },
      { key: '7', code: 'Numpad7', mods: NO_MODS, expected: 'view.top' },
      { key: '7', code: 'Numpad7', mods: { ...NO_MODS, ctrl: true }, expected: 'view.bottom' },
      { key: '5', code: 'Numpad5', mods: NO_MODS, expected: 'view.toggleProjection' },
      { key: '1', code: 'Digit1', mods: NO_MODS, expected: 'select.vertex' },
      { key: '2', code: 'Digit2', mods: NO_MODS, expected: 'select.edge' },
      { key: '3', code: 'Digit3', mods: NO_MODS, expected: 'select.face' },
      { key: '2', code: 'Numpad2', mods: NO_MODS, expected: null },
    ] as const;

    for (const { key, code, mods, expected } of numpadCases) {
      expect(
        resolveKeyAction({
          key,
          code,
          modifiers: mods,
          isEditableTarget: false,
          timestampMs: 1,
        }),
      ).toBe(expected);
    }
  });
});
