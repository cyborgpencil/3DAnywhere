import { getSketchNode, isFeatureEnabled, type NodeId, type ProjectDocument } from '@3da/core';
import { summarizeSketchRegions } from '../../../features/svg-outputs/src/index';
import {
  DEFAULT_SVG_STROKE_WIDTH_MM,
  commandsForSvgImport,
  defaultExportScope,
  downloadFile,
  exportableSelectedEntityIds,
  formatShareExportToast,
  getDocumentSketches,
  getVisibleSketches,
  formatSvgFoundLines,
  formatSvgImportReportText,
  formatSvgSkippedSummary,
  parseSvgMarkup,
  parsedSvgSize,
  resolveExportSketch,
  shapesToPreviewSvg,
  shareExportFile,
  sketchesToSvg,
  svgFileName,
  type ShareExportResult,
  type SvgConstructionMode,
  type SvgExportCurves,
  type SvgExportLayers,
  type SvgExportScope,
  type SvgExportTargets,
  type SvgCurveMode,
  type SvgEllipseMode,
  type SvgExportUnit,
  type SvgFoundLines,
  type SvgImportReportData,
  type SvgUnitName,
  type SvgUseMode,
} from '@3da/io';
import type { SvgChoice } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { ShowToast } from './projectFileActions';
import {
  buildArtboardExportOptions,
  formatDocViewBoxLabel,
  resolveDocScopedExportTargets,
  resolveDocumentForExport,
  resolveUnlockedImportDocument,
} from './svgDocumentTransfer';

export type SvgPlace = 'active' | 'new-xy' | 'document';

export type ImportDraft = {
  readonly text: string;
  readonly fileName: string;
  readonly unit: SvgUnitName;
  readonly scale: string;
  readonly place: SvgPlace;
  readonly targetDocumentId?: string | null | undefined;
  readonly curves: SvgCurveMode;
  readonly ellipses: SvgEllipseMode;
  readonly useCopies: SvgUseMode;
};

export type ExportDraft = {
  readonly scope: SvgExportScope;
  readonly selectedNodeId: string | null;
  readonly svgDocumentId?: NodeId | null | undefined;
  readonly fileName: string;
  readonly unit: SvgExportUnit;
  readonly curves: SvgExportCurves;
  readonly construction: SvgConstructionMode;
  readonly layers: SvgExportLayers;
  readonly strokeWidth: string;
};

const UNIT_CHOICES: readonly SvgUnitName[] = ['px', 'mm', 'in', 'pt'];

export function formatSvgImportToast(imported: number, skipped: number): string {
  const shapes = imported === 1 ? '1 shape imported' : `${String(imported)} shapes imported`;
  const skip = skipped === 1 ? '1 skipped' : `${String(skipped)} skipped`;
  return `${shapes}, ${skip}`;
}

export function defaultSvgPlace(partMode: boolean, activeSketchId: string | null): SvgPlace {
  if (partMode || activeSketchId === null) return 'new-xy';
  return 'active';
}

export function importTargetLabel(doc: ProjectDocument, partMode: boolean): string {
  if (partMode || doc.activeSketchId === null) return 'a new sketch on XY';
  return getSketchNode(doc, doc.activeSketchId)?.name ?? 'a new sketch on XY';
}

export function detectedImportUnit(text: string): SvgUnitName {
  try {
    return parseSvgMarkup(text).detectedUnit;
  } catch {
    return 'px';
  }
}

function unitLabel(unit: SvgUnitName): string {
  return unit === 'px' ? 'px 96 dpi' : unit;
}

export function svgUnitChoices(selected: SvgUnitName): SvgChoice[] {
  const units = UNIT_CHOICES.includes(selected) ? UNIT_CHOICES : [...UNIT_CHOICES, selected];
  return units.map((unit) => ({
    value: unit,
    label: unitLabel(unit),
    testId: `svg-unit-${unit}`,
  }));
}

export type ImportView = {
  readonly subtitle: string;
  readonly previewUrl: string | undefined;
  readonly sizeLabel: string;
  readonly found: SvgFoundLines;
  readonly error: string | undefined;
  readonly place: SvgPlace;
  readonly parsedShapes: number;
  readonly skipped: number;
};

const EMPTY_FOUND: SvgFoundLines = {
  geometry: 'No shapes',
  useLabel: null,
  useExpanded: true,
  skippedLabel: null,
};

function scalePercent(raw: string): number | null {
  const value = Number(raw);
  if (!Number.isFinite(value) || value === 0) return null;
  return value;
}

