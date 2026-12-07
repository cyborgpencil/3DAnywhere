// @vitest-environment jsdom
import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getSketchNode,
  setNodeVisibilityCommand,
  type SketchEntity,
  type SketchNode,
} from '@3da/core';
import {
  commandsForSvgImport,
  DEFAULT_SVG_STROKE_WIDTH_MM,
  defaultExportScope,
  exportableSelectedEntityIds,
  getVisibleSketches,
  parseSvgMarkup,
  resolveExportTargets,
  sketchesToSvg,
  sketchToSvg,
  svgFileName,
} from '@3da/io';
import { describe, expect, it } from 'vitest';

function makeIds(): () => string {
  let n = 0;
  return () => `t-${String(++n)}`;
}

function parseSvg(markup: string): Element {
  return new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
}

function byTag(root: Element, tag: string): Element[] {
  return Array.from(root.getElementsByTagName(tag));
}

function directGroups(root: Element): Element[] {
  return Array.from(root.children).filter((el) => el.localName === 'g');
}

function createDocWithSketches(): {
  store: ReturnType<typeof createDocumentStore>;
  sketch1Id: string;
  sketch2Id: string;
} {
  const ids = makeIds();
  const store = createDocumentStore(createDocument({ name: 'Bracket', idGenerator: ids }));
  const xyId = findBasePlaneId(store.getDocument(), 'XY');
  if (!xyId) throw new Error('missing XY');
  const sketch1Id = ids();
  const sketch2Id = ids();
  store.dispatchBatch('Setup sketches', [
    createSketchCommand({ id: sketch1Id, name: 'Sketch 1', planeId: xyId, activate: true }),
    createSketchCommand({ id: sketch2Id, name: 'Sketch 2', planeId: xyId, activate: false }),
  ]);
  return { store, sketch1Id, sketch2Id };
}

function addPoint(id: string, xMm: number, yMm: number, reference = false): SketchEntity {
  return {
    id,
    kind: 'point',
    xMm,
    yMm,
    construction: false,
    ...(reference ? { reference: true } : {}),
  };
}

function countKinds(sketch: SketchNode): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point' || entity.reference === true || entity.construction) continue;
    counts[entity.kind] = (counts[entity.kind] ?? 0) + 1;
  }
  return counts;
}

