import { useRef, type ReactElement } from 'react';
import type { AppActionId } from '@3da/core';
import { DEFAULT_KEYMAP, type KeyBinding } from '@3da/input';
import { useDialogAutoFocus } from './dialogHooks';
import './popups.css';

const ACTION_LABELS: Partial<Record<AppActionId, string>> = {
  'tool.leave': 'Cancel / close',
  'session.apply': 'Apply',
  'edit.undo': 'Undo',
  'edit.redo': 'Redo',
  'edit.delete': 'Delete',
  'edit.duplicate': 'Duplicate',
  'edit.copy': 'Copy',
  'edit.paste': 'Paste',
  'edit.selectAll': 'Select all',
  'tool.line': 'Line',
  'tool.rect': 'Rectangle',
  'tool.circle': 'Circle',
  'tool.arc': 'Arc',
  'tool.node': 'Node',
  'tool.spline': 'Spline',
  'tool.trim': 'Trim',
  'tool.dimension': 'Dimension',
  'tool.extrude': 'Extrude',
  'tool.boolean': 'Boolean (Part mode)',
  'tool.split': 'Split body',
  'tool.hole': 'Hole',
  'tool.bridge': 'Bridge',
  'tool.fillet': 'Fillet',
  'tool.chamfer': 'Chamfer',
  'tool.move': 'Move',
  'tool.project': 'Project (Sketch mode)',
  'sketch.newOnFace': 'Spline (Sketch) / New sketch on face (Part)',
  'tool.construct': 'Construct',
  'tool.measure': 'Measure',
  'command.search': 'Command search',
  'project.export': 'Export .3da',
  'view.toggleProjection': 'Ortho / Persp',
  'view.front': 'Front view',
  'view.back': 'Back view',
  'view.right': 'Right view',
  'view.left': 'Left view',
  'view.top': 'Top view',
  'view.bottom': 'Bottom view',
  'view.zoomIn': 'Zoom in',
  'view.zoomOut': 'Zoom out',
  'view.fitAll': 'Fit all',
  'view.toggleGrid': 'Toggle grid',
  'view.toggleSnap': 'Toggle snap',
  'help.shortcuts': 'Shortcut help',
  'select.vertex': 'Select vertices (Part)',
  'select.edge': 'Select edges (Part)',
  'select.face': 'Select faces (Part)',
  'select.toggleBody': 'Body / last select mode (Part)',
};

function formatKeyLabel(binding: KeyBinding): string {
  if (binding.code?.startsWith('Numpad')) {
    return `Num ${binding.code.slice('Numpad'.length)}`;
  }
  return binding.key.length === 1 ? binding.key.toUpperCase() : binding.key;
}

function formatKey(binding: KeyBinding): string {
  const parts: string[] = [];
  if (binding.ctrlOrMeta) parts.push('Ctrl');
  if (binding.shift) parts.push('Shift');
  if (binding.alt) parts.push('Alt');
  parts.push(formatKeyLabel(binding));
  return parts.join('+');
}

function shortcutRows(): { action: AppActionId; label: string; keys: string }[] {
  const grouped = new Map<AppActionId, string[]>();
  for (const binding of DEFAULT_KEYMAP) {
    const keys = grouped.get(binding.action) ?? [];
    const label = formatKey(binding);
    if (!keys.includes(label)) keys.push(label);
    grouped.set(binding.action, keys);
  }
  const rows: { action: AppActionId; label: string; keys: string }[] = [];
  for (const [action, keys] of grouped) {
    const label = ACTION_LABELS[action];
    if (!label) continue;
    rows.push({ action, label, keys: keys.join(' / ') });
  }
  return rows;
}

/** Overlay of every bound shortcut. Opens from ? or F1; Escape closes it. */
export function ShortcutHelp(props: { readonly onClose: () => void }): ReactElement {
  const ref = useRef<HTMLElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className="shortcut-help"
      role="dialog"
      aria-label="Keyboard shortcuts"
      data-testid="shortcut-help"
    >
      <header className="shortcut-help__title">Keyboard shortcuts</header>
      <p className="shortcut-help__note">? or F1 opens · Esc closes</p>
      <p className="shortcut-help__note" data-testid="shortcut-help-outliner-a11y">
        Outliner keyboard path: Arrow keys, Home/End, F2 rename, Delete — full keyboard access to
        bodies, sketches, and features.
      </p>
      <ul className="shortcut-help__list">
        {shortcutRows().map((row) => (
          <li key={row.action}>
            <span>{row.label}</span>
            <kbd>{row.keys}</kbd>
          </li>
        ))}
      </ul>
    </section>
  );
}
