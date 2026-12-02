import { getSketchNode, type ProjectDocument } from '@3da/core';
import {
  commandsForSvgImport,
  downloadFile,
  parseSvgMarkup,
  parsedSvgSize,
  resolveExportSketch,
  shapesToPreviewSvg,
  sketchToSvg,
  svgFileName,
  type SvgExportUnit,
  type SvgUnitName,
} from '@3da/io';
import type { AppRuntime } from '../runtime';
import type { ShowToast } from './projectFileActions';
import type { SvgChoice } from '@3da/ui';

export type SvgPlace = 'active' | 'new-xy';

export type ImportDraft = {
  readonly text: string;
  readonly fileName: string;
  readonly unit: SvgUnitName;
  readonly scale: string;
  readonly place: SvgPlace;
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
  draft: {
    readonly sketchId: string;
    readonly fileName: string;
    readonly unit: SvgExportUnit;
    readonly construction: 'omit' | 'dashed';
  },
): { readonly name: string; readonly svg: string } | null {
  const sketch = getSketchNode(runtime.store.getDocument(), draft.sketchId);
  if (!sketch) return null;
  const name = draft.fileName.trim() || svgFileName(sketch.name);
  return { name, svg: sketchToSvg(sketch, { unit: draft.unit, construction: draft.construction }) };
}

export function exportSketchNow(
  runtime: AppRuntime,
  selectedNodeId: string | null,
): { readonly sketchId: string; readonly fileName: string } | null {
  const sketch = resolveExportSketch(runtime.store.getDocument(), selectedNodeId);
  if (!sketch) return null;
  return { sketchId: sketch.id, fileName: svgFileName(sketch.name) };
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

type OpenHandle = { getFile: () => Promise<File> };

type OpenWindow = Window & {
  showOpenFilePicker?: (options: {
    multiple: boolean;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<OpenHandle[]>;
};

/** Opens the SVG file picker. Falls back to a hidden file input when the picker is unavailable. */
export async function pickSvgFile(input: HTMLInputElement | null): Promise<File | null> {
  const picker = (window as OpenWindow).showOpenFilePicker;
  if (typeof picker === 'function') {
    try {
      const [handle] = await picker({
        multiple: false,
        types: [{ description: 'SVG', accept: { 'image/svg+xml': ['.svg'] } }],
      });
      return (await handle?.getFile()) ?? null;
    } catch (error) {
      if (isAbort(error)) return null;
    }
  }
  input?.click();
  return null;
}
