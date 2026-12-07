import type { AppActionId } from '@3da/core';
import type { RawKeySample } from '../pointer/types';

export type KeyBinding = {
  readonly key: string;
  readonly code?: string | undefined;
  readonly ctrlOrMeta?: boolean | undefined;
  readonly shift?: boolean | undefined;
  readonly alt?: boolean | undefined;
  readonly action: AppActionId;
};

/** Starter keyboard shortcut map from design/DESIGN.md §14. */
export const DEFAULT_KEYMAP: readonly KeyBinding[] = [
  { key: 'Escape', action: 'tool.leave' },
  { key: 'Enter', action: 'session.apply' },
  { key: 'z', ctrlOrMeta: true, shift: false, action: 'edit.undo' },
  { key: 'z', ctrlOrMeta: true, shift: true, action: 'edit.redo' },
  { key: 'y', ctrlOrMeta: true, shift: false, action: 'edit.redo' },
  { key: 'Delete', action: 'edit.delete' },
  { key: 'Backspace', action: 'edit.delete' },
  { key: 'l', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.line' },
  { key: 'r', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.rect' },
  { key: 'c', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.circle' },
  { key: 'a', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.arc' },
  { key: 'n', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.node' },
  { key: 't', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.trim' },
  { key: 'd', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.dimension' },
  { key: 'e', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.extrude' },
  { key: 'b', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.boolean' },
  { key: 'f', ctrlOrMeta: false, shift: true, alt: false, action: 'tool.fillet' },
  { key: 'c', ctrlOrMeta: false, shift: true, alt: false, action: 'tool.chamfer' },
  { key: 'g', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.move' },
  { key: 'x', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.split' },
  { key: 'p', ctrlOrMeta: false, shift: true, alt: false, action: 'tool.project' },
  { key: 'p', ctrlOrMeta: false, shift: false, alt: false, action: 'view.toggleProjection' },
  {
    key: '5',
    code: 'Numpad5',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.toggleProjection',
  },
  {
    key: '1',
    code: 'Numpad1',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.front',
  },
  {
    key: '1',
    code: 'Numpad1',
    ctrlOrMeta: true,
    shift: false,
    alt: false,
    action: 'view.back',
  },
  {
    key: '3',
    code: 'Numpad3',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.right',
  },
  {
    key: '3',
    code: 'Numpad3',
    ctrlOrMeta: true,
    shift: false,
    alt: false,
    action: 'view.left',
  },
  {
    key: '7',
    code: 'Numpad7',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: 'view.top',
  },
  {
    key: '7',
    code: 'Numpad7',
    ctrlOrMeta: true,
    shift: false,
    alt: false,
    action: 'view.bottom',
  },
  { key: '=', ctrlOrMeta: false, alt: false, action: 'view.zoomIn' },
  { key: '+', ctrlOrMeta: false, alt: false, action: 'view.zoomIn' },
  { key: '-', ctrlOrMeta: false, shift: false, alt: false, action: 'view.zoomOut' },
  { key: 'f', ctrlOrMeta: false, shift: false, alt: false, action: 'view.fitAll' },
  { key: 'Home', ctrlOrMeta: false, shift: false, alt: false, action: 'view.fitAll' },
  { key: 's', ctrlOrMeta: true, action: 'project.export' },
  { key: 'i', ctrlOrMeta: true, shift: false, action: 'svg.import' },
  { key: 'e', ctrlOrMeta: true, shift: true, action: 'svg.export' },
  { key: '/', ctrlOrMeta: false, shift: false, alt: false, action: 'command.search' },
  { key: 'k', ctrlOrMeta: true, shift: false, action: 'command.search' },
  { key: 'm', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.measure' },
  { key: 'k', ctrlOrMeta: false, shift: false, alt: false, action: 'tool.construct' },
  { key: 'd', ctrlOrMeta: true, shift: false, action: 'edit.duplicate' },
  { key: 'c', ctrlOrMeta: true, shift: false, action: 'edit.copy' },
  { key: 'v', ctrlOrMeta: true, shift: false, action: 'edit.paste' },
  { key: 'a', ctrlOrMeta: true, shift: false, action: 'edit.selectAll' },
  { key: '/', ctrlOrMeta: false, shift: true, alt: false, action: 'help.shortcuts' },
  { key: '?', ctrlOrMeta: false, shift: true, alt: false, action: 'help.shortcuts' },
  { key: 'F1', ctrlOrMeta: false, shift: false, alt: false, action: 'help.shortcuts' },
  { key: 'g', ctrlOrMeta: false, shift: true, alt: false, action: 'view.toggleGrid' },
  { key: 's', ctrlOrMeta: false, shift: true, alt: false, action: 'view.toggleSnap' },
  // Part-mode selection bar (mesh-mode frames). Alt+1/2/3 stay free for Mode switching.
  { key: '1', ctrlOrMeta: false, shift: false, alt: false, action: 'select.vertex' },
  { key: '2', ctrlOrMeta: false, shift: false, alt: false, action: 'select.edge' },
  { key: '3', ctrlOrMeta: false, shift: false, alt: false, action: 'select.face' },
  { key: 'Tab', ctrlOrMeta: false, shift: false, alt: false, action: 'select.toggleBody' },
  { key: 's', ctrlOrMeta: false, shift: false, alt: false, action: 'sketch.newOnFace' },
];

function matchesKey(binding: KeyBinding, sample: RawKeySample): boolean {
  if (binding.code !== undefined) {
    return sample.code === binding.code;
  }
  if (sample.code?.startsWith('Numpad')) {
    return false;
  }
  if (binding.key.length === 1) {
    return sample.key.toLowerCase() === binding.key.toLowerCase();
  }
  return sample.key === binding.key;
}

function matchesModifiers(binding: KeyBinding, sample: RawKeySample): boolean {
  const hasCtrlOrMeta = sample.modifiers.ctrl || sample.modifiers.meta;
  if (binding.ctrlOrMeta !== undefined && binding.ctrlOrMeta !== hasCtrlOrMeta) {
    return false;
  }
  if (binding.shift !== undefined && binding.shift !== sample.modifiers.shift) {
    return false;
  }
  if (binding.alt !== undefined && binding.alt !== sample.modifiers.alt) {
    return false;
  }
  return true;
}

/** Resolves a keyboard event into a semantic AppActionId or null if unbound/suppressed. */
export function resolveKeyAction(
  sample: RawKeySample,
  bindings: readonly KeyBinding[] = DEFAULT_KEYMAP,
): AppActionId | null {
  if (sample.isEditableTarget && sample.key !== 'Escape') {
    return null;
  }
  for (const binding of bindings) {
    if (matchesKey(binding, sample) && matchesModifiers(binding, sample)) {
      return binding.action;
    }
  }
  return null;
}
