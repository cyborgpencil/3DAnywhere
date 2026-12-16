import {
  isFeatureEnabled,
  type NodeId,
  type ProjectDocument,
  type SvgDocumentNode,
} from '@3da/core';
import {
  getDocumentSketches,
  resolveExportTargets,
  type SvgArtboardExportOptions,
  type SvgConstructionMode,
  type SvgExportScope,
  type SvgExportTargets,
} from '@3da/io';
import { collectSvgDocumentNodes, getDrawLayersUiSnapshot } from '../draw/drawLayersState';

/** Resolves an unlocked SvgDocumentNode target for SVG import when Draw Mode is active. */
export function resolveUnlockedImportDocument(
  doc: ProjectDocument,
  preferredDocId?: string | null,
): SvgDocumentNode | null {
  if (!isFeatureEnabled('drawMode')) return null;
  const candidateId = preferredDocId ?? getDrawLayersUiSnapshot().activeDocumentId;
  if (candidateId) {
    const candidate = doc.nodes[candidateId];
    if (candidate?.kind === 'svg-document' && !candidate.locked) return candidate;
  }
  const all = collectSvgDocumentNodes(doc);
  return all.find((node) => !node.locked) ?? null;
}

/** Resolves an explicit or selected/active SvgDocumentNode for SVG export when Draw Mode is active. */
export function resolveDocumentForExport(
  doc: ProjectDocument,
  selectedNodeId: string | null,
  forcedDocId?: string | null,
): SvgDocumentNode | null {
  if (!isFeatureEnabled('drawMode')) return null;
  if (forcedDocId) {
    const node = doc.nodes[forcedDocId];
    return node?.kind === 'svg-document' ? node : null;
  }
  if (selectedNodeId) {
    const selected = doc.nodes[selectedNodeId];
    if (selected?.kind === 'svg-document') return selected;
  }
  const activeDocId = getDrawLayersUiSnapshot().activeDocumentId;
  if (activeDocId) {
    const active = doc.nodes[activeDocId];
    if (active?.kind === 'svg-document') return active;
  }
  return null;
}

/** Formats the Export SVG viewBox summary text for an SvgDocumentNode artboard. */
export function formatDocViewBoxLabel(svgDoc: SvgDocumentNode): string {
  const fmt = (mm: number): string => String(Number(mm.toFixed(1)));
  return `artboard ${fmt(svgDoc.widthMm)} × ${fmt(svgDoc.heightMm)} mm`;
}

/** Builds @3da/io artboard export options from an SvgDocumentNode. */
export function buildArtboardExportOptions(svgDoc: SvgDocumentNode): SvgArtboardExportOptions {
  return {
    widthMm: svgDoc.widthMm,
    heightMm: svgDoc.heightMm,
    viewBox: svgDoc.viewBox,
    dpi: svgDoc.exportSettings.dpi,
    background: svgDoc.background,
  };
}

/** Resolves export targets scoped to an SvgDocumentNode when scope is 'visible'. */
export function resolveDocScopedExportTargets(
  doc: ProjectDocument,
  svgDoc: SvgDocumentNode | null,
  params: {
    readonly scope: SvgExportScope;
    readonly selectedNodeId: NodeId | null;
    readonly selectedEntityIds: readonly NodeId[];
    readonly construction: SvgConstructionMode;
  },
): SvgExportTargets {
  if (!svgDoc || params.scope !== 'visible') {
    return resolveExportTargets(doc, params);
  }
  const sketches = getDocumentSketches(doc, svgDoc.id);
  let entityCount = 0;
  for (const sketch of sketches) {
    for (const entity of Object.values(sketch.entities)) {
      if (entity.kind === 'point' || entity.reference === true) continue;
      if (entity.construction && params.construction === 'omit') continue;
      entityCount += 1;
    }
  }
  return { sketches, entityIds: undefined, sketchCount: sketches.length, entityCount };
}
