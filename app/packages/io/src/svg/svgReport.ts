export type SvgUseMode = 'expand' | 'skip';

export type SvgFoundCounts = {
  readonly paths: number;
  readonly rects: number;
  readonly circles: number;
  readonly ellipses: number;
  readonly lines: number;
  readonly polygons: number;
  readonly polylines: number;
  readonly useCopies: number;
  readonly useExpanded: boolean;
};

export type SvgNotReadCounts = {
  readonly stylesheetTransforms: number;
  readonly cssTransforms: number;
  readonly stylesheets: number;
};

export type SvgImportCounts = {
  readonly total: number;
  readonly lines: number;
  readonly arcs: number;
  readonly circles: number;
  readonly splines: number;
  readonly ellipses: number;
};

export type SvgImportReportData = {
  readonly fileName: string;
  readonly totalEntities: number;
  readonly lines: number;
  readonly arcs: number;
  readonly circles: number;
  readonly splines: number;
  readonly ellipses: number;
  readonly skippedItems: Readonly<Record<string, number>>;
  readonly notRead: SvgNotReadCounts;
  readonly sketchId?: string | null | undefined;
  readonly sketchName?: string | undefined;
  readonly regionCount?: number | undefined;
  readonly holeCount?: number | undefined;
  readonly leftOutText?: string | undefined;
};

export type SvgFoundLines = {
  readonly geometry: string;
  readonly useLabel: string | null;
  readonly useExpanded: boolean;
  readonly skippedLabel: string | null;
};

function countItem(count: number, singular: string, plural: string): string {
  return `${String(count)} ${count === 1 ? singular : plural}`;
}

const SKIP_LABELS: Readonly<Record<string, readonly [string, string]>> = {
  text: ['text', 'texts'],
  image: ['image', 'images'],
  clipPath: ['clipPath', 'clipPaths'],
  mask: ['mask', 'masks'],
  foreignObject: ['foreignObject', 'foreignObjects'],
  use: ['<use> copy', '<use> copies'],
};

/** Joins skipped element counts into a concise dot-separated summary. */
export function formatSvgSkippedSummary(
  skippedItems: Readonly<Record<string, number>>,
  excludeUse = false,
): string {
  const parts: string[] = [];
  for (const [key, count] of Object.entries(skippedItems)) {
    if (count <= 0) continue;
    if (excludeUse && key === 'use') continue;
    const pair = SKIP_LABELS[key];
    parts.push(pair ? countItem(count, pair[0], pair[1]) : `${String(count)} ${key}`);
  }
  return parts.join(' · ');
}

/** Joins unreadable CSS/stylesheet counts into a dot-separated summary. */
export function formatSvgNotReadSummary(notRead: SvgNotReadCounts): string {
  const parts: string[] = [];
  if (notRead.stylesheetTransforms > 0) {
    parts.push(
      countItem(notRead.stylesheetTransforms, 'stylesheet transform', 'stylesheet transforms'),
    );
  }
  if (notRead.cssTransforms > 0) {
    parts.push(countItem(notRead.cssTransforms, 'CSS transform', 'CSS transforms'));
  }
  if (notRead.stylesheets > 0) {
    parts.push(countItem(notRead.stylesheets, 'stylesheet', 'stylesheets'));
  }
  return parts.join(' · ');
}

/** Formats the dialog Found summary lines from parsed SVG element counts. */
export function formatSvgFoundLines(
  found: SvgFoundCounts,
  skippedItems: Readonly<Record<string, number>>,
): SvgFoundLines {
  const geo: string[] = [];
  if (found.paths > 0) geo.push(countItem(found.paths, 'path', 'paths'));
  if (found.rects > 0) geo.push(countItem(found.rects, 'rect', 'rects'));
  if (found.circles > 0) geo.push(countItem(found.circles, 'circle', 'circles'));
  if (found.ellipses > 0) geo.push(countItem(found.ellipses, 'ellipse', 'ellipses'));
  if (found.polygons > 0) geo.push(countItem(found.polygons, 'polygon', 'polygons'));
  if (found.polylines > 0) geo.push(countItem(found.polylines, 'polyline', 'polylines'));
  if (found.lines > 0) geo.push(countItem(found.lines, 'line', 'lines'));
  const useLabel =
    found.useCopies > 0 ? countItem(found.useCopies, '<use> copy', '<use> copies') : null;
  const skipped = formatSvgSkippedSummary(skippedItems, found.useCopies > 0 && !found.useExpanded);
  return {
    geometry: geo.length > 0 ? geo.join(' · ') : 'No shapes',
    useLabel,
    useExpanded: found.useExpanded,
    skippedLabel: skipped || null,
  };
}

/** Formats the plain-text SVG import report for clipboard copy. */
export function formatSvgImportReportText(report: SvgImportReportData): string {
  const skipped = formatSvgSkippedSummary(report.skippedItems) || 'none';
  const notRead = formatSvgNotReadSummary(report.notRead) || 'none';
  const lines = [
    `Imported ${String(report.totalEntities)} ${report.totalEntities === 1 ? 'entity' : 'entities'} (${report.fileName})`,
    `Lines: ${String(report.lines)}, Arcs: ${String(report.arcs)}, Circles: ${String(report.circles)}, Splines: ${String(report.splines)}, Ellipses: ${String(report.ellipses)}`,
    `Skipped: ${skipped}`,
    `Not read: ${notRead}`,
  ];
  if (report.leftOutText) {
    lines.push(`Left out: ${report.leftOutText}`);
  }
  return lines.join('\n');
}
