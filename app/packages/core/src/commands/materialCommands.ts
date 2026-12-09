import type { NodeId } from '../document/ids';
import type { BodyStyle } from '../document/types';
import { createCommand } from './createCommand';
import { castDraft } from './immer';
import type { Command } from './types';

/** Assigns a material style to one or more body keys as a single undoable step. */
export function assignBodyMaterialCommand(bodyIds: readonly NodeId[], style: BodyStyle): Command {
  const unique = [...new Set(bodyIds.filter((id) => id.length > 0))];
  return createCommand('materials.assign', 'Assign material', (draft) => {
    const map = (draft.bodyStyles ??= {});
    for (const id of unique) {
      map[id] = castDraft(style);
    }
  });
}

/** Clears per-body material overrides for one or more bodies as a single undoable step. */
export function clearBodyMaterialCommand(bodyIds: readonly NodeId[]): Command {
  const drop = new Set(bodyIds.filter((id) => id.length > 0));
  return createCommand('materials.clear', 'Clear material', (draft) => {
    if (!draft.bodyStyles) return;
    const kept = Object.fromEntries(
      Object.entries(draft.bodyStyles).filter(([id]) => !drop.has(id)),
    );
    if (Object.keys(kept).length === 0) {
      delete draft.bodyStyles;
    } else {
      draft.bodyStyles = kept;
    }
  });
}
