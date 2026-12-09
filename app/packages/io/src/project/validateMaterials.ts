import { MATERIAL_PRESET_IDS } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const PRESET_SET: ReadonlySet<string> = new Set(MATERIAL_PRESET_IDS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates optional schema 9 `ProjectDocument.bodyStyles` entries before loading. */
export function validateMaterialsData(raw: unknown): void {
  if (raw === undefined) return;
  if (!isRecord(raw)) {
    throw new ImportSafetyError('corrupt', 'Invalid material styles map.');
  }
  for (const [bodyKey, entry] of Object.entries(raw)) {
    if (!bodyKey || !isRecord(entry)) {
      throw new ImportSafetyError('corrupt', 'Invalid material style entry.');
    }
    if (typeof entry.colorHex !== 'string' || !HEX_COLOR_RE.test(entry.colorHex)) {
      throw new ImportSafetyError('corrupt', `Invalid material color for "${bodyKey}".`);
    }
    if (
      entry.preset !== undefined &&
      (typeof entry.preset !== 'string' || !PRESET_SET.has(entry.preset))
    ) {
      throw new ImportSafetyError('corrupt', `Invalid material preset for "${bodyKey}".`);
    }
    if (
      typeof entry.roughness !== 'number' ||
      entry.roughness < 0 ||
      entry.roughness > 1 ||
      !Number.isFinite(entry.roughness)
    ) {
      throw new ImportSafetyError('corrupt', `Invalid material roughness for "${bodyKey}".`);
    }
    if (
      typeof entry.metalness !== 'number' ||
      entry.metalness < 0 ||
      entry.metalness > 1 ||
      !Number.isFinite(entry.metalness)
    ) {
      throw new ImportSafetyError('corrupt', `Invalid material metalness for "${bodyKey}".`);
    }
  }
}
