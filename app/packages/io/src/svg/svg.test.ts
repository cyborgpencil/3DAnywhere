// @vitest-environment jsdom
import { createDocument, createDocumentStore, getSketchNode, type SketchNode } from '@3da/core';
import { ImportSafetyError, commandsForSvgImport, parseSvgMarkup, sketchToSvg } from '@3da/io';
import { detectSketchProfiles } from '@3da/sketch';
import { describe, expect, it } from 'vitest';

function ids(): () => string {
  let n = 0;
  return () => `svg-${String(++n)}`;
}

function load(markup: string): { sketch: SketchNode; skipped: number; shapes: number } {
  const store = createDocumentStore(createDocument());
  const parsed = parseSvgMarkup(markup, { sourceName: 'fixture.svg' });
  const built = commandsForSvgImport(store.getDocument(), parsed, { place: 'new-xy', ids: ids() });
  expect(store.dispatchBatch('Import SVG', built.commands)).toBe(built.imported > 0);
  const sketch = built.sketchId ? getSketchNode(store.getDocument(), built.sketchId) : undefined;
  if (!sketch) throw new Error('import produced no sketch');
  return { sketch, skipped: parsed.skipped, shapes: built.imported };
}

function pts(sketch: SketchNode, id: string): [number, number] {
  const entity = sketch.entities[id];
  if (entity?.kind !== 'point') return [NaN, NaN];
  return [entity.xMm, entity.yMm];
}

function linesOf(sketch: SketchNode): { a: [number, number]; b: [number, number] }[] {
  return Object.values(sketch.entities).flatMap((entity) =>
    entity.kind === 'line'
      ? [{ a: pts(sketch, entity.startPointId), b: pts(sketch, entity.endPointId) }]
      : [],
  );
}

function near(actual: number, expected: number, tol = 1e-6): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol);
}

function hasLine(
  sketch: SketchNode,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  tol = 1e-6,
): void {
  const hit = linesOf(sketch).some((line) => {
    const forward =
      Math.abs(line.a[0] - x1) <= tol &&
      Math.abs(line.a[1] - y1) <= tol &&
      Math.abs(line.b[0] - x2) <= tol &&
      Math.abs(line.b[1] - y2) <= tol;
    const back =
      Math.abs(line.b[0] - x1) <= tol &&
      Math.abs(line.b[1] - y1) <= tol &&
      Math.abs(line.a[0] - x2) <= tol &&
      Math.abs(line.a[1] - y2) <= tol;
    return forward || back;
  });
  expect(hit).toBe(true);
}

const MM = (body: string, w = 40, h = 40): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${String(w)}mm" height="${String(h)}mm" viewBox="0 0 ${String(w)} ${String(h)}">${body}</svg>`;

