import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  type ApplyParametricObjectInput,
} from '@3da/core';
import {
  addComponent,
  addFolder,
  boolGroupRowId,
  buildOutlinerRows,
  collectDefaultCollapsedComboIds,
  collectOutlinerParentMap,
  featureBodyRowId,
  paramBodyRowId,
  paramGroupRowId,
  resolveBooleanCombos,
  resolveParametricBodySlots,
  resolveUnrepresentedComponentBodies,
  solidBodyRowId,
} from './index';

function makeEnclosurePlan(compId: string): ApplyParametricObjectInput {
  return {
    instanceId: 'inst-enc',
    definitionId: 'parametric-enclosure',
    name: 'Parametric Enclosure',
    componentId: compId,
    values: { W: 300, D: 200, H: 250, t: 18 },
    updatedAt: 1000,
    planes: [{ id: 'pl-enc-top', name: 'Enclosure Top', offsetMm: 232 }],
    sketches: [
      {
        id: 'sk-enc-bot',
        name: 'Bottom Sketch',
        planeId: null,
        rects: [{ x: 0, y: 0, w: 300, h: 200 }],
      },
      {
        id: 'sk-enc-top',
        name: 'Top Sketch',
        planeId: 'pl-enc-top',
        rects: [{ x: 0, y: 0, w: 300, h: 200 }],
      },
    ],
    features: [
      { id: 'f-bot', name: 'Bottom Panel', op: 'new', sketchId: 'sk-enc-bot', distanceMm: 18 },
      {
        id: 'f-bot-cut',
        name: 'Bottom Fan Cutout',
        op: 'cut',
        sketchId: 'sk-enc-bot',
        distanceMm: 18,
        targetFeatureId: 'f-bot',
      },
      { id: 'f-top', name: 'Top Panel', op: 'new', sketchId: 'sk-enc-top', distanceMm: 18 },
    ],
  };
}

function makeRuggedBoxPlan(compId: string): ApplyParametricObjectInput {
  return {
    instanceId: 'inst-box',
    definitionId: 'rugged-box',
    name: 'Rugged Storage Box',
    componentId: compId,
    values: { W: 160, D: 110, H: 60 },
    updatedAt: 2000,
    planes: [{ id: 'pl-box-lip', name: 'Box Lip', offsetMm: 45 }],
    sketches: [
      {
        id: 'sk-box-base',
        name: 'Box Base',
        planeId: null,
        rects: [{ x: 0, y: 0, w: 160, h: 110 }],
      },
      {
        id: 'sk-box-rim',
        name: 'Box Rim',
        planeId: 'pl-box-lip',
        rects: [{ x: 4, y: 4, w: 152, h: 102 }],
      },
    ],
    features: [
      { id: 'f-case', name: 'Case Shell', op: 'new', sketchId: 'sk-box-base', distanceMm: 45 },
      {
        id: 'f-rim',
        name: 'Case Rim',
        op: 'add',
        sketchId: 'sk-box-rim',
        distanceMm: 4,
        targetFeatureId: 'f-case',
      },
      {
        id: 'f-pocket',
        name: 'Case Cavity',
        op: 'cut',
        sketchId: 'sk-box-rim',
        distanceMm: 35,
        targetFeatureId: 'f-case',
      },
    ],
  };
}

function makeLBracketPlan(compId: string): ApplyParametricObjectInput {
  return {
    instanceId: 'inst-brk',
    definitionId: 'l-bracket',
    name: 'L-Bracket',
    componentId: compId,
    values: { legA: 50, legB: 50, width: 25 },
    updatedAt: 3000,
    planes: [],
    sketches: [
      {
        id: 'sk-brk',
        name: 'Bracket Profile',
        planeId: null,
        rects: [{ x: 0, y: 0, w: 50, h: 5 }],
      },
    ],
    features: [
      { id: 'f-brk', name: 'L-Bracket Body', op: 'new', sketchId: 'sk-brk', distanceMm: 25 },
    ],
  };
}

