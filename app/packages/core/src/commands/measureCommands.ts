import type { DocumentMeasureSet, DocumentParameter } from '../document/measureTypes';
import {
  assertValidDocumentMeasureSet,
  assertValidDocumentParameter,
} from '../document/measureValidation';
import { createCommand } from './createCommand';
import { castDraft } from './immer';
import type { Command } from './types';

/** Normalizes a free-text label into a valid CAD parameter identifier (e.g. `bracket_width`). */
export function normalizeParameterName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (cleaned.length === 0) return 'param';
  const withPrefix = /^[a-z_]/.test(cleaned) ? cleaned : `p_${cleaned}`;
  return withPrefix.slice(0, 48);
}

/** Creates or updates a named project parameter (`valueMm`) in one undo step. */
export function setProjectParameterCommand(name: string, valueMm: number): Command {
  const normalized = normalizeParameterName(name);
  const nextParam: DocumentParameter = { name: normalized, valueMm };
  assertValidDocumentParameter(nextParam);
  return createCommand('measure.setParameter', `Set parameter ${normalized}`, (draft) => {
    const list = draft.parameters ?? [];
    const idx = list.findIndex((p) => p.name === normalized);
    if (idx >= 0) {
      list[idx] = castDraft(nextParam);
      draft.parameters = list;
    } else {
      draft.parameters = [...list, castDraft(nextParam)];
    }
  });
}

/** Removes a named project parameter by name in one undo step. */
export function removeProjectParameterCommand(name: string): Command {
  return createCommand('measure.removeParameter', `Remove parameter ${name}`, (draft) => {
    if (!draft.parameters) return;
    draft.parameters = draft.parameters.filter((p) => p.name !== name);
  });
}

/** Saves or updates a Measure Mode measurement set on the project document in one undo step. */
export function upsertMeasureSetCommand(set: DocumentMeasureSet): Command {
  assertValidDocumentMeasureSet(set);
  return createCommand('measure.upsertSet', `Save measurement set "${set.name}"`, (draft) => {
    const list = draft.measureSets ?? [];
    const idx = list.findIndex((item) => item.id === set.id);
    if (idx >= 0) {
      list[idx] = castDraft(set);
      draft.measureSets = list;
    } else {
      draft.measureSets = [...list, castDraft(set)];
    }
  });
}

/** Renames a saved measurement set in one undo step. */
export function renameMeasureSetCommand(id: string, name: string): Command {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 120) {
    throw new Error('Measurement set has an invalid name.');
  }
  return createCommand('measure.renameSet', `Rename measurement set "${trimmed}"`, (draft) => {
    const item = draft.measureSets?.find((s) => s.id === id);
    if (!item) return;
    item.name = trimmed;
  });
}

/** Deletes a saved measurement set in one undo step. */
export function removeMeasureSetCommand(id: string): Command {
  return createCommand('measure.removeSet', 'Delete measurement set', (draft) => {
    if (!draft.measureSets) return;
    draft.measureSets = draft.measureSets.filter((s) => s.id !== id);
  });
}
