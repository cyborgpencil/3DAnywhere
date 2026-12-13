import type { PatternDraft } from '../../../features/pattern/src/index';
import type { ModelSelectionRef } from '@3da/render';
import type { PatternSessionDeps } from './usePatternSession';
import { resolvePatternEdgePick, resolvePatternFacePick } from './patternSessionHelpers';

/** Applies a clicked 3D straight edge or planar face pick to the active PatternDraft. */
export function resolvePatternViewportPatch(
  deps: Pick<PatternSessionDeps, 'doc' | 'meshes' | 'rebuild' | 'showToast'>,
  current: PatternDraft,
  hit: ModelSelectionRef | null,
): Partial<PatternDraft> | null {
  const edgePicked = resolvePatternEdgePick(deps.doc, deps.meshes, hit);
  if (edgePicked.status === 'ok') {
    if (current.arrangement === 'circular') {
      return {
        circularAxisKind: 'point-normal',
        circularPointNormal: {
          originMm: { x: 0, y: 0, z: 0 },
          dir: edgePicked.dir,
          label: edgePicked.label,
        },
      };
    }
    if (current.arrangement === 'grid' && current.activeDirSlot === 2) {
      return { customDir2: { dir: edgePicked.dir, label: edgePicked.label }, flip2: false };
    }
    return { customDir: { dir: edgePicked.dir, label: edgePicked.label }, flip: false };
  }
  const facePicked = resolvePatternFacePick(
    deps.doc,
    deps.meshes,
    deps.rebuild.getLastResult()?.shapes ?? [],
    hit,
  );
  if (facePicked.status === 'ok') {
    if (current.arrangement === 'circular') {
      return {
        circularAxisKind: 'point-normal',
        circularPointNormal: {
          originMm: facePicked.originMm,
          dir: facePicked.normal,
          label: facePicked.label,
        },
      };
    }
    if (current.arrangement === 'grid') {
      return {
        customDir: { dir: facePicked.uDir, label: `${facePicked.label} (U)` },
        flip: false,
        customDir2: { dir: facePicked.vDir, label: `${facePicked.label} (V)` },
        flip2: false,
      };
    }
    return { customDir: { dir: facePicked.uDir, label: facePicked.label }, flip: false };
  }
  if (edgePicked.status === 'curved') {
    deps.showToast('Pick a straight edge or planar face for reference', 'warn');
  }
  return null;
}
