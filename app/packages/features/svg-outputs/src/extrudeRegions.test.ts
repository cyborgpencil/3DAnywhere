// @vitest-environment jsdom
import { createDocument, createDocumentStore, getSketchNode, type SketchNode } from '@3da/core';
import { commandsForSvgImport, formatSvgImportReportText, parseSvgMarkup } from '@3da/io';
import { buildProfileRegions, detectSketchProfiles } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import {
  countPickedRegionsAndHoles,
  formatLeftOutItems,
  formatLeftOutLine,
  formatSvgExtrudeSubtitle,
  summarizeSketchRegions,
  toggleRegionId,
} from './extrudeRegions';

function seqIds(): () => string {
  let n = 0;
  return () => `svgo2-${String(++n)}`;
}

function importSvgToSketch(markup: string): SketchNode {
  const store = createDocumentStore(createDocument());
  const parsed = parseSvgMarkup(markup, { sourceName: 'sample.svg' });
  const built = commandsForSvgImport(store.getDocument(), parsed, {
    place: 'new-xy',
    ids: seqIds(),
  });
  expect(store.dispatchBatch('Import SVG', built.commands)).toBe(true);
  const sketch = built.sketchId ? getSketchNode(store.getDocument(), built.sketchId) : undefined;
  if (!sketch) throw new Error('import produced no sketch');
  return sketch;
}

const MM = (body: string, w = 80, h = 80): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${String(w)}mm" height="${String(h)}mm" viewBox="0 0 ${String(w)} ${String(h)}">${body}</svg>`;

describe('SVG to extrude region helpers', () => {
  it('counts nested closed regions, holes, open paths, and standalone open lines from an SVG import', () => {
    const sketch = importSvgToSketch(
      MM(
        `<rect x="2" y="2" width="50" height="30" />
         <circle cx="15" cy="17" r="4" />
         <circle cx="38" cy="17" r="4" />
         <circle cx="66" cy="17" r="6" />
         <path d="M 2 42 L 20 48 L 40 42" />
         <path d="M 46 42 A 8 8 0 0 1 62 42" />
         <line x1="4" y1="60" x2="30" y2="60" />`,
      ),
    );
    const summary = summarizeSketchRegions(sketch);
    expect(summary.regionCount).toBe(2);
    expect(summary.holeCount).toBe(2);
    expect(summary.openPathCount).toBe(2);
    expect(summary.openLineCount).toBe(1);
    expect(summary.leftOutItems).toBe('2 open paths · 1 open line');
    expect(summary.leftOutLine).toBe('Left out: 2 open paths · 1 open line');
    expect(summary.regionIds).toHaveLength(2);
  });

  it('formats the Left out line for open paths only and omits it when all shapes are closed', () => {
    const openOnly = importSvgToSketch(
      MM(
        `<rect x="4" y="4" width="20" height="20" />
         <polyline points="2,30 12,35 22,30" />
         <polyline points="2,42 12,47 22,42" />
         <path d="M 2 54 A 8 8 0 0 1 18 54" />`,
      ),
    );
    const openSummary = summarizeSketchRegions(openOnly);
    expect(openSummary.regionCount).toBe(1);
    expect(openSummary.holeCount).toBe(0);
    expect(openSummary.openPathCount).toBe(3);
    expect(openSummary.openLineCount).toBe(0);
    expect(openSummary.leftOutLine).toBe('Left out: 3 open paths');

    const closedOnly = importSvgToSketch(MM(`<rect x="4" y="4" width="20" height="20" />`));
    const closedSummary = summarizeSketchRegions(closedOnly);
    expect(closedSummary.regionCount).toBe(1);
    expect(closedSummary.leftOutItems).toBe('');
    expect(closedSummary.leftOutLine).toBe('');
    expect(formatLeftOutItems(0, 0)).toBe('');
    expect(formatLeftOutLine(0, 0)).toBe('');
  });

  it('formats Extrude subtitle, counts picked regions/holes, toggles region ids, and includes Left out in report text', () => {
    expect(formatSvgExtrudeSubtitle('Sketch 1', 1, 2, 'plate.svg')).toBe(
      'Sketch 1 · 1 region (2 holes) · from plate.svg',
    );
    expect(formatSvgExtrudeSubtitle('Sketch 2', 3, 1, 'logo.svg')).toBe(
      'Sketch 2 · 3 regions (1 hole) · from logo.svg',
    );

    const sketch = importSvgToSketch(
      MM(
        `<rect x="2" y="2" width="40" height="30" />
         <circle cx="20" cy="17" r="4" />
         <circle cx="60" cy="17" r="6" />`,
      ),
    );
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    const allIds = regions.map((r) => r.outer.id);
    expect(countPickedRegionsAndHoles(regions, undefined)).toEqual({
      regionCount: 2,
      holeCount: 1,
    });
    const holedRegion = regions.find((r) => r.holes.length === 1);
    if (!holedRegion) throw new Error('expected holed region');
    const toggledOff = toggleRegionId(allIds, holedRegion.outer.id, allIds);
    expect(countPickedRegionsAndHoles(regions, toggledOff)).toEqual({
      regionCount: 1,
      holeCount: 0,
    });
    const toggledBack = toggleRegionId(toggledOff, holedRegion.outer.id, allIds);
    expect(toggledBack).toEqual(allIds);

    const reportText = formatSvgImportReportText({
      fileName: 'plate.svg',
      totalEntities: 7,
      lines: 6,
      arcs: 0,
      circles: 1,
      splines: 0,
      ellipses: 0,
      skippedItems: {},
      notRead: { stylesheetTransforms: 0, cssTransforms: 0, stylesheets: 0 },
      leftOutText: '3 open paths',
    });
    expect(reportText).toContain('Left out: 3 open paths');
  });
});
