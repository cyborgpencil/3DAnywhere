import type { NodeId, SketchNode } from '@3da/core';
import { buildProfileRegions, detectSketchProfiles, type ProfileRegion } from '@3da/sketch';

export type SvgExtrudeRegionSummary = {
  readonly regionIds: readonly NodeId[];
  readonly regionCount: number;
  readonly holeCount: number;
  readonly openPathCount: number;
  readonly openLineCount: number;
  readonly leftOutItems: string;
  readonly leftOutLine: string;
};

function countNoun(count: number, singular: string, plural: string): string {
  return `${String(count)} ${count === 1 ? singular : plural}`;
}

/** Formats left-out open paths and standalone open lines into a dot-separated summary. */
export function formatLeftOutItems(openPathCount: number, openLineCount: number): string {
  const parts: string[] = [];
  if (openPathCount > 0) parts.push(countNoun(openPathCount, 'open path', 'open paths'));
  if (openLineCount > 0) parts.push(countNoun(openLineCount, 'open line', 'open lines'));
  return parts.join(' · ');
}

/** Formats the full 'Left out: ...' line, or empty string when nothing is left out. */
export function formatLeftOutLine(openPathCount: number, openLineCount: number): string {
  const items = formatLeftOutItems(openPathCount, openLineCount);
  return items === '' ? '' : `Left out: ${items}`;
}

/** Summarizes closed regions (with nested holes) and left-out open paths/lines in a sketch. */
export function summarizeSketchRegions(sketch: SketchNode): SvgExtrudeRegionSummary {
  const analysis = detectSketchProfiles(sketch);
  const regions = buildProfileRegions(analysis.profiles);
  const regionIds = regions.map((region) => region.outer.id);
  const holeCount = regions.reduce((sum, region) => sum + region.holes.length, 0);
  let openPathCount = 0;
  let openLineCount = 0;
  for (const path of analysis.openPaths) {
    if (path.kind === 'line-chain' && path.entityIds.length === 1) {
      openLineCount += 1;
    } else {
      openPathCount += 1;
    }
  }
  const leftOutItems = formatLeftOutItems(openPathCount, openLineCount);
  const leftOutLine = leftOutItems === '' ? '' : `Left out: ${leftOutItems}`;
  return {
    regionIds,
    regionCount: regions.length,
    holeCount,
    openPathCount,
    openLineCount,
    leftOutItems,
    leftOutLine,
  };
}

/** Formats the Extrude header subtitle when opened from an SVG import report. */
export function formatSvgExtrudeSubtitle(
  sketchName: string,
  regionCount: number,
  holeCount: number,
  fileName: string,
): string {
  const rLabel = countNoun(regionCount, 'region', 'regions');
  const hLabel = countNoun(holeCount, 'hole', 'holes');
  return `${sketchName} · ${rLabel} (${hLabel}) · from ${fileName}`;
}

/** Counts picked regions and their nested holes (or all regions when `pickedIds` is undefined). */
export function countPickedRegionsAndHoles(
  regions: readonly ProfileRegion[],
  pickedIds: readonly NodeId[] | undefined,
): { readonly regionCount: number; readonly holeCount: number } {
  if (pickedIds === undefined) {
    return {
      regionCount: regions.length,
      holeCount: regions.reduce((sum, region) => sum + region.holes.length, 0),
    };
  }
  const pickedSet = new Set(pickedIds);
  let regionCount = 0;
  let holeCount = 0;
  for (const region of regions) {
    if (!pickedSet.has(region.outer.id)) continue;
    regionCount += 1;
    holeCount += region.holes.length;
  }
  return { regionCount, holeCount };
}

/** Toggles `regionId` inside `current` and preserves the deterministic order of `orderedAllIds`. */
export function toggleRegionId(
  current: readonly NodeId[],
  regionId: NodeId,
  orderedAllIds: readonly NodeId[],
): readonly NodeId[] {
  const next = new Set(current);
  if (next.has(regionId)) next.delete(regionId);
  else next.add(regionId);
  return orderedAllIds.filter((id) => next.has(id));
}
