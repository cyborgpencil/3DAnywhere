import {
  MAX_BLUEPRINT_BOXES,
  MAX_BLUEPRINTS,
  type BlueprintBoxRect,
  type DocumentBlueprint,
  type DocumentBlueprintBox,
  type DocumentBlueprintView,
} from './blueprintTypes';
import type { ProjectDocument } from './types';
import type { Vec3 } from './types';

function isFiniteVec3(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

/** Throws when a blueprint box view is not a usable ortho orientation. */
export function assertValidBlueprintView(view: DocumentBlueprintView): void {
  if (!isFiniteVec3(view.dir) || !isFiniteVec3(view.up)) {
    throw new Error('Blueprint view has a non-finite direction.');
  }
  if (Math.hypot(view.dir.x, view.dir.y, view.dir.z) < 1e-6) {
    throw new Error('Blueprint view direction has zero length.');
  }
  if (!Number.isFinite(view.zoom) || view.zoom <= 0) {
    throw new Error('Blueprint view zoom must be a positive number.');
  }
}

/** Throws when a blueprint violates its limits (name length, box cap, view validity, duplicate ids). */
export function assertValidDocumentBlueprint(blueprint: DocumentBlueprint): void {
  if (blueprint.id.length === 0) throw new Error('Blueprint needs an id.');
  const name = blueprint.name.trim();
  if (name.length === 0 || name.length > 120) throw new Error('Blueprint has an invalid name.');
  if (blueprint.boxes.length > MAX_BLUEPRINT_BOXES) {
    throw new Error(`A blueprint shows at most ${String(MAX_BLUEPRINT_BOXES)} model boxes.`);
  }
  const seen = new Set<string>();
  for (const box of blueprint.boxes) {
    if (box.id.length === 0 || seen.has(box.id))
      throw new Error('Blueprint box ids must be unique.');
    seen.add(box.id);
    assertValidBlueprintView(box.view);
  }
}

/** Next free `Blueprint N` name for a project (smallest unused positive N). */
export function nextBlueprintName(doc: Pick<ProjectDocument, 'blueprints'>): string {
  const used = new Set((doc.blueprints ?? []).map((b) => b.name));
  for (let n = 1; n <= MAX_BLUEPRINTS + 1; n += 1) {
    const candidate = `Blueprint ${String(n)}`;
    if (!used.has(candidate)) return candidate;
  }
  return `Blueprint ${String(MAX_BLUEPRINTS + 2)}`;
}

/**
 * Auto-arrange (the only layout today): 1 box centered, 2 side by side, 3 as two on top and one
 * centered below. Rects are normalized (0..1) inside the white sheet.
 */
export function autoArrangeBlueprintBoxes(count: number): readonly BlueprintBoxRect[] {
  const n = Math.max(0, Math.min(MAX_BLUEPRINT_BOXES, Math.floor(count)));
  if (n === 0) return [];
  if (n === 1) return [{ x: 0.15, y: 0.1, w: 0.7, h: 0.8 }];
  if (n === 2) {
    return [
      { x: 0.03, y: 0.2, w: 0.465, h: 0.6 },
      { x: 0.505, y: 0.2, w: 0.465, h: 0.6 },
    ];
  }
  return [
    { x: 0.03, y: 0.03, w: 0.465, h: 0.455 },
    { x: 0.505, y: 0.03, w: 0.465, h: 0.455 },
    { x: 0.2675, y: 0.515, w: 0.465, h: 0.455 },
  ];
}

export type BlueprintModelPlacement =
  | { readonly kind: 'fill'; readonly boxId: string }
  | { readonly kind: 'new-box' }
  | { readonly kind: 'full' };

/**
 * Chooses where a long-pressed model goes: the selected box when it is empty, otherwise the first
 * empty box, otherwise a new box while fewer than the cap exist, otherwise `full`.
 */
export function chooseBlueprintModelPlacement(
  boxes: readonly DocumentBlueprintBox[],
  selectedBoxId: string | null,
): BlueprintModelPlacement {
  const selected = selectedBoxId ? boxes.find((b) => b.id === selectedBoxId) : undefined;
  if (selected && selected.modelRowId === null) return { kind: 'fill', boxId: selected.id };
  const empty = boxes.find((b) => b.modelRowId === null);
  if (empty) return { kind: 'fill', boxId: empty.id };
  if (boxes.length < MAX_BLUEPRINT_BOXES) return { kind: 'new-box' };
  return { kind: 'full' };
}
