import {
  EndType,
  FillRule,
  JoinType,
  areaD,
  inflatePathsD,
  trimCollinearD,
  unionD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import {
  CARVERA_AIR_WORK_AREA_MM,
  CNC_DEPTH_WARNING_SLACK_MM,
  getSketchLayers,
  reconcileCncSettings,
  resolveCncLayerTool,
  type CamTool,
  type CncExportSettings,
  type CncLayerOperation,
  type CncToolId,
  type CncToolSpec,
  type MachineExportSettings,
  type NodeId,
  type SketchLayer,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import {
  buildProfileRegions,
  detectOpenChainPaths,
  detectSketchProfiles,
  type ClosedProfile,
} from '@3da/sketch';
import { cleanClipperLoop, CLIPPER_PRECISION_DIGITS } from './clipperHelpers';
import {
  CNC_FLATTEN_TOLERANCE_MM,
  buildCncTabs,
  collectLayerOpenPaths,
  computeSketchStockBounds,
  loopNestingDepths,
  orientLoop,
  resolveProfileLayer,
} from './cncGeometry';
import { flattenProfileRingMm } from './hatchMath';
import type {
  CncPlan,
  CncStockBounds,
  CncTabSpan,
  CncToolGroup,
  CncToolpathOperation,
} from './types';

const CNC_MITER_LIMIT = 2;
const CNC_MAX_POCKET_RINGS = 500;
const CNC_CLOSED_MIN_VERTS = 3;

function toPathD(ring: readonly Vec2Mm[]): PathD {
  return ring.map((pt) => ({ x: pt.x, y: pt.y }));
}

function inflateSingleLoop(
  loop: readonly Vec2Mm[],
  deltaMm: number,
): readonly (readonly Vec2Mm[])[] {
  if (Math.abs(deltaMm) <= 1e-6) return [loop];
  const ccw = orientLoop(loop, true);
  const raw = inflatePathsD(
    [toPathD(ccw)],
    deltaMm,
    JoinType.Round,
    EndType.Polygon,
    CNC_MITER_LIMIT,
    CLIPPER_PRECISION_DIGITS,
    CNC_FLATTEN_TOLERANCE_MM,
  );
  const out: (readonly Vec2Mm[])[] = [];
  for (const item of raw) {
    const cleaned = cleanClipperLoop(trimCollinearD(item, CLIPPER_PRECISION_DIGITS, false));
    if (cleaned.length >= CNC_CLOSED_MIN_VERTS) out.push(cleaned);
  }
  return out;
}

function effectiveOffsetDiaMm(tool: CncToolSpec): number {
  if (tool.kind === 'v-bit' || tool.kind === 'vbit' || tool.kind === 'engrave') {
    return Math.max(0, tool.tipDiameterMm ?? 0);
  }
  return Math.max(0, tool.diameterMm);
}

function planProfileLayer(
  sketch: SketchNode,
  layer: SketchLayer,
  layerProfiles: readonly ClosedProfile[],
  opSetting: CncLayerOperation,
  tool: CncToolSpec,
  cnc: CncExportSettings,
): { readonly ops: CncToolpathOperation[]; readonly droppedCount: number } {
  const mode = opSetting.operation as 'profile-outside' | 'profile-inside';
  const radiusMm = effectiveOffsetDiaMm(tool) * 0.5;
  const depths = loopNestingDepths(layerProfiles);
  const ops: CncToolpathOperation[] = [];
  let droppedCount = 0;

  layerProfiles.forEach((profile, idx) => {
    const ring = cleanClipperLoop(
      toPathD(flattenProfileRingMm(sketch, profile, CNC_FLATTEN_TOLERANCE_MM)),
    );
    if (ring.length < CNC_CLOSED_MIN_VERTS) return;
    const depth = depths[idx] ?? 0;
    const isHole = depth % 2 === 1;
    const isOutward = (mode === 'profile-outside') !== isHole;
    const offsetLoops = inflateSingleLoop(ring, isOutward ? radiusMm : -radiusMm);
    if (offsetLoops.length === 0) {
      droppedCount += 1;
      return;
    }
    const wantCcw = isOutward ? cnc.climb : !cnc.climb;
    offsetLoops.forEach((rawLoop, subIdx) => {
      const oriented = orientLoop(rawLoop, wantCcw);
      const addTabs = cnc.tabsEnabled && mode === 'profile-outside' && !isHole;
      const tabs = addTabs
        ? buildCncTabs(oriented, cnc.tabCount, cnc.tabWidthMm, effectiveOffsetDiaMm(tool))
        : [];
      ops.push({
        id: `${layer.id}-${profile.id}-${String(subIdx)}`,
        layerId: layer.id,
        layerName: layer.name,
        operation: mode,
        toolId: opSetting.tool,
        depthMm: opSetting.depthMm,
        closed: true,
        isHole,
        nestingDepth: depth,
        rings: [oriented],
        tabs,
      });
    });
  });

  return { ops, droppedCount };
}

function regionToNormalizedPathsD(
  sketch: SketchNode,
  outer: ClosedProfile,
  holes: readonly ClosedProfile[],
): PathsD {
  const raw: PathsD = [];
  const outerPts = cleanClipperLoop(
    toPathD(flattenProfileRingMm(sketch, outer, CNC_FLATTEN_TOLERANCE_MM)),
  );
  if (outerPts.length >= CNC_CLOSED_MIN_VERTS) raw.push(toPathD(outerPts));
  for (const hole of holes) {
    const holePts = cleanClipperLoop(
      toPathD(flattenProfileRingMm(sketch, hole, CNC_FLATTEN_TOLERANCE_MM)),
    );
    if (holePts.length >= CNC_CLOSED_MIN_VERTS) raw.push(toPathD(holePts));
  }
  return unionD(raw, FillRule.EvenOdd, CLIPPER_PRECISION_DIGITS);
}

function planPocketLayer(
  sketch: SketchNode,
  layer: SketchLayer,
  layerProfiles: readonly ClosedProfile[],
  opSetting: CncLayerOperation,
  tool: CncToolSpec,
  cnc: CncExportSettings,
): { readonly ops: CncToolpathOperation[]; readonly droppedCount: number } {
  const regions = buildProfileRegions(layerProfiles);
  const effDia = effectiveOffsetDiaMm(tool);
  if (effDia <= 1e-4) {
    return { ops: [], droppedCount: regions.length };
  }
  const radiusMm = effDia * 0.5;
  const stepMm = effDia * (cnc.stepoverPercent / 100);
  const ops: CncToolpathOperation[] = [];
  let droppedCount = 0;

  regions.forEach((region, rIdx) => {
    const normalized = regionToNormalizedPathsD(sketch, region.outer, region.holes);
    if (normalized.length === 0) {
      droppedCount += 1;
      return;
    }
    const rings: (readonly Vec2Mm[])[] = [];
    for (let k = 0; k < CNC_MAX_POCKET_RINGS; k += 1) {
      const rawLoops = inflatePathsD(
        normalized,
        -(radiusMm + k * stepMm),
        JoinType.Round,
        EndType.Polygon,
        CNC_MITER_LIMIT,
        CLIPPER_PRECISION_DIGITS,
        CNC_FLATTEN_TOLERANCE_MM,
      );
      let added = 0;
      for (const rawLoop of rawLoops) {
        const cleaned = cleanClipperLoop(trimCollinearD(rawLoop, CLIPPER_PRECISION_DIGITS, false));
        if (cleaned.length < CNC_CLOSED_MIN_VERTS) continue;
        const isInnerIsland = areaD(rawLoop) < 0;
        rings.push(orientLoop(cleaned, isInnerIsland ? !cnc.climb : cnc.climb));
        added += 1;
      }
      if (k === 0 && added === 0) {
        droppedCount += 1;
        return;
      }
      if (added === 0) break;
    }
    if (rings.length > 0) {
      ops.push({
        id: `${layer.id}-pocket-${String(rIdx)}`,
        layerId: layer.id,
        layerName: layer.name,
        operation: 'pocket',
        toolId: opSetting.tool,
        depthMm: opSetting.depthMm,
        closed: true,
        isHole: false,
        nestingDepth: region.depth,
        rings,
        tabs: [],
      });
    }
  });

  return { ops, droppedCount };
}

function planEngraveLayer(
  sketch: SketchNode,
  layer: SketchLayer,
  layerProfiles: readonly ClosedProfile[],
  openPaths: readonly (readonly Vec2Mm[])[],
  opSetting: CncLayerOperation,
  cnc: CncExportSettings,
): CncToolpathOperation[] {
  const ops: CncToolpathOperation[] = [];
  const depths = loopNestingDepths(layerProfiles);
  layerProfiles.forEach((profile, idx) => {
    const ring = cleanClipperLoop(
      toPathD(flattenProfileRingMm(sketch, profile, CNC_FLATTEN_TOLERANCE_MM)),
    );
    if (ring.length < CNC_CLOSED_MIN_VERTS) return;
    const isHole = (depths[idx] ?? 0) % 2 === 1;
    ops.push({
      id: `${layer.id}-engrave-closed-${profile.id}`,
      layerId: layer.id,
      layerName: layer.name,
      operation: 'engrave',
      toolId: opSetting.tool,
      depthMm: opSetting.depthMm,
      closed: true,
      isHole,
      nestingDepth: depths[idx] ?? 0,
      rings: [orientLoop(ring, isHole ? !cnc.climb : cnc.climb)],
      tabs: [],
    });
  });
  openPaths.forEach((pts, idx) => {
    ops.push({
      id: `${layer.id}-engrave-open-${String(idx)}`,
      layerId: layer.id,
      layerName: layer.name,
      operation: 'engrave',
      toolId: opSetting.tool,
      depthMm: opSetting.depthMm,
      closed: false,
      isHole: false,
      nestingDepth: 0,
      rings: [pts],
      tabs: [],
    });
  });
  return ops;
}

function operationSortRank(op: CncToolpathOperation): number {
  if (op.operation === 'pocket') return 0;
  if (op.operation === 'engrave') return 1;
  return op.isHole ? 2 : 3;
}

function buildCncWarnings(
  stock: CncStockBounds | null,
  cnc: CncExportSettings,
  layers: readonly SketchLayer[],
  droppedCount: number,
): {
  readonly stockExceedsWorkArea: boolean;
  readonly depthExceedsStockBottom: boolean;
  readonly warnings: readonly string[];
} {
  const warnings: string[] = [];
  const stockExceedsWorkArea =
    stock !== null &&
    (stock.widthMm > CARVERA_AIR_WORK_AREA_MM.x + 1e-6 ||
      stock.heightMm > CARVERA_AIR_WORK_AREA_MM.y + 1e-6 ||
      stock.thicknessMm > CARVERA_AIR_WORK_AREA_MM.z + 1e-6);
  if (stock && stockExceedsWorkArea) {
    warnings.push(
      `Stock (${stock.widthMm.toFixed(1)} × ${stock.heightMm.toFixed(1)} × ${stock.thicknessMm.toFixed(1)} mm) exceeds Carvera Air work area (300 × 200 × 130 mm).`,
    );
  }
  const depthLimit = cnc.stockZMm + CNC_DEPTH_WARNING_SLACK_MM;
  const depthExceedsStockBottom = layers.some((layer) => {
    const op = cnc.layers[layer.id];
    return op !== undefined && op.operation !== 'off' && op.depthMm > depthLimit + 1e-6;
  });
  if (depthExceedsStockBottom) {
    warnings.push(
      `Cut depth exceeds stock bottom by more than ${String(CNC_DEPTH_WARNING_SLACK_MM)} mm (spoilboard risk).`,
    );
  }
  if (droppedCount > 0) {
    warnings.push(
      droppedCount === 1
        ? '1 pocket or profile was dropped because the tool does not fit.'
        : `${String(droppedCount)} pockets or profiles were dropped because the tool does not fit.`,
    );
  }
  return { stockExceedsWorkArea, depthExceedsStockBottom, warnings };
}

function collectOrderedToolGroups(
  opsByTool: ReadonlyMap<CncToolId, CncToolpathOperation[]>,
  specByTool: ReadonlyMap<CncToolId, CncToolSpec>,
): {
  readonly toolGroups: CncToolGroup[];
  readonly allPaths: {
    readonly id: string;
    readonly closed: boolean;
    readonly pointsMm: readonly Vec2Mm[];
  }[];
  readonly tabs: CncTabSpan[];
} {
  const toolGroups: CncToolGroup[] = [];
  const allPaths: {
    readonly id: string;
    readonly closed: boolean;
    readonly pointsMm: readonly Vec2Mm[];
  }[] = [];
  const tabs: CncTabSpan[] = [];
  const orderedIds = [...opsByTool.keys()].sort((a, b) => {
    const na = specByTool.get(a)?.number ?? 999;
    const nb = specByTool.get(b)?.number ?? 999;
    return na !== nb ? na - nb : a.localeCompare(b);
  });
  for (const toolId of orderedIds) {
    const ops = opsByTool.get(toolId) ?? [];
    const tool = specByTool.get(toolId);
    if (ops.length === 0 || !tool) continue;
    const sorted = [...ops].sort((a, b) => {
      const rankDiff = operationSortRank(a) - operationSortRank(b);
      return rankDiff !== 0 ? rankDiff : b.nestingDepth - a.nestingDepth;
    });
    toolGroups.push({
      toolId: tool.id,
      toolNumber: tool.number,
      toolLabel: tool.label,
      toolSpec: tool,
      operations: sorted,
    });
    for (const op of sorted) {
      op.rings.forEach((ring, rIdx) => {
        allPaths.push({ id: `${op.id}-r${String(rIdx)}`, closed: op.closed, pointsMm: ring });
      });
      tabs.push(...op.tabs);
    }
  }
  return { toolGroups, allPaths, tabs };
}

/** Plans CNC router tool-centre paths, stock bounds, tabs, and warnings for a sketch. */
export function planCncToolpaths(
  sketch: SketchNode,
  settings: MachineExportSettings,
  camTools?: readonly CamTool[],
): CncPlan {
  const layers = getSketchLayers(sketch);
  const cnc = reconcileCncSettings(settings.cnc, layers);
  const analysis = detectSketchProfiles(sketch);
  const chains = detectOpenChainPaths(sketch);
  const stock = computeSketchStockBounds(
    sketch,
    analysis.profiles,
    chains,
    cnc.stockZMm,
    cnc.stockMarginMm,
  );
  const closedEntityIds = new Set<NodeId>();
  const profilesByLayer = new Map<NodeId, ClosedProfile[]>();
  for (const profile of analysis.profiles) {
    for (const id of profile.entityIds) closedEntityIds.add(id);
    const layer = resolveProfileLayer(sketch, profile);
    const list = profilesByLayer.get(layer.id) ?? [];
    list.push(profile);
    profilesByLayer.set(layer.id, list);
  }
  const opsByTool = new Map<CncToolId, CncToolpathOperation[]>();
  const specByTool = new Map<CncToolId, CncToolSpec>();
  let droppedCount = 0;
  for (const layer of layers) {
    const opSetting = cnc.layers[layer.id];
    if (!opSetting || opSetting.operation === 'off') continue;
    const tool = resolveCncLayerTool(opSetting, camTools);
    const groupKey = `${tool.id}#${String(tool.number)}:${tool.kind}:${String(tool.diameterMm)}:${String(tool.angleDeg ?? '')}`;
    if (!opsByTool.has(groupKey)) opsByTool.set(groupKey, []);
    specByTool.set(groupKey, tool);
    const layerProfiles = profilesByLayer.get(layer.id) ?? [];
    if (opSetting.operation === 'profile-outside' || opSetting.operation === 'profile-inside') {
      const res = planProfileLayer(sketch, layer, layerProfiles, opSetting, tool, cnc);
      opsByTool.get(groupKey)?.push(...res.ops);
      droppedCount += res.droppedCount;
    } else if (opSetting.operation === 'pocket') {
      const res = planPocketLayer(sketch, layer, layerProfiles, opSetting, tool, cnc);
      opsByTool.get(groupKey)?.push(...res.ops);
      droppedCount += res.droppedCount;
    } else {
      const openPaths = collectLayerOpenPaths(sketch, layer.id, chains, closedEntityIds);
      opsByTool
        .get(groupKey)
        ?.push(...planEngraveLayer(sketch, layer, layerProfiles, openPaths, opSetting, cnc));
    }
  }
  const { toolGroups, allPaths, tabs } = collectOrderedToolGroups(opsByTool, specByTool);
  const warnState = buildCncWarnings(stock, cnc, layers, droppedCount);
  return {
    stock,
    toolGroups,
    allPaths,
    tabs,
    totalPaths: allPaths.length,
    droppedCount,
    stockExceedsWorkArea: warnState.stockExceedsWorkArea,
    depthExceedsStockBottom: warnState.depthExceedsStockBottom,
    warnings: warnState.warnings,
  };
}
