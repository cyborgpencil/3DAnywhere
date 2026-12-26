import {
  DEFAULT_BLUEPRINT_VIEW,
  MAX_BLUEPRINT_BOXES,
  MAX_BLUEPRINTS,
  type DocumentBlueprint,
  type DocumentBlueprintBox,
  type DocumentBlueprintView,
} from '../document/blueprintTypes';
import {
  assertValidBlueprintView,
  assertValidDocumentBlueprint,
} from '../document/blueprintValidation';
import { createCommand } from './createCommand';
import { castDraft } from './immer';
import type { Command } from './types';

/** Builds an empty model box with the default isometric view. */
export function createBlueprintBox(id: string): DocumentBlueprintBox {
  return { id, modelRowId: null, modelName: null, view: DEFAULT_BLUEPRINT_VIEW };
}

/** Adds a blueprint sheet in one undo step (`+` in the Blueprints rail). */
export function addBlueprintCommand(blueprint: DocumentBlueprint): Command {
  assertValidDocumentBlueprint(blueprint);
  return createCommand('blueprint.add', `New ${blueprint.name}`, (draft) => {
    const list = draft.blueprints ?? [];
    if (list.length >= MAX_BLUEPRINTS) {
      throw new Error(`A project keeps at most ${String(MAX_BLUEPRINTS)} blueprints.`);
    }
    draft.blueprints = [...list, castDraft(blueprint)];
  });
}

/** Deletes a blueprint sheet in one undo step. */
export function removeBlueprintCommand(blueprintId: string): Command {
  return createCommand('blueprint.remove', 'Delete blueprint', (draft) => {
    if (!draft.blueprints) return;
    draft.blueprints = draft.blueprints.filter((b) => b.id !== blueprintId);
  });
}

/** Renames a blueprint in one undo step. */
export function renameBlueprintCommand(blueprintId: string, name: string): Command {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 120) {
    throw new Error('Blueprint has an invalid name.');
  }
  return createCommand('blueprint.rename', `Rename blueprint "${trimmed}"`, (draft) => {
    const item = draft.blueprints?.find((b) => b.id === blueprintId);
    if (item) item.name = trimmed;
  });
}

/** Adds an empty model box (up to the cap) to a blueprint in one undo step. */
export function addBlueprintBoxCommand(blueprintId: string, box: DocumentBlueprintBox): Command {
  assertValidBlueprintView(box.view);
  return createCommand('blueprint.addBox', 'Add blueprint box', (draft) => {
    const item = draft.blueprints?.find((b) => b.id === blueprintId);
    if (!item) return;
    if (item.boxes.length >= MAX_BLUEPRINT_BOXES) {
      throw new Error(`A blueprint shows at most ${String(MAX_BLUEPRINT_BOXES)} model boxes.`);
    }
    item.boxes = [...item.boxes, castDraft(box)];
  });
}

/** Removes a model box from a blueprint in one undo step. */
export function removeBlueprintBoxCommand(blueprintId: string, boxId: string): Command {
  return createCommand('blueprint.removeBox', 'Remove blueprint box', (draft) => {
    const item = draft.blueprints?.find((b) => b.id === blueprintId);
    if (!item) return;
    item.boxes = item.boxes.filter((b) => b.id !== boxId);
  });
}

/** Places (or clears, with `null`) the model shown in a box in one undo step. */
export function setBlueprintBoxModelCommand(
  blueprintId: string,
  boxId: string,
  modelRowId: string | null,
  modelName: string | null,
): Command {
  return createCommand('blueprint.setBoxModel', 'Place model in blueprint box', (draft) => {
    const box = draft.blueprints
      ?.find((b) => b.id === blueprintId)
      ?.boxes.find((b) => b.id === boxId);
    if (!box) return;
    box.modelRowId = modelRowId;
    box.modelName = modelName;
  });
}

/**
 * Saves the independent 3D view of a box. Applied as a transient change (no undo entry) because
 * orbiting the ViewCube is camera work, not a document edit.
 */
export function setBlueprintBoxViewCommand(
  blueprintId: string,
  boxId: string,
  view: DocumentBlueprintView,
): Command {
  assertValidBlueprintView(view);
  return createCommand('blueprint.setBoxView', 'Set blueprint box view', (draft) => {
    const box = draft.blueprints
      ?.find((b) => b.id === blueprintId)
      ?.boxes.find((b) => b.id === boxId);
    if (!box) return;
    box.view = castDraft(view);
  });
}