describe('svg import and export', () => {
  it('parses each element, transforms, units, and path arcs, then round-trips', () => {
    const cases: [string, () => void][] = [
      [
        'rect',
        () => {
          const { sketch, shapes } = load(MM('<rect width="30" height="20"/>', 30, 20));
          expect(shapes).toBe(1);
          hasLine(sketch, 0, 0, 30, 0);
          hasLine(sketch, 30, 0, 30, -20);
          hasLine(sketch, 30, -20, 0, -20);
          hasLine(sketch, 0, -20, 0, 0);
          expect(detectSketchProfiles(sketch).profiles.length).toBe(1);
        },
      ],
      [
        'rounded rect',
        () => {
          const { sketch } = load(MM('<rect width="20" height="10" rx="2" ry="2"/>'));
          expect(Object.values(sketch.entities).some((entity) => entity.kind === 'arc')).toBe(true);
          expect(detectSketchProfiles(sketch).profiles.length).toBe(1);
        },
      ],
      [
        'circle',
        () => {
          const { sketch } = load(MM('<circle cx="10" cy="4" r="3"/>'));
          const circle = Object.values(sketch.entities).find((entity) => entity.kind === 'circle');
          expect(circle?.kind).toBe('circle');
          if (circle?.kind !== 'circle') return;
          near(circle.diameterMm, 6);
          const center = pts(sketch, circle.centerPointId);
          near(center[0], 10);
          near(center[1], -4);
        },
      ],
      [
        'ellipse',
        () => {
          const { sketch } = load(MM('<ellipse cx="10" cy="10" rx="8" ry="3"/>'));
          const xs = linesOf(sketch).flatMap((line) => [line.a[0], line.b[0]]);
          const ys = linesOf(sketch).flatMap((line) => [line.a[1], line.b[1]]);
          near(Math.max(...xs) - Math.min(...xs), 16, 0.2);
          near(Math.max(...ys) - Math.min(...ys), 6, 0.2);
          expect(detectSketchProfiles(sketch).profiles.length).toBe(1);
        },
      ],
      [
        'line',
        () => {
          const { sketch } = load(MM('<line x1="1" y1="2" x2="9" y2="2"/>'));
          hasLine(sketch, 1, -2, 9, -2);
        },
      ],
      [
        'polyline',
        () => {
          const { sketch } = load(MM('<polyline points="0,0 10,0 10,5"/>'));
          expect(linesOf(sketch)).toHaveLength(2);
          hasLine(sketch, 0, 0, 10, 0);
          hasLine(sketch, 10, 0, 10, -5);
        },
      ],
      [
        'polygon',
        () => {
          const { sketch } = load(MM('<polygon points="0,0 10,0 10,8 0,8"/>'));
          expect(detectSketchProfiles(sketch).profiles.length).toBe(1);
        },
      ],
      [
        'path lines',
        () => {
          const { sketch } = load(MM('<path d="M 0 0 H 10 V 4 h -10 Z"/>'));
          expect(detectSketchProfiles(sketch).profiles.length).toBe(1);
          hasLine(sketch, 0, 0, 10, 0);
          hasLine(sketch, 10, 0, 10, -4);
        },
      ],
      [
        'relative path',
        () => {
          const { sketch } = load(MM('<path d="m 2 3 l 6 0 l 0 4 z"/>'));
          hasLine(sketch, 2, -3, 8, -3);
          expect(detectSketchProfiles(sketch).profiles.length).toBe(1);
        },
      ],
      [
        'smooth curves',
        () => {
          const { sketch, shapes } = load(
            MM('<path d="M 0 0 C 1 2 3 2 4 0 S 7 -2 8 0 Q 9 2 10 0 T 14 0"/>'),
          );
          expect(shapes).toBe(1);
          expect(linesOf(sketch).length).toBeGreaterThan(0);
        },
      ],
      [
        'path arc',
        () => {
          const { sketch } = load(MM('<path d="M 10 0 A 10 10 0 0 1 0 10"/>', 20, 20));
          const arc = Object.values(sketch.entities).find((entity) => entity.kind === 'arc');
          expect(arc?.kind).toBe('arc');
          if (arc?.kind !== 'arc') return;
          const start = pts(sketch, arc.startPointId);
          const end = pts(sketch, arc.endPointId);
          near(start[0], 10, 0.05);
          near(start[1], 0, 0.05);
          near(end[0], 0, 0.05);
          near(end[1], -10, 0.05);
        },
      ],
      [
        'transforms',
        () => {
          const translated = load(
            MM('<g transform="translate(5 1)"><line x1="0" y1="0" x2="4" y2="0"/></g>'),
          );
          hasLine(translated.sketch, 5, -1, 9, -1);
          const scaled = load(
            MM('<g transform="scale(2)"><line x1="0" y1="0" x2="3" y2="0"/></g>'),
          );
          hasLine(scaled.sketch, 0, 0, 6, 0);
          const rotated = load(
            MM('<g transform="rotate(90)"><line x1="10" y1="0" x2="20" y2="0"/></g>'),
          );
          hasLine(rotated.sketch, 0, -10, 0, -20, 1e-5);
          const matrix = load(
            MM('<g transform="matrix(1 0 0 1 5 3)"><line x1="0" y1="0" x2="2" y2="0"/></g>'),
          );
          hasLine(matrix.sketch, 5, -3, 7, -3);
          const nested = load(
            MM(
              '<g transform="translate(4 0)"><g transform="translate(3 2)"><line x1="0" y1="0" x2="1" y2="0"/></g></g>',
            ),
          );
          hasLine(nested.sketch, 7, -2, 8, -2);
        },
      ],
      [
        'units',
        () => {
          const px = load(
            '<svg width="96px" height="96px" viewBox="0 0 96 96"><line x1="0" y1="0" x2="96" y2="0"/></svg>',
          );
          hasLine(px.sketch, 0, 0, 25.4, 0, 1e-6);
          const cm = load(
            '<svg width="1cm" height="1cm" viewBox="0 0 10 10"><line x1="0" y1="0" x2="10" y2="0"/></svg>',
          );
          hasLine(cm.sketch, 0, 0, 10, 0, 1e-6);
          const inch = load(
            '<svg width="1in" height="1in" viewBox="0 0 1 1"><line x1="0" y1="0" x2="1" y2="0"/></svg>',
          );
          hasLine(inch.sketch, 0, 0, 25.4, 0, 1e-6);
          const pt = load(
            '<svg width="72pt" height="72pt" viewBox="0 0 72 72"><line x1="0" y1="0" x2="72" y2="0"/></svg>',
          );
          hasLine(pt.sketch, 0, 0, 25.4, 0, 1e-4);
          const bare = load(
            '<svg width="30mm" height="10mm"><line x1="0" y1="0" x2="96" y2="0"/></svg>',
          );
          hasLine(bare.sketch, 0, 0, 25.4, 0, 1e-6);
        },
      ],
      [
        'skipped text',
        () => {
          const { shapes, skipped } = load(
            MM('<text>Hi</text><image href="a.png"/><rect width="4" height="4"/>'),
          );
          expect(shapes).toBe(1);
          expect(skipped).toBe(2);
        },
      ],
      [
        'joined ends',
        () => {
          const { sketch } = load(
            MM(
              '<line x1="0" y1="0" x2="10" y2="0"/><line x1="10.005" y1="0" x2="10" y2="6"/><line x1="10" y1="6" x2="0" y2="6"/><line x1="0" y1="6" x2="0" y2="0"/>',
            ),
          );
          expect(detectSketchProfiles(sketch).profiles.length).toBe(1);
        },
      ],
      [
        'round trip',
        () => {
          const { sketch } = load(
            MM(
              '<rect width="12" height="5"/><circle cx="20" cy="4" r="2"/><path d="M 0 10 A 6 6 0 0 1 6 16"/>',
            ),
          );
          const again = load(sketchToSvg(sketch));
          expect(linesOf(again.sketch).length).toBe(linesOf(sketch).length);
          const circle = Object.values(again.sketch.entities).find(
            (entity) => entity.kind === 'circle',
          );
          expect(circle?.kind).toBe('circle');
          if (circle?.kind === 'circle') near(circle.diameterMm, 4, 1e-4);
          expect(Object.values(again.sketch.entities).some((entity) => entity.kind === 'arc')).toBe(
            true,
          );
          expect(detectSketchProfiles(again.sketch).profiles.length).toBeGreaterThanOrEqual(1);
        },
      ],
      [
        'reference skipped on export',
        () => {
          const { sketch } = load(MM('<rect width="12" height="5"/>'));
          const withRef: SketchNode = {
            ...sketch,
            entities: {
              ...sketch.entities,
              rp0: {
                id: 'rp0',
                kind: 'point',
                xMm: 0,
                yMm: 0,
                construction: false,
                reference: true,
              },
              rp1: {
                id: 'rp1',
                kind: 'point',
                xMm: 99,
                yMm: 0,
                construction: false,
                reference: true,
              },
              rl0: {
                id: 'rl0',
                kind: 'line',
                startPointId: 'rp0',
                endPointId: 'rp1',
                construction: false,
                reference: true,
              },
            },
          };
          const exportedOmit = sketchToSvg(withRef, { construction: 'omit' });
          const exportedDashed = sketchToSvg(withRef, { construction: 'dashed' });
          expect(exportedOmit).not.toContain('99');
          expect(exportedDashed).not.toContain('99');
        },
      ],
      [
        'doctype rejected',
        () => {
          expect(() => parseSvgMarkup('<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>')).toThrow(
            ImportSafetyError,
          );
        },
      ],
    ];

    for (const [name, run] of cases) {
      try {
        run();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`${name}: ${message}`, { cause: error });
      }
    }
  });
});
