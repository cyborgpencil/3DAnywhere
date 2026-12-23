import {
  isFeatureEnabled,
  toModeOption,
  type ModeCommandContribution,
  type ModeId,
  type ModeManifest,
  type ModeModule,
  type ModeOptionDescriptor,
} from '@3da/core';
import type { KeyBinding } from '@3da/input';
import { CAM_MODE_MANIFEST, loadCamModeModule } from './camMode';
import { DRAW_MODE_MANIFEST, loadDrawModeModule } from './drawMode';
import { ELECTRONICS_MODE_MANIFEST, loadElectronicsModeModule } from './electronicsMode';
import { MATERIALS_MODE_MANIFEST, loadMaterialsModeModule } from './materialsMode';
import { MEASURE_MODE_MANIFEST, loadMeasureModeModule } from './measureMode';
import { MESH_MODE_MANIFEST, loadMeshModeModule } from './meshMode';
import { MOTION_MODE_MANIFEST, loadMotionModeModule } from './motionMode';
import { PART_MODE_MANIFEST, loadPartModeModule } from './partMode';
import { RENDER_MODE_MANIFEST, loadRenderModeModule } from './renderMode';
import { SCAN_MODE_MANIFEST, loadScanModeModule } from './scanMode';
import { SKETCH_MODE_MANIFEST, loadSketchModeModule } from './sketchMode';
import { SVG_MODE_MANIFEST, loadSvgModeModule } from './svgMode';

export type RegisteredModeEntry = {
  readonly manifest: ModeManifest;
  readonly loadModule: () => Promise<ModeModule>;
};

/**
 * Single registry of top-level app modes (Chunk 0 shared mode framework).
 * Each future mode adds its folder/manifest + one entry here.
 */
export const MODE_REGISTRY: readonly RegisteredModeEntry[] = [
  { manifest: DRAW_MODE_MANIFEST, loadModule: loadDrawModeModule },
  { manifest: SKETCH_MODE_MANIFEST, loadModule: loadSketchModeModule },
  { manifest: PART_MODE_MANIFEST, loadModule: loadPartModeModule },
  { manifest: MATERIALS_MODE_MANIFEST, loadModule: loadMaterialsModeModule },
  { manifest: MESH_MODE_MANIFEST, loadModule: loadMeshModeModule },
  { manifest: SVG_MODE_MANIFEST, loadModule: loadSvgModeModule },
  { manifest: SCAN_MODE_MANIFEST, loadModule: loadScanModeModule },
  { manifest: CAM_MODE_MANIFEST, loadModule: loadCamModeModule },
  { manifest: MOTION_MODE_MANIFEST, loadModule: loadMotionModeModule },
  { manifest: MEASURE_MODE_MANIFEST, loadModule: loadMeasureModeModule },
  { manifest: RENDER_MODE_MANIFEST, loadModule: loadRenderModeModule },
  { manifest: ELECTRONICS_MODE_MANIFEST, loadModule: loadElectronicsModeModule },
];

const moduleCache = new Map<ModeId, Promise<ModeModule>>();

function isManifestEnabledNow(manifest: ModeManifest, usingDefaultRegistry: boolean): boolean {
  if (manifest.id === 'measure') return isFeatureEnabled('measureMode');
  if (manifest.id === 'render') return isFeatureEnabled('renderMode');
  if (manifest.id === 'electronics') return isFeatureEnabled('electronicsMode');
  if (!usingDefaultRegistry) return manifest.enabled;
  if (isFeatureEnabled('drawMode')) {
    if (manifest.id === 'draw') return true;
    if (manifest.id === 'sketch' || manifest.id === 'svg') return false;
    return manifest.enabled;
  }
  if (manifest.id === 'draw') return false;
  return manifest.enabled;
}

/** Returns all enabled manifests sorted by registry order. */
export function enabledModeManifests(
  registry: readonly RegisteredModeEntry[] = MODE_REGISTRY,
): readonly ModeManifest[] {
  const usingDefault = registry === MODE_REGISTRY;
  return registry
    .map((entry) => entry.manifest)
    .filter((manifest) => isManifestEnabledNow(manifest, usingDefault))
    .sort((a, b) => a.order - b.order);
}

/** Returns dropdown descriptors for enabled modes only (zero "Coming soon" entries live). */
export function enabledModeOptions(
  registry: readonly RegisteredModeEntry[] = MODE_REGISTRY,
): readonly ModeOptionDescriptor[] {
  return enabledModeManifests(registry).map(toModeOption);
}

/** Finds a registered manifest by `ModeId`. */
export function getModeManifest(
  id: ModeId,
  registry: readonly RegisteredModeEntry[] = MODE_REGISTRY,
): ModeManifest | undefined {
  return registry.find((entry) => entry.manifest.id === id)?.manifest;
}

/** Lazily loads and caches a registered enabled mode's runtime module. */
export async function loadModeModule(
  id: ModeId,
  registry: readonly RegisteredModeEntry[] = MODE_REGISTRY,
  cache: Map<ModeId, Promise<ModeModule>> = moduleCache,
): Promise<ModeModule | null> {
  const usingDefault = registry === MODE_REGISTRY;
  const entry = registry.find(
    (item) => item.manifest.id === id && isManifestEnabledNow(item.manifest, usingDefault),
  );
  if (!entry) return null;
  const cached = cache.get(id);
  if (cached) return cached;
  const pending = entry.loadModule();
  cache.set(id, pending);
  return pending;
}

/** Collects command catalog contributions from enabled modes (optionally filtered by mode id). */
export function collectModeCommands(
  registry: readonly RegisteredModeEntry[] = MODE_REGISTRY,
  modeIds?: readonly ModeId[],
): readonly ModeCommandContribution[] {
  const allow = modeIds ? new Set<ModeId>(modeIds) : null;
  const out: ModeCommandContribution[] = [];
  const seen = new Set<string>();
  for (const manifest of enabledModeManifests(registry)) {
    if (allow && !allow.has(manifest.id)) continue;
    for (const cmd of manifest.commands) {
      if (seen.has(cmd.id)) continue;
      seen.add(cmd.id);
      out.push(cmd);
    }
  }
  return out;
}

/** Collects deduplicated keyboard bindings contributed by enabled modes. */
export function collectModeKeyBindings(
  registry: readonly RegisteredModeEntry[] = MODE_REGISTRY,
): readonly KeyBinding[] {
  const out: KeyBinding[] = [];
  for (const manifest of enabledModeManifests(registry)) {
    for (const b of manifest.keys) {
      const exists = out.some(
        (item) =>
          item.key === b.key &&
          item.ctrlOrMeta === b.ctrlOrMeta &&
          item.shift === b.shift &&
          item.alt === b.alt &&
          item.action === b.action,
      );
      if (!exists) {
        out.push({
          key: b.key,
          ctrlOrMeta: b.ctrlOrMeta,
          shift: b.shift,
          alt: b.alt,
          action: b.action,
        });
      }
    }
  }
  return out;
}