describe('wider svg export', () => {
  it('writes Native circles, SVG arcs, and cubic Bezier splines vs Polylines flattening', () => {
    const { store, sketch1Id } = createDocWithSketches();
    store.dispatchBatch('Add shapes', [
      addSketchEntityCommand(sketch1Id, addPoint('p1', 0, 0)),
      addSketchEntityCommand(sketch1Id, addPoint('p2', 10, 0)),
      addSketchEntityCommand(sketch1Id, {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, addPoint('cp', 20, 10)),
      addSketchEntityCommand(sketch1Id, {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'cp',
        diameterMm: 10,
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, addPoint('as', 30, 0)),
      addSketchEntityCommand(sketch1Id, addPoint('am', 35, 5)),
      addSketchEntityCommand(sketch1Id, addPoint('ae', 40, 0)),
      addSketchEntityCommand(sketch1Id, {
        id: 'a1',
        kind: 'arc',
        startPointId: 'as',
        midPointId: 'am',
        endPointId: 'ae',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, addPoint('sp0', 0, 20)),
      addSketchEntityCommand(sketch1Id, addPoint('sp1', 10, 30)),
      addSketchEntityCommand(sketch1Id, addPoint('sp2', 20, 20)),
      addSketchEntityCommand(sketch1Id, addPoint('sp3', 30, 30)),
      addSketchEntityCommand(sketch1Id, {
        id: 's1',
        kind: 'spline',
        controlPointIds: ['sp0', 'sp1', 'sp2', 'sp3'],
        construction: false,
      }),
    ]);

    const sketch = getSketchNode(store.getDocument(), sketch1Id);
    expect(sketch).toBeDefined();
    if (!sketch) return;

    const nativeRoot = parseSvg(sketchToSvg(sketch, { curves: 'native' }));
    expect(byTag(nativeRoot, 'line').length).toBe(1);
    expect(byTag(nativeRoot, 'circle').length).toBe(1);
    const paths = byTag(nativeRoot, 'path').map((el) => el.getAttribute('d') ?? '');
    expect(paths.some((d) => d.includes(' A '))).toBe(true);
    expect(paths.some((d) => d.includes(' C '))).toBe(true);
    const splinePath = paths.find((d) => d.includes(' C ')) ?? '';
    expect(splinePath).toContain('M 0 -20');
    expect(splinePath).toContain('10 -30');
    expect(splinePath).toContain('20 -20');
    expect(splinePath).toContain('30 -30');

    const polyRoot = parseSvg(sketchToSvg(sketch, { curves: 'polylines' }));
    expect(byTag(polyRoot, 'circle').length).toBe(0);
    expect(byTag(polyRoot, 'path').length).toBe(0);
    expect(byTag(polyRoot, 'polyline').length).toBe(3);
  });

  it('handles construction modes Omit, Dashed, and Own layer', () => {
    const { store, sketch1Id } = createDocWithSketches();
    store.dispatchBatch('Add solid and construction', [
      addSketchEntityCommand(sketch1Id, addPoint('p1', 0, 0)),
      addSketchEntityCommand(sketch1Id, addPoint('p2', 10, 0)),
      addSketchEntityCommand(sketch1Id, {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, addPoint('c1', 0, 5)),
      addSketchEntityCommand(sketch1Id, addPoint('c2', 50, 5)),
      addSketchEntityCommand(sketch1Id, {
        id: 'cl1',
        kind: 'line',
        startPointId: 'c1',
        endPointId: 'c2',
        construction: true,
      }),
    ]);

    const sketch = getSketchNode(store.getDocument(), sketch1Id);
    if (!sketch) throw new Error('missing sketch');

    const omitRoot = parseSvg(sketchToSvg(sketch, { construction: 'omit' }));
    expect(byTag(omitRoot, 'line').length).toBe(1);
    expect(omitRoot.getAttribute('viewBox')).toBe('-2 -2 14 4');

    const dashedRoot = parseSvg(sketchToSvg(sketch, { construction: 'dashed' }));
    expect(byTag(dashedRoot, 'line').length).toBe(2);
    const dashedGroup = byTag(dashedRoot, 'g').find((g) => g.hasAttribute('stroke-dasharray'));
    expect(dashedGroup).toBeDefined();
    expect(dashedGroup?.getAttribute('display')).toBeNull();
    expect(dashedRoot.getAttribute('viewBox')).toBe('-2 -7 54 9');

    const layerRoot = parseSvg(sketchToSvg(sketch, { construction: 'layer' }));
    expect(byTag(layerRoot, 'line').length).toBe(2);
    const layerGroup = byTag(layerRoot, 'g').find((g) => g.getAttribute('id') === 'construction');
    expect(layerGroup).toBeDefined();
    expect(layerGroup?.getAttribute('display')).toBe('none');
    if (layerGroup) expect(byTag(layerGroup, 'line').length).toBe(1);
    expect(layerRoot.getAttribute('viewBox')).toBe('-2 -7 54 9');
  });

  it('exports One group per sketch vs Flat, preserves own 2D sketch coords, and defaults What', () => {
    const { store, sketch1Id, sketch2Id } = createDocWithSketches();
    expect(defaultExportScope(store.getDocument(), null)).toBe('visible');

    const ids = makeIds();
    const facePlaneId = ids();
    store.dispatchBatch('Populate two sketches + face plane', [
      addSketchEntityCommand(sketch1Id, addPoint('p1', 0, 0)),
      addSketchEntityCommand(sketch1Id, addPoint('p2', 20, 0)),
      addSketchEntityCommand(sketch1Id, {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      }),
      createCommand('add-face-plane', 'Add face plane', (draft) => {
        draft.nodes[facePlaneId] = {
          id: facePlaneId,
          kind: 'plane',
          name: 'Face plane',
          parentId: draft.activeComponentId,
          visible: true,
          locked: true,
          originMm: { x: 100, y: 200, z: 300 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
          source: { kind: 'offset', referencePlaneId: facePlaneId, offsetMm: 10 },
        };
        const s2 = draft.nodes[sketch2Id];
        if (s2?.kind === 'sketch') {
          s2.name = 'Sketch 1';
          s2.planeId = facePlaneId;
        }
      }),
      addSketchEntityCommand(sketch2Id, addPoint('c1', 5, 5)),
      addSketchEntityCommand(sketch2Id, {
        id: 'cir1',
        kind: 'circle',
        centerPointId: 'c1',
        diameterMm: 8,
        construction: false,
      }),
    ]);

    const visible = getVisibleSketches(store.getDocument());
    expect(visible.map((s) => s.id)).toEqual([sketch1Id, sketch2Id]);

    const groupedRoot = parseSvg(
      sketchesToSvg(visible, { layers: 'per-sketch', curves: 'native' }),
    );
    const groups = directGroups(groupedRoot);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.getAttribute('id')).toBe('Sketch-1');
    expect(groups[0]?.getAttribute('data-name')).toBe('Sketch 1');
    expect(groups[1]?.getAttribute('id')).toBe('Sketch-1-2');
    const secondCircles = groups[1] ? byTag(groups[1], 'circle') : [];
    expect(secondCircles[0]?.getAttribute('cx')).toBe('5');
    expect(secondCircles[0]?.getAttribute('cy')).toBe('-5');

    const flatRoot = parseSvg(sketchesToSvg(visible, { layers: 'flat', curves: 'native' }));
    expect(directGroups(flatRoot)).toHaveLength(0);
    expect(byTag(flatRoot, 'line')).toHaveLength(1);
    expect(byTag(flatRoot, 'circle')).toHaveLength(1);

    // Hiding Sketch 2 leaves 1 visible sketch -> defaultExportScope returns 'active'.
    store.dispatch(setNodeVisibilityCommand(sketch2Id, false));
    expect(getVisibleSketches(store.getDocument()).map((s) => s.id)).toEqual([sketch1Id]);
    expect(defaultExportScope(store.getDocument(), null)).toBe('active');
  });

  it('supports Selection scope, stroke width, units, and skips reference/dimension/constraint entities', () => {
    const { store, sketch1Id } = createDocWithSketches();
    store.dispatchBatch('Add entities with reference, dimension, and constraint', [
      addSketchEntityCommand(sketch1Id, addPoint('p1', 0, 0)),
      addSketchEntityCommand(sketch1Id, addPoint('p2', 25.4, 0)),
      addSketchEntityCommand(sketch1Id, {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, addPoint('p3', 0, 25.4)),
      addSketchEntityCommand(sketch1Id, {
        id: 'l2',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p3',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, addPoint('rp1', 0, 0, true)),
      addSketchEntityCommand(sketch1Id, addPoint('rp2', 99, 99, true)),
      addSketchEntityCommand(sketch1Id, {
        id: 'rl1',
        kind: 'line',
        startPointId: 'rp1',
        endPointId: 'rp2',
        construction: false,
        reference: true,
      }),
      addSketchDimensionCommand(sketch1Id, {
        id: 'd1',
        kind: 'length',
        entityIds: ['l1'],
        value: 25.4,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 4 },
      }),
      addSketchConstraintCommand(sketch1Id, {
        id: 'con1',
        kind: 'horizontal',
        entityIds: ['l1'],
      }),
    ]);

    const sketch = getSketchNode(store.getDocument(), sketch1Id);
    if (!sketch) throw new Error('missing sketch');

    const eligible = exportableSelectedEntityIds(sketch, ['p1', 'l1', 'rl1']);
    expect(eligible).toEqual(['l1']);

    const selTargets = resolveExportTargets(store.getDocument(), {
      scope: 'selection',
      selectedNodeId: null,
      selectedEntityIds: ['l1', 'rl1'],
      construction: 'omit',
    });
    expect(selTargets.sketchCount).toBe(1);
    expect(selTargets.entityCount).toBe(1);

    const inchSvg = sketchesToSvg(selTargets.sketches, {
      unit: 'in',
      strokeWidthMm: DEFAULT_SVG_STROKE_WIDTH_MM,
      entityIds: selTargets.entityIds,
    });
    const inchRoot = parseSvg(inchSvg);
    expect(byTag(inchRoot, 'line').length).toBe(1);
    expect(inchRoot.getAttribute('width')).toContain('in');
    expect(Number(inchRoot.getAttribute('stroke-width'))).toBeCloseTo(0.25 / 25.4, 5);
    expect(inchSvg).not.toContain('99');
    expect(inchSvg).not.toContain('horizontal');
    expect(inchSvg).not.toContain('d1');

    const pxRoot = parseSvg(sketchesToSvg([sketch], { unit: 'px', strokeWidthMm: 0.5 }));
    expect(pxRoot.getAttribute('width')).toContain('px');
    expect(Number(pxRoot.getAttribute('stroke-width'))).toBeCloseTo(0.5 / (25.4 / 96), 5);
  });

  it('round-trips Native exported sketches (including hidden construction layer and multi-sketch groups)', () => {
    const { store, sketch1Id, sketch2Id } = createDocWithSketches();
    store.dispatchBatch('Add geometry', [
      addSketchEntityCommand(sketch1Id, addPoint('a', 0, 0)),
      addSketchEntityCommand(sketch1Id, addPoint('b', 20, 0)),
      addSketchEntityCommand(sketch1Id, addPoint('c', 20, 10)),
      addSketchEntityCommand(sketch1Id, addPoint('d', 0, 10)),
      addSketchEntityCommand(sketch1Id, {
        id: 'l1',
        kind: 'line',
        startPointId: 'a',
        endPointId: 'b',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, {
        id: 'l2',
        kind: 'line',
        startPointId: 'b',
        endPointId: 'c',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, {
        id: 'l3',
        kind: 'line',
        startPointId: 'c',
        endPointId: 'd',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, {
        id: 'l4',
        kind: 'line',
        startPointId: 'd',
        endPointId: 'a',
        construction: false,
      }),
      addSketchEntityCommand(sketch1Id, {
        id: 'cl',
        kind: 'line',
        startPointId: 'a',
        endPointId: 'c',
        construction: true,
      }),
      addSketchEntityCommand(sketch2Id, addPoint('cc', 35, 5)),
      addSketchEntityCommand(sketch2Id, {
        id: 'cir',
        kind: 'circle',
        centerPointId: 'cc',
        diameterMm: 6,
        construction: false,
      }),
      addSketchEntityCommand(sketch2Id, addPoint('as', 50, 0)),
      addSketchEntityCommand(sketch2Id, addPoint('am', 55, 5)),
      addSketchEntityCommand(sketch2Id, addPoint('ae', 60, 0)),
      addSketchEntityCommand(sketch2Id, {
        id: 'arc',
        kind: 'arc',
        startPointId: 'as',
        midPointId: 'am',
        endPointId: 'ae',
        construction: false,
      }),
    ]);

    const visible = getVisibleSketches(store.getDocument());
    const exported = sketchesToSvg(visible, {
      curves: 'native',
      construction: 'layer',
      layers: 'per-sketch',
    });

    const parsed = parseSvgMarkup(exported, { sourceName: 'roundtrip.svg' });
    const reStore = createDocumentStore(createDocument());
    const built = commandsForSvgImport(reStore.getDocument(), parsed, {
      place: 'new-xy',
      ids: makeIds(),
    });
    expect(reStore.dispatchBatch('Re-import', built.commands)).toBe(true);
    const reSketch = built.sketchId ? getSketchNode(reStore.getDocument(), built.sketchId) : null;
    expect(reSketch).not.toBeNull();
    if (!reSketch) return;

    expect(countKinds(reSketch)).toEqual({ line: 4, circle: 1, arc: 1 });
  });

  it('derives clean .svg default filenames without doubling .3da or .svg', () => {
    expect(svgFileName('Untitled.3da')).toBe('untitled.svg');
    expect(svgFileName('My Bracket.3da')).toBe('my-bracket.svg');
    expect(svgFileName('')).toBe('bracket.svg');
    expect(svgFileName('plate.svg')).toBe('plate.svg');
  });

  it('exports rotated SketchEllipseEntity as native <ellipse> or polyline and round-trips', () => {
    const { store, sketch1Id } = createDocWithSketches();
    store.dispatchBatch('Add ellipse', [
      addSketchEntityCommand(sketch1Id, addPoint('ec', 30, 10)),
      addSketchEntityCommand(sketch1Id, {
        id: 'el1',
        kind: 'ellipse',
        centerPointId: 'ec',
        majorRadiusMm: 30,
        minorRadiusMm: 16,
        angleDeg: 20,
        construction: false,
      }),
    ]);

    const sk = getSketchNode(store.getDocument(), sketch1Id);
    if (!sk) throw new Error('missing sketch');

    const nativeSvg = sketchToSvg(sk, { curves: 'native', construction: 'dashed' });
    const nativeEl = byTag(parseSvg(nativeSvg), 'ellipse')[0];
    expect(nativeEl?.getAttribute('cx')).toBe('30');
    expect(nativeEl?.getAttribute('cy')).toBe('-10');
    expect(nativeEl?.getAttribute('rx')).toBe('30');
    expect(nativeEl?.getAttribute('ry')).toBe('16');
    expect(nativeEl?.getAttribute('transform')).toBe('rotate(-20 30 -10)');

    const polySvg = sketchToSvg(sk, { curves: 'polylines', construction: 'dashed' });
    expect(byTag(parseSvg(polySvg), 'ellipse')).toHaveLength(0);
    expect(byTag(parseSvg(polySvg), 'polyline')).toHaveLength(1);

    const parsed = parseSvgMarkup(nativeSvg, {
      sourceName: 'ellipse.svg',
      curves: 'auto',
      ellipses: 'ellipse',
    });
    const reStore = createDocumentStore(createDocument());
    const built = commandsForSvgImport(reStore.getDocument(), parsed, {
      place: 'new-xy',
      ids: makeIds(),
    });
    expect(built.counts.ellipses).toBe(1);
    expect(reStore.dispatchBatch('Re-import ellipse', built.commands)).toBe(true);
    const reSk = built.sketchId ? getSketchNode(reStore.getDocument(), built.sketchId) : null;
    const imp = Object.values(reSk?.entities ?? {}).find((e) => e.kind === 'ellipse');
    expect(imp).toMatchObject({
      kind: 'ellipse',
      majorRadiusMm: 30,
      minorRadiusMm: 16,
    });
    if (imp?.kind === 'ellipse') {
      expect(imp.angleDeg).toBeCloseTo(20, 4);
    }
  });
});
