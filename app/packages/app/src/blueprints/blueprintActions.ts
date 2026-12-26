import {
  MAX_BLUEPRINT_BOXES,
  MAX_BLUEPRINTS,
  addBlueprintBoxCommand,
  addBlueprintCommand,
  chooseBlueprintModelPlacement,
  createBlueprintBox,
  nextBlueprintName,
  removeBlueprintBoxCommand,
  setBlueprintBoxModelCommand,
  type Command,
  type DocumentBlueprint,
  type ProjectDocument,
} from '@3da/core';
import type { AppRuntime } from '../runtime';
import { findActiveBlueprint, type BlueprintCameraBinding } from './blueprintCameraBinding';
import { getBlueprintUiState, patchBlueprintUi, pruneBlueprintLiveViews } from './blueprintUiState';

export type BlueprintActionDeps = {
  readonly runtime: AppRuntime;
  readonly getDoc: () => ProjectDocument;
  readonly camera: BlueprintCameraBinding;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

export type BlueprintActions = {
  readonly newBlueprint: () => void;
  readonly addBox: () => void;
  readonly addModel: (rowId: string, name: string) => boolean;
  readonly removeBox: (boxId: string) => void;
  readonly selectBox: (boxId: string | null) => void;
  readonly selectBlueprint: (blueprintId: string) => void;
};

const CAP_MESSAGE = `A blueprint shows ${String(MAX_BLUEPRINT_BOXES)} models at most`;

function activeOrNewBlueprint(deps: BlueprintActionDeps): {
  readonly blueprint: DocumentBlueprint;
  readonly create: Command | null;
} {
  const doc = deps.getDoc();
  const active = findActiveBlueprint(doc, getBlueprintUiState().activeBlueprintId);
  if (active) return { blueprint: active, create: null };
  const blueprint: DocumentBlueprint = {
    id: deps.runtime.nextId(),
    name: nextBlueprintName(doc),
    boxes: [],
  };
  return { blueprint, create: addBlueprintCommand(blueprint) };
}

function placeBlueprintEntry(
  deps: BlueprintActionDeps,
  selectBox: (boxId: string | null) => void,
  rowId: string | null,
  name: string | null,
): boolean {
  const { blueprint, create } = activeOrNewBlueprint(deps);
  const placement =
    rowId === null
      ? blueprint.boxes.length < MAX_BLUEPRINT_BOXES
        ? ({ kind: 'new-box' } as const)
        : ({ kind: 'full' } as const)
      : chooseBlueprintModelPlacement(blueprint.boxes, getBlueprintUiState().selectedBoxId);
  if (placement.kind === 'full') {
    patchBlueprintUi({ capNotice: true });
    deps.showToast(CAP_MESSAGE, 'warn');
    return false;
  }
  const cmds: Command[] = create ? [create] : [];
  const boxId = placement.kind === 'fill' ? placement.boxId : deps.runtime.nextId();
  if (placement.kind !== 'fill') {
    cmds.push(addBlueprintBoxCommand(blueprint.id, createBlueprintBox(boxId)));
  }
  if (rowId !== null) cmds.push(setBlueprintBoxModelCommand(blueprint.id, boxId, rowId, name));
  deps.camera.flush();
  deps.runtime.store.dispatchBatch(
    rowId === null ? 'Add blueprint box' : 'Add model to blueprint',
    cmds,
  );
  patchBlueprintUi({ activeBlueprintId: blueprint.id });
  selectBox(boxId);
  return true;
}

/** Creates the Blueprints rail/Outliner actions bound to one runtime. */
export function createBlueprintActions(deps: BlueprintActionDeps): BlueprintActions {
  const { runtime, getDoc, camera, showToast } = deps;

  const selectBox = (boxId: string | null): void => {
    camera.flush();
    patchBlueprintUi({ selectedBoxId: boxId, capNotice: false });
    if (boxId !== null && getBlueprintUiState().open) camera.bind(boxId);
  };

  const newBlueprint = (): void => {
    const doc = getDoc();
    if ((doc.blueprints?.length ?? 0) >= MAX_BLUEPRINTS) {
      showToast(`A project keeps ${String(MAX_BLUEPRINTS)} blueprints at most`, 'warn');
      return;
    }
    const blueprint: DocumentBlueprint = {
      id: runtime.nextId(),
      name: nextBlueprintName(doc),
      boxes: [],
    };
    camera.flush();
    runtime.store.dispatch(addBlueprintCommand(blueprint));
    patchBlueprintUi({ activeBlueprintId: blueprint.id, selectedBoxId: null, capNotice: false });
  };

  return {
    newBlueprint,
    addBox: () => {
      placeBlueprintEntry(deps, selectBox, null, null);
    },
    addModel: (rowId, name) => placeBlueprintEntry(deps, selectBox, rowId, name),
    removeBox: (boxId) => {
      const bp = findActiveBlueprint(getDoc(), getBlueprintUiState().activeBlueprintId);
      if (!bp) return;
      camera.flush();
      runtime.store.dispatch(removeBlueprintBoxCommand(bp.id, boxId));
      const remaining = getDoc().blueprints?.find((b) => b.id === bp.id)?.boxes ?? [];
      pruneBlueprintLiveViews(new Set(remaining.map((b) => b.id)));
      if (getBlueprintUiState().selectedBoxId === boxId) selectBox(remaining[0]?.id ?? null);
      patchBlueprintUi({ capNotice: false });
    },
    selectBox,
    selectBlueprint: (blueprintId) => {
      camera.flush();
      const bp = getDoc().blueprints?.find((b) => b.id === blueprintId);
      if (!bp) return;
      patchBlueprintUi({ activeBlueprintId: blueprintId, capNotice: false });
      selectBox(bp.boxes[0]?.id ?? null);
    },
  };
}
