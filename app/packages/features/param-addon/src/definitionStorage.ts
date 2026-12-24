import type { ParametricObjectDefinition } from '@3da/core';

const STORAGE_KEY = '3da.paramAddon.definitions.v1';
const MAX_CUSTOM_DEFS = 50;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Loads user-saved custom parametric definitions from `localStorage`. */
export function loadSavedDefinitions(): readonly ParametricObjectDefinition[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => validateDefinitionCandidate(entry))
      .filter((d): d is ParametricObjectDefinition => d !== null);
  } catch {
    return [];
  }
}

function writeSavedDefinitions(list: readonly ParametricObjectDefinition[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_CUSTOM_DEFS)));
  } catch {
    // Ignore storage quota errors in restricted environments.
  }
}

/** Saves or updates a custom parametric object definition locally. */
export function saveCustomDefinition(
  definition: ParametricObjectDefinition,
): readonly ParametricObjectDefinition[] {
  const existing = loadSavedDefinitions().filter((d) => d.id !== definition.id);
  const saved: ParametricObjectDefinition = { ...definition, builtin: false };
  const next = [saved, ...existing].slice(0, MAX_CUSTOM_DEFS);
  writeSavedDefinitions(next);
  return next;
}

/** Deletes a saved custom definition by id. */
export function deleteCustomDefinition(id: string): readonly ParametricObjectDefinition[] {
  const next = loadSavedDefinitions().filter((d) => d.id !== id);
  writeSavedDefinitions(next);
  return next;
}

/** Serializes a definition to formatted portable JSON. */
export function exportDefinitionJson(definition: ParametricObjectDefinition): string {
  return `${JSON.stringify({ ...definition, builtin: false }, null, 2)}\n`;
}

const VALID_GENERATORS = new Set<string>([
  'case-with-inserts',
  'organizer-bin',
  'rugged-box',
  'bolt',
  'l-bracket',
  'hose-connector',
  'vevor-hose-adapter-6in',
  'tophat-bracket',
  'clamp',
  'track-slide',
  'clip',
  'parametric-enclosure',
  'declarative',
]);

function validateDefinitionCandidate(raw: unknown): ParametricObjectDefinition | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  if (!Array.isArray(raw.fields) || raw.fields.length === 0) return null;
  const gen = raw.generator;
  if (typeof gen !== 'string' || !VALID_GENERATORS.has(gen)) {
    return null;
  }
  const generator = gen as ParametricObjectDefinition['generator'];
  if (generator === 'declarative' && (!Array.isArray(raw.ops) || raw.ops.length === 0)) return null;
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    category:
      typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : 'Custom',
    description:
      typeof raw.description === 'string' ? raw.description : 'Custom parametric template.',
    ...(typeof raw.bodyCountEstimate === 'number'
      ? { bodyCountEstimate: raw.bodyCountEstimate }
      : {}),
    builtin: false,
    generator,
    fields: raw.fields as ParametricObjectDefinition['fields'],
    ...(Array.isArray(raw.presets)
      ? { presets: raw.presets as ParametricObjectDefinition['presets'] }
      : {}),
    ...(Array.isArray(raw.ops) ? { ops: raw.ops as ParametricObjectDefinition['ops'] } : {}),
  };
}

/** Parses and validates an imported JSON parametric definition string. */
export function parseDefinitionJson(jsonText: string): ParametricObjectDefinition {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON in parametric definition.');
  }
  const def = validateDefinitionCandidate(parsed);
  if (!def) {
    throw new Error('Definition must include id, name, generator, and fields.');
  }
  return def;
}
