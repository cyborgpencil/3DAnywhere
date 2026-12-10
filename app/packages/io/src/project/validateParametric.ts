import { PARAM_MAX_INSTANCES } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';

function fail(message: string): never {
  throw new ImportSafetyError('corrupt', message);
}

function assertRecord(v: unknown, label: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    fail(`Parametric object ${label} is malformed.`);
  }
  return v as Record<string, unknown>;
}

function assertShortString(v: unknown, label: string): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 200) {
    fail(`Parametric object ${label} must be a non-empty string.`);
  }
  return v;
}

function assertStringArray(v: unknown, label: string): void {
  if (!Array.isArray(v) || !v.every((item) => typeof item === 'string' && item.length > 0)) {
    fail(`Parametric object ${label} must be an array of IDs.`);
  }
}

function assertValuesRecord(v: unknown, label: string): void {
  const rec = assertRecord(v, label);
  for (const val of Object.values(rec)) {
    const ok =
      (typeof val === 'number' && Number.isFinite(val)) ||
      typeof val === 'string' ||
      typeof val === 'boolean';
    if (!ok) {
      fail(`Parametric object ${label} contains an invalid value.`);
    }
  }
}

/** Validates the optional `ProjectDocument.parametricObjects` array on load. */
export function validateParametricObjects(raw: unknown): void {
  if (raw === undefined) return;
  if (!Array.isArray(raw) || raw.length > PARAM_MAX_INSTANCES) {
    fail('Parametric objects list is malformed or exceeds cap.');
  }
  const seen = new Set<string>();
  raw.forEach((entry, index) => {
    const obj = assertRecord(entry, `#${String(index)}`);
    const id = assertShortString(obj.id, 'id');
    if (seen.has(id)) fail('Parametric object IDs must be unique.');
    seen.add(id);
    assertShortString(obj.definitionId, 'definitionId');
    assertShortString(obj.name, 'name');
    assertShortString(obj.componentId, 'componentId');
    assertValuesRecord(obj.values, 'values');
    assertStringArray(obj.ownedPlaneIds, 'ownedPlaneIds');
    assertStringArray(obj.ownedSketchIds, 'ownedSketchIds');
    assertStringArray(obj.ownedFeatureIds, 'ownedFeatureIds');
    if (typeof obj.updatedAt !== 'number' || !Number.isFinite(obj.updatedAt)) {
      fail('Parametric object updatedAt must be a finite timestamp.');
    }
  });
}