describe('parametricTree & combo outliner hierarchy', () => {
  it('resolves multi-body, join+cut, and single-body parametric slots without BodyNodes', () => {
    const store = createDocumentStore(createDocument({ name: 'SlotsTest' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatch(applyParametricObjectCommand(makeEnclosurePlan(compId)));
    store.dispatch(applyParametricObjectCommand(makeRuggedBoxPlan(compId)));
    store.dispatch(applyParametricObjectCommand(makeLBracketPlan(compId)));
    const doc = store.getDocument();

    const [encInst, boxInst, brkInst] = doc.parametricObjects ?? [];
    expect(encInst && boxInst && brkInst).toBeTruthy();
    if (!encInst || !boxInst || !brkInst) return;

    const encSlots = resolveParametricBodySlots(doc, encInst);
    expect(encSlots).toHaveLength(2);
    expect(encSlots[0]).toMatchObject({
      rowId: paramBodyRowId('inst-enc', 'f-bot'),
      name: 'Bottom Panel',
      currentFeatureId: 'f-bot-cut',
      featureIds: ['f-bot', 'f-bot-cut'],
      bodyNodeId: null,
    });
    expect(encSlots[1]).toMatchObject({
      rowId: paramBodyRowId('inst-enc', 'f-top'),
      name: 'Top Panel',
      currentFeatureId: 'f-top',
    });

    const boxSlots = resolveParametricBodySlots(doc, boxInst);
    expect(boxSlots).toHaveLength(1);
    expect(boxSlots[0]?.featureIds).toEqual(['f-case', 'f-rim', 'f-pocket']);
    expect(boxSlots[0]?.currentFeatureId).toBe('f-pocket');

    const brkSlots = resolveParametricBodySlots(doc, brkInst);
    expect(brkSlots).toHaveLength(1);
    expect(brkSlots[0]?.rowId).toBe(paramBodyRowId('inst-brk', 'f-brk'));
  });

  it('nests parametric bodies/sketches/planes and boolean combos collapsed by default', () => {
    const store = createDocumentStore(createDocument({ name: 'ComboTest' }));
    let seq = 10;
    const nextId = () => `id-${String(++seq)}`;
    const compId = store.getDocument().activeComponentId;

    store.dispatch(applyParametricObjectCommand(makeEnclosurePlan(compId)));
    store.dispatchBatch('Add boolean bodies', [
      addNodeCommand({
        id: 'b-1',
        kind: 'body',
        name: 'Plate 1',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-1',
      }),
      addNodeCommand({
        id: 'b-2',
        kind: 'body',
        name: 'Boss 2',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-2',
      }),
      addFeatureCommand(compId, {
        id: 'bool-1',
        kind: 'boolean',
        name: 'Boolean 1',
        suppressed: false,
        operation: 'union',
        targetBodyId: 'ex-1',
        toolBodyIds: ['ex-2'],
        keepTools: false,
      }),
    ]);

    const folderId = addFolder(store, compId, nextId);
    store.dispatch(
      addNodeCommand({
        id: 'pt-in-folder',
        kind: 'point',
        name: 'Point In Folder',
        parentId: folderId,
        visible: true,
        locked: false,
        positionMm: { x: 0, y: 0, z: 0 },
      }),
    );
    const subCompId = addComponent(store, compId, nextId, {
      name: 'SubAsm',
      parentId: compId,
      activate: false,
    });

    const doc = store.getDocument();
    const combos = resolveBooleanCombos(doc, compId);
    expect(combos).toHaveLength(1);
    expect(combos[0]?.childBodyNodeIds).toEqual(['b-1', 'b-2']);

    const defaults = collectDefaultCollapsedComboIds(doc);
    expect(defaults.has(paramGroupRowId('inst-enc'))).toBe(true);
    expect(defaults.has(boolGroupRowId('bool-1'))).toBe(true);
    expect(defaults.has(folderId)).toBe(true);
    expect(defaults.has(subCompId)).toBe(true);
    expect(defaults.has(doc.rootAssemblyId)).toBe(false);
    expect(defaults.has(doc.activeComponentId)).toBe(false);

    // Collapsed view hides parametric & boolean children while keeping root/active component open.
    const collapsedRows = buildOutlinerRows(doc, '', undefined, 'all', defaults);
    expect(collapsedRows.find((r) => r.id === paramGroupRowId('inst-enc'))).toMatchObject({
      kind: 'parametric',
      hasChildren: true,
      collapsed: true,
    });
    expect(collapsedRows.find((r) => r.id === boolGroupRowId('bool-1'))).toMatchObject({
      kind: 'body',
      hasChildren: true,
      collapsed: true,
      booleanFeatureId: 'bool-1',
    });
    expect(collapsedRows.some((r) => r.id === 'sk-enc-bot')).toBe(false);
    expect(collapsedRows.some((r) => r.id === 'b-1')).toBe(false);

    // Expanding parametric & boolean combos reveals child bodies/sketches/planes.
    const expandedRows = buildOutlinerRows(doc, '', undefined, 'all', new Set());
    expect(expandedRows.some((r) => r.id === paramBodyRowId('inst-enc', 'f-bot'))).toBe(true);
    expect(expandedRows.some((r) => r.id === 'sk-enc-bot')).toBe(true);
    expect(expandedRows.some((r) => r.id === 'pl-enc-top')).toBe(true);
    expect(
      expandedRows.some((r) => r.id === 'b-1' && r.parentId === boolGroupRowId('bool-1')),
    ).toBe(true);

    // Bodies filter includes parametric & boolean rows; search auto-expands into children.
    const bodyFilterRows = buildOutlinerRows(doc, '', undefined, 'bodies', defaults);
    expect(bodyFilterRows.some((r) => r.id === paramGroupRowId('inst-enc'))).toBe(true);
    expect(bodyFilterRows.some((r) => r.id === boolGroupRowId('bool-1'))).toBe(true);

    const searchRows = buildOutlinerRows(doc, 'Bottom Panel', undefined, 'all', defaults);
    expect(searchRows.some((r) => r.id === paramBodyRowId('inst-enc', 'f-bot'))).toBe(true);
    expect(searchRows.some((r) => r.id === paramGroupRowId('inst-enc'))).toBe(true);

    const parentMap = collectOutlinerParentMap(doc);
    expect(parentMap.get(paramBodyRowId('inst-enc', 'f-bot'))).toBe(paramGroupRowId('inst-enc'));
    expect(parentMap.get('b-2')).toBe(boolGroupRowId('bool-1'));
  });

  it('reconciles body features and live viewport solids missing BodyNodes under All and Bodies', () => {
    const store = createDocumentStore(createDocument());
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Add L-bracket + unrepresented disc body', [
      applyParametricObjectCommand(makeEnclosurePlan(compId)),
      addFeatureCommand(compId, {
        id: 'ext-disc',
        name: 'Disc Extrude',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-disc',
        profileId: null,
        distanceMm: 6,
        direction: 'positive',
        operation: 'new-body',
      }),
      addFeatureCommand(compId, {
        id: 'mv-disc',
        name: 'Move 2',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['ext-disc'],
        deltaMm: { x: 40, y: 0, z: 0 },
      }),
      addFeatureCommand(compId, {
        id: 'sweep-1',
        name: 'Sweep 1',
        suppressed: false,
        kind: 'sweep',
        profileSketchId: 'sk-p',
        pathSketchId: 'sk-path',
        operation: 'new-body',
      }),
    ]);

    const doc = store.getDocument();
    const solids = [
      { handleId: 'h-enc-bot', featureId: 'f-bot-cut' },
      { handleId: 'h-disc', featureId: 'ext-disc' },
      { handleId: 'h-orphan', featureId: null },
    ];
    const extra = resolveUnrepresentedComponentBodies(doc, compId, solids);
    expect(extra.map((e) => e.rowId)).toEqual([
      featureBodyRowId('ext-disc'),
      featureBodyRowId('sweep-1'),
      solidBodyRowId('h-orphan'),
    ]);

    const allRows = buildOutlinerRows(
      doc,
      '',
      undefined,
      'all',
      new Set([paramGroupRowId('inst-enc')]),
      solids,
    );
    expect(
      allRows.some(
        (r) =>
          r.id === featureBodyRowId('ext-disc') && r.kind === 'body' && r.name === 'Disc Extrude',
      ),
    ).toBe(true);
    expect(allRows.some((r) => r.id === featureBodyRowId('sweep-1') && r.kind === 'body')).toBe(
      true,
    );
    expect(allRows.some((r) => r.id === solidBodyRowId('h-orphan') && r.kind === 'body')).toBe(
      true,
    );
    expect(allRows.some((r) => r.id === 'h-enc-bot' || r.name === 'Bottom Panel')).toBe(false);

    const bodyRows = buildOutlinerRows(doc, '', undefined, 'bodies', undefined, solids);
    expect(bodyRows.some((r) => r.id === featureBodyRowId('ext-disc'))).toBe(true);
    expect(bodyRows.some((r) => r.id === paramGroupRowId('inst-enc'))).toBe(true);

    const parentMap = collectOutlinerParentMap(doc, solids);
    expect(parentMap.get(featureBodyRowId('ext-disc'))).toBe(compId);
    expect(parentMap.get(solidBodyRowId('h-orphan'))).toBe(compId);
  });

  it('does not resurrect split or non-kept boolean tool source features as phantom body rows', () => {
    const store = createDocumentStore(createDocument());
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Extrude and Split + Boolean consume', [
      addFeatureCommand(compId, {
        id: 'ext-base',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-1',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
        operation: 'new-body',
      }),
      addFeatureCommand(compId, {
        id: 'split-1',
        name: 'Split 1',
        suppressed: false,
        kind: 'split',
        bodyId: 'ext-base',
        tool: { kind: 'plane', plane: 'YZ', offsetMm: 5 },
        keep: 'both',
      }),
      addNodeCommand({
        id: 'body-split-a',
        kind: 'body',
        name: 'Extrude 1',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'split-1.A',
      }),
      addNodeCommand({
        id: 'body-split-b',
        kind: 'body',
        name: 'Extrude 1 (2)',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'split-1.B',
      }),
      addFeatureCommand(compId, {
        id: 'ext-tool',
        name: 'Extrude Tool',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-2',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
        operation: 'new-body',
      }),
      addFeatureCommand(compId, {
        id: 'bool-1',
        name: 'Boolean 1',
        suppressed: false,
        kind: 'boolean',
        operation: 'union',
        targetBodyId: 'split-1.A',
        toolBodyIds: ['ext-tool'],
        keepTools: false,
      }),
    ]);

    const doc = store.getDocument();
    const solids = [
      { handleId: 'h-a', featureId: 'split-1.A', bodyId: 'body-split-a' },
      { handleId: 'h-b', featureId: 'split-1.B', bodyId: 'body-split-b' },
    ];
    expect(resolveUnrepresentedComponentBodies(doc, compId, solids)).toEqual([]);
    const bodyRows = buildOutlinerRows(doc, '', undefined, 'bodies', undefined, solids);
    expect(bodyRows.filter((r) => r.kind === 'body').map((r) => r.id)).toEqual([
      'body-split-a',
      'body-split-b',
    ]);
  });
});