/** Dialog copy for the current import options. Parse errors disable Import. */
export function describeImport(draft: ImportDraft, hasActiveSketch: boolean): ImportView {
  const scale = scalePercent(draft.scale);
  const place: SvgPlace =
    draft.place === 'document' && isFeatureEnabled('drawMode')
      ? 'document'
      : hasActiveSketch && draft.place === 'active'
        ? 'active'
        : 'new-xy';
  if (scale === null) {
    return {
      subtitle: draft.fileName,
      previewUrl: undefined,
      sizeLabel: '—',
      found: EMPTY_FOUND,
      error: 'Scale must be a non-zero number.',
      place,
      parsedShapes: 0,
      skipped: 0,
    };
  }
  try {
    const parsed = parseSvgMarkup(draft.text, {
      sourceName: draft.fileName,
      unitOverride: draft.unit,
      scalePercent: scale,
      curves: draft.curves,
      ellipses: draft.ellipses,
      useCopies: draft.useCopies,
    });
    const size = parsedSvgSize(parsed);
    const shapes =
      parsed.shapes.length === 1 ? '1 shape' : `${String(parsed.shapes.length)} shapes`;
    const skippedSummary = formatSvgSkippedSummary(parsed.skippedItems);
    const skipped = skippedSummary ? `${skippedSummary} skipped` : '0 skipped';
    return {
      subtitle: `${draft.fileName} · ${shapes} · ${skipped}`,
      previewUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(shapesToPreviewSvg(parsed.shapes))}`,
      sizeLabel: size ? `${size.width.toFixed(2)} × ${size.height.toFixed(2)} mm` : '—',
      found: formatSvgFoundLines(parsed.found, parsed.skippedItems),
      error: undefined,
      place,
      parsedShapes: parsed.shapes.length,
      skipped: parsed.skipped,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The SVG file could not be parsed.';
    return {
      subtitle: draft.fileName,
      previewUrl: undefined,
      sizeLabel: '—',
      found: EMPTY_FOUND,
      error: message,
      place,
      parsedShapes: 0,
      skipped: 0,
    };
  }
}

export type ExportView = {
  readonly scope: SvgExportScope;
  readonly hasActive: boolean;
  readonly hasVisible: boolean;
  readonly hasSelection: boolean;
  readonly targets: SvgExportTargets;
  readonly summary: string;
  readonly viewBoxLabel?: string | undefined;
  readonly error: string | undefined;
};

export function parseStrokeWidthMm(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/\s*mm$/i, '')
    .trim();
  if (cleaned === '') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Computes resolved targets, summary counts, and validation for the Export SVG dialog. */
export function describeExport(
  doc: ProjectDocument,
  draft: ExportDraft,
  selectedEntityIds: readonly NodeId[],
): ExportView {
  const svgDoc = resolveDocumentForExport(doc, draft.selectedNodeId, draft.svgDocumentId);
  const active = resolveExportSketch(doc, draft.selectedNodeId);
  const visible = svgDoc ? getDocumentSketches(doc, svgDoc.id) : getVisibleSketches(doc);
  const hasActive = active !== null;
  const hasVisible = visible.length > 0;
  const hasSelection = exportableSelectedEntityIds(active, selectedEntityIds).length > 0;

  let scope = draft.scope;
  if (scope === 'selection' && !hasSelection) {
    scope = hasActive ? 'active' : 'visible';
  } else if (scope === 'active' && !hasActive && (hasVisible || svgDoc !== null)) {
    scope = 'visible';
  } else if (scope === 'visible' && !hasVisible && !svgDoc && hasActive) {
    scope = 'active';
  }

  const targets = resolveDocScopedExportTargets(doc, svgDoc, {
    scope,
    selectedNodeId: draft.selectedNodeId,
    selectedEntityIds,
    construction: draft.construction,
  });
  const sketchWord = targets.sketchCount === 1 ? 'sketch' : 'sketches';
  const entityWord = targets.entityCount === 1 ? 'entity' : 'entities';
  const summary = `${String(targets.sketchCount)} ${sketchWord} · ${String(targets.entityCount)} ${entityWord}`;
  const strokeWidthMm = parseStrokeWidthMm(draft.strokeWidth);
  const error =
    strokeWidthMm === null
      ? 'Stroke width must be a positive number.'
      : targets.sketchCount === 0 && !svgDoc
        ? 'No sketch available to export.'
        : undefined;

  return {
    scope,
    hasActive,
    hasVisible,
    hasSelection,
    targets,
    summary,
    viewBoxLabel: svgDoc ? formatDocViewBoxLabel(svgDoc) : undefined,
    error,
  };
}

type SaveHandle = {
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
};

type PickerWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<SaveHandle>;
};

export function commitSvgImport(
  runtime: AppRuntime,
  showToast: ShowToast,
  draft: ImportDraft,
  hasActiveSketch: boolean,
): SvgImportReportData | null {
  const view = describeImport(draft, hasActiveSketch);
  if (view.error) return null;
  const parsed = parseSvgMarkup(draft.text, {
    sourceName: draft.fileName,
    unitOverride: draft.unit,
    scalePercent: Number(draft.scale),
    curves: draft.curves,
    ellipses: draft.ellipses,
    useCopies: draft.useCopies,
  });
  const targetDoc =
    view.place === 'document'
      ? resolveUnlockedImportDocument(runtime.store.getDocument(), draft.targetDocumentId)
      : null;
  const built = commandsForSvgImport(runtime.store.getDocument(), parsed, {
    place: view.place,
    ...(targetDoc ? { targetDocumentId: targetDoc.id } : {}),
  });
  runtime.toolManager.deactivate({ force: 'discard' });
  if (built.commands.length > 0) {
    const ok = runtime.store.dispatchBatch('Import SVG', built.commands);
    if (ok) {
      runtime.idleNodeController.clearSelection();
      runtime.sketchSelection.replace(built.entityIds);
    }
  }
  showToast(formatSvgImportToast(built.imported, parsed.skipped));
  const sketch = built.sketchId
    ? getSketchNode(runtime.store.getDocument(), built.sketchId)
    : undefined;
  const summary = sketch ? summarizeSketchRegions(sketch) : null;
  return {
    fileName: draft.fileName,
    totalEntities: built.counts.total,
    lines: built.counts.lines,
    arcs: built.counts.arcs,
    circles: built.counts.circles,
    splines: built.counts.splines,
    ellipses: built.counts.ellipses,
    skippedItems: parsed.skippedItems,
    notRead: parsed.notRead,
    sketchId: built.sketchId,
    sketchName: sketch?.name,
    regionCount: summary?.regionCount ?? 0,
    holeCount: summary?.holeCount ?? 0,
    leftOutText: summary?.leftOutItems ?? '',
  };
}

/** Copies the plain-text SVG import report to the clipboard. */
export function copySvgImportReport(report: SvgImportReportData, showToast: ShowToast): void {
  const text = formatSvgImportReportText(report);
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (!clip || typeof clip.writeText !== 'function') {
    showToast('Clipboard is not available.', 'warn');
    return;
  }
  void clip.writeText(text).then(
    () => {
      showToast('Report copied');
    },
    () => {
      showToast('Copy failed.', 'warn');
    },
  );
}

export function commitSvgExport(
  runtime: AppRuntime,
  draft: ExportDraft,
  selectedEntityIds: readonly NodeId[] = [],
): { readonly name: string; readonly svg: string } | null {
  const doc = runtime.store.getDocument();
  const view = describeExport(doc, draft, selectedEntityIds);
  const strokeWidthMm = parseStrokeWidthMm(draft.strokeWidth);
  if (view.error || strokeWidthMm === null) return null;
  const svgDoc = resolveDocumentForExport(doc, draft.selectedNodeId, draft.svgDocumentId);
  const fallback = svgDoc
    ? svgDoc.name
    : view.targets.sketches.length > 1
      ? doc.name
      : (view.targets.sketches[0]?.name ?? 'sketch');
  const typed = draft.fileName.trim();
  const name = typed
    ? typed.toLowerCase().endsWith('.svg')
      ? typed
      : `${typed}.svg`
    : svgFileName(fallback);
  const svg = sketchesToSvg(view.targets.sketches, {
    unit: draft.unit,
    curves: draft.curves,
    construction: draft.construction,
    layers: draft.layers,
    strokeWidthMm,
    entityIds: view.targets.entityIds,
    ...(svgDoc ? { artboard: buildArtboardExportOptions(svgDoc) } : {}),
  });
  return { name, svg };
}

export function exportSketchNow(
  runtime: AppRuntime,
  selectedNodeId: string | null,
  forcedDocId?: string | null,
): ExportDraft | null {
  const doc = runtime.store.getDocument();
  const svgDoc = resolveDocumentForExport(doc, selectedNodeId, forcedDocId);
  if (svgDoc) {
    const def = svgDoc.exportSettings;
    return {
      scope: 'visible',
      selectedNodeId,
      svgDocumentId: svgDoc.id,
      fileName: svgFileName(svgDoc.name),
      unit: svgDoc.units,
      curves: def.curves === 'polyline' ? 'polylines' : 'native',
      construction: def.construction ?? 'omit',
      layers: def.layers ?? 'per-sketch',
      strokeWidth: String(def.strokeWidthMm ?? DEFAULT_SVG_STROKE_WIDTH_MM),
    };
  }
  const active = resolveExportSketch(doc, selectedNodeId);
  const visible = getVisibleSketches(doc);
  if (!active && visible.length === 0) return null;
  const scope = defaultExportScope(doc, selectedNodeId);
  const baseName =
    scope === 'visible' && visible.length > 1
      ? doc.name
      : ((active ?? visible[0])?.name ?? 'sketch');
  return {
    scope,
    selectedNodeId,
    fileName: svgFileName(baseName),
    unit: 'mm',
    curves: 'native',
    construction: 'omit',
    layers: 'per-sketch',
    strokeWidth: String(DEFAULT_SVG_STROKE_WIDTH_MM),
  };
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Saves SVG text with the file-system picker when the browser allows it. */
export async function saveSvgText(
  name: string,
  svg: string,
): Promise<'saved' | 'download' | 'abort'> {
  const picker = (window as PickerWindow).showSaveFilePicker;
  if (typeof picker === 'function') {
    try {
      const handle = await picker({
        suggestedName: name,
        types: [{ description: 'SVG', accept: { 'image/svg+xml': ['.svg'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(svg);
      await writable.close();
      return 'saved';
    } catch (error) {
      if (isAbort(error)) return 'abort';
    }
  }
  downloadFile(new File([svg], name, { type: 'image/svg+xml' }));
  return 'download';
}

/** Shares an exported SVG File via Web Share API (never downloads silently). */
export async function shareSvgText(name: string, svg: string): Promise<ShareExportResult> {
  return shareExportFile(new File([svg], name, { type: 'image/svg+xml' }));
}

function buildQuickSketchSvgFile(
  runtime: AppRuntime,
  selectedNodeId: string | null,
  showToast: ShowToast,
): { readonly name: string; readonly svg: string } | null {
  const draft = exportSketchNow(runtime, selectedNodeId);
  if (!draft) {
    showToast('Open a sketch before exporting SVG.', 'warn');
    return null;
  }
  const file = commitSvgExport(runtime, draft);
  if (!file) {
    showToast('Open a sketch before exporting SVG.', 'warn');
    return null;
  }
  return file;
}

/** Builds the current sketch/visible sketches SVG File without showing any toast. */
export function buildQuickSketchSvgFileSilent(
  runtime: AppRuntime,
  selectedNodeId: string | null,
): File | null {
  const draft = exportSketchNow(runtime, selectedNodeId);
  if (!draft) return null;
  const file = commitSvgExport(runtime, draft);
  if (!file) return null;
  return new File([file.svg], file.name, { type: 'image/svg+xml' });
}

/** Immediately exports and shares the current sketch/visible sketches as an SVG file. */
export async function shareQuickSketchSvg(
  runtime: AppRuntime,
  selectedNodeId: string | null,
  showToast: ShowToast,
  options?: { readonly suppressUnavailableToast?: boolean | undefined },
): Promise<ShareExportResult | 'empty'> {
  const file = buildQuickSketchSvgFile(runtime, selectedNodeId, showToast);
  if (!file) return 'empty';
  const result = await shareSvgText(file.name, file.svg);
  if (result === 'unavailable' && options?.suppressUnavailableToast) {
    return result;
  }
  const toast = formatShareExportToast(file.name, result);
  if (toast) {
    if (result === 'unavailable') showToast(toast, 'warn');
    else showToast(toast);
  }
  return result;
}

/** Immediately downloads the current sketch/visible sketches as an SVG file. */
export function downloadQuickSketchSvg(
  runtime: AppRuntime,
  selectedNodeId: string | null,
  showToast: ShowToast,
): boolean {
  const file = buildQuickSketchSvgFile(runtime, selectedNodeId, showToast);
  if (!file) return false;
  downloadFile(new File([file.svg], file.name, { type: 'image/svg+xml' }));
  showToast(`Exported ${file.name}`);
  return true;
}

/** Downloads the current sketch/visible sketches as SVG and opens Google Drive for upload. */
export function saveQuickSketchSvgToGoogleDrive(
  runtime: AppRuntime,
  selectedNodeId: string | null,
  showToast: ShowToast,
): boolean {
  const file = buildQuickSketchSvgFile(runtime, selectedNodeId, showToast);
  if (!file) return false;
  downloadFile(new File([file.svg], file.name, { type: 'image/svg+xml' }));
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open('https://drive.google.com/drive/my-drive', '_blank', 'noopener,noreferrer');
  }
  showToast(`Saved ${file.name} — upload it in Google Drive`);
  return true;
}
