import { ImportSafetyError } from '../safety/caps';

const MAX_BLUEPRINTS = 50;
const MAX_BOXES = 3;

function fail(message: string): never {
  throw new ImportSafetyError('corrupt', message);
}

function assertRecord(v: unknown, label: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    fail(`Blueprint ${label} is malformed.`);
  return v as Record<string, unknown>;
}

function assertText(v: unknown, label: string, max: number): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > max) {
    fail(`Blueprint ${label} must be a non-empty string.`);
  }
  return v;
}

function assertVec3(v: unknown, label: string): void {
  const r = assertRecord(v, label);
  for (const k of ['x', 'y', 'z']) {
    if (typeof r[k] !== 'number' || !Number.isFinite(r[k]))
      fail(`Blueprint ${label} is not finite.`);
  }
}

/** Validates the optional `ProjectDocument.blueprints` array on load. */
export function validateBlueprints(raw: unknown): void {
  if (raw === undefined) return;
  if (!Array.isArray(raw) || raw.length > MAX_BLUEPRINTS) {
    fail('Blueprints list is malformed or exceeds cap.');
  }
  const seen = new Set<string>();
  raw.forEach((entry, index) => {
    const bp = assertRecord(entry, `#${String(index)}`);
    const id = assertText(bp.id, 'id', 200);
    if (seen.has(id)) fail('Blueprint IDs must be unique.');
    seen.add(id);
    assertText(bp.name, 'name', 120);
    if (!Array.isArray(bp.boxes) || bp.boxes.length > MAX_BOXES) {
      fail('Blueprint boxes are malformed or exceed the 3-box cap.');
    }
    const boxIds = new Set<string>();
    bp.boxes.forEach((boxRaw: unknown) => {
      const box = assertRecord(boxRaw, 'box');
      const boxId = assertText(box.id, 'box id', 200);
      if (boxIds.has(boxId)) fail('Blueprint box IDs must be unique.');
      boxIds.add(boxId);
      if (box.modelRowId !== null && typeof box.modelRowId !== 'string') {
        fail('Blueprint box model is malformed.');
      }
      if (box.modelName !== null && typeof box.modelName !== 'string') {
        fail('Blueprint box model name is malformed.');
      }
      const view = assertRecord(box.view, 'box view');
      assertVec3(view.dir, 'box view direction');
      assertVec3(view.up, 'box view up');
      if (typeof view.zoom !== 'number' || !Number.isFinite(view.zoom) || view.zoom <= 0) {
        fail('Blueprint box zoom must be positive.');
      }
    });
  });
}
