import { getSketchNode, type NodeId, type ProjectDocument } from '@3da/core';
import {
  DEFAULT_SVG_STROKE_WIDTH_MM,
  commandsForSvgImport,
  defaultExportScope,
  downloadFile,
  exportableSelectedEntityIds,
  getVisibleSketches,
  parseSvgMarkup,
  parsedSvgSize,
  resolveExportSketch,
  resolveExportTargets,
  shapesToPreviewSvg,
  sketchesToSvg,
  svgFileName,
  type SvgConstructionMode,
  type SvgExportCurves,
  type SvgExportLayers,
  type SvgExportScope,
  type SvgExportTargets,
  type SvgExportUnit,
  type SvgUnitName,
} from '@3da/io';
import type { SvgChoice } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { ShowToast } from './projectFileActions';

export type SvgPlace = 'active' | 'new-xy';

export type ImportDraft = {
  readonly text: string;
  readonly fileName: string;
  readonly unit: SvgUnitName;
  readonly scale: string;
  readonly place: SvgPlace;
};

export type ExportDraft = {
  readonly scope: SvgExportScope;
  readonly selectedNodeId: string | null;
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
  readonly error: string | undefined;
  readonly place: SvgPlace;
  readonly parsedShapes: number;
  readonly skipped: number;
};

function scalePercent(raw: string): number | null {
  const value = Number(raw);
  if (!Number.isFinite(value) || value === 0) return null;
  return value;
}

/** Dialog copy for the current import options. Parse errors disable Import. */
export function describeImport(draft: ImportDraft, hasActiveSketch: boolean): ImportView {
  const scale = scalePercent(draft.scale);
  const place = hasActiveSketch && draft.place === 'active' ? 'active' : 'new-xy';
  if (scale === null) {
    return {
      subtitle: draft.fileName,
      previewUrl: undefined,
      sizeLabel: '—',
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
    });
    const size = parsedSvgSize(parsed);
    const shapes =
      parsed.shapes.length === 1 ? '1 shape' : `${String(parsed.shapes.length)} shapes`;
    const skipped = parsed.skipped === 1 ? '1 skipped' : `${String(parsed.skipped)} skipped`;
    return {
      subtitle: `${draft.fileName} · ${shapes} · ${skipped}`,
      previewUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(shapesToPreviewSvg(parsed.shapes))}`,
      sizeLabel: size ? `${size.width.toFixed(2)} × ${size.height.toFixed(2)} mm` : '—',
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
  const active = resolveExportSketch(doc, draft.selectedNodeId);
  const visible = getVisibleSketches(doc);
  const hasActive = active !== null;
  const hasVisible = visible.length > 0;
  const hasSelection = exportableSelectedEntityIds(active, selectedEntityIds).length > 0;

  let scope = draft.scope;
  if (scope === 'selection' && !hasSelection) {
    scope = hasActive ? 'active' : 'visible';
  } else if (scope === 'active' && !hasActive && hasVisible) {
    scope = 'visible';
  } else if (scope === 'visible' && !hasVisible && hasActive) {
    scope = 'active';
  }

  const targets = resolveExportTargets(doc, {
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
      : targets.sketchCount === 0
        ? 'No sketch available to export.'
        : undefined;

  return { scope, hasActive, hasVisible, hasSelection, targets, summary, error };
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
): void {
  const view = describeImport(draft, hasActiveSketch);
  if (view.error) return;
  const parsed = parseSvgMarkup(draft.text, {
    sourceName: draft.fileName,
    unitOverride: draft.unit,
    scalePercent: Number(draft.scale),
  });
  const built = commandsForSvgImport(runtime.store.getDocument(), parsed, { place: view.place });
  if (built.commands.length > 0) runtime.store.dispatchBatch('Import SVG', built.commands);
  showToast(formatSvgImportToast(built.imported, parsed.skipped));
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
  const fallback =
    view.targets.sketches.length > 1 ? doc.name : (view.targets.sketches[0]?.name ?? 'sketch');
  const name = svgFileName(draft.fileName.trim() || fallback);
  const svg = sketchesToSvg(view.targets.sketches, {
    unit: draft.unit,
    curves: draft.curves,
    construction: draft.construction,
    layers: draft.layers,
    strokeWidthMm,
    entityIds: view.targets.entityIds,
  });
  return { name, svg };
}

export function exportSketchNow(
  runtime: AppRuntime,
  selectedNodeId: string | null,
): ExportDraft | null {
  const doc = runtime.store.getDocument();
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
