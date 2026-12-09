import { describe, expect, it } from 'vitest';
import {
  addPlaneCommand,
  addPointCommand,
  createDocument,
  createDocumentStore,
  reparentNodeCommand,
} from '@3da/core';
import { addComponent, addFolder, buildOutlinerRows, listMoveTargetContainers } from './index';

describe('assembly hierarchy and outliner tree (C27, C26, C31)', () => {
  it('adds nested components with optional name, parent, and activation flag', () => {
    const store = createDocumentStore(createDocument({ name: 'Asm' }));
    let seq = 10;
    const nextId = () => `id-${String(++seq)}`;
    const rootComp = store.getDocument().activeComponentId;

    const mountId = addComponent(store, null, nextId, {
      name: 'Mount Plate',
      parentId: rootComp,
      activate: false,
    });
    const docAfter = store.getDocument();
    expect(docAfter.activeComponentId).toBe(rootComp);
    expect(docAfter.nodes[mountId]?.parentId).toBe(rootComp);

    const subId = addComponent(store, mountId, nextId, {
      name: 'Bracket Arm',
      parentId: mountId,
      activate: true,
    });
    expect(store.getDocument().activeComponentId).toBe(subId);

    const rows = buildOutlinerRows(store.getDocument());
    const subRow = rows.find((r) => r.id === subId);
    expect(subRow?.isActiveComponent).toBe(true);
    expect(subRow?.depth).toBeGreaterThan(1);
  });

  it('guards against reparenting a component into itself or a nested child', () => {
    const store = createDocumentStore(createDocument({ name: 'CycleGuard' }));
    let seq = 20;
    const nextId = () => `cg-${String(++seq)}`;
    const comp1 = store.getDocument().activeComponentId;
    const childComp = addComponent(store, comp1, nextId, {
      name: 'Sub',
      parentId: comp1,
      activate: false,
    });
    const doc = store.getDocument();
    const comp1Node = doc.nodes[comp1];
    expect(comp1Node).toBeDefined();
    if (!comp1Node) return;
    const comp1Targets = listMoveTargetContainers(doc, comp1Node);
    expect(comp1Targets.some((t) => t.id === comp1 || t.id === childComp)).toBe(false);
    expect(() => store.dispatch(reparentNodeCommand(comp1, childComp))).toThrow(/descendant/i);
  });

  it('renders PointNode rows and construction PlaneNode status badges in the Outliner', () => {
    let doc = createDocument({ name: 'ConstNodes' });
    doc = addPlaneCommand({
      id: 'pl-fixed',
      kind: 'plane',
      name: 'Plane 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 12 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: {
        kind: 'offset',
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        offsetMm: 5,
      },
      fixedPlacement: true,
    }).apply(doc).nextDoc;
    doc = addPointCommand({
      id: 'pt-1',
      kind: 'point',
      name: 'Point 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      positionMm: { x: 10, y: 20, z: 0 },
    }).apply(doc).nextDoc;

    const rows = buildOutlinerRows(doc);
    const planeRow = rows.find((r) => r.id === 'pl-fixed');
    const pointRow = rows.find((r) => r.id === 'pt-1');
    expect(planeRow?.statusTag).toEqual({ text: '⚠ Fixed placement', tone: 'warn' });
    expect(pointRow?.kind).toBe('point');
    expect(pointRow?.canReparent).toBe(true);
  });

  it('supports folder reparenting, filter chips, collapse carets, and move bounds', () => {
    const store = createDocumentStore(createDocument({ name: 'Folders' }));
    let seq = 40;
    const nextId = () => `fl-${String(++seq)}`;
    const compId = store.getDocument().activeComponentId;
    const folderId = addFolder(store, compId, nextId);
    store.dispatch(
      addPointCommand({
        id: 'pt-a',
        kind: 'point',
        name: 'Anchor A',
        parentId: compId,
        visible: true,
        locked: false,
        positionMm: { x: 0, y: 0, z: 0 },
      }),
    );
    store.dispatch(reparentNodeCommand('pt-a', folderId));
    expect(store.getDocument().nodes['pt-a']?.parentId).toBe(folderId);

    const collapsed = new Set<string>([folderId]);
    const collapsedRows = buildOutlinerRows(store.getDocument(), '', undefined, 'all', collapsed);
    expect(collapsedRows.find((r) => r.id === folderId)?.collapsed).toBe(true);
    expect(collapsedRows.some((r) => r.id === 'pt-a')).toBe(false);

    const constructRows = buildOutlinerRows(
      store.getDocument(),
      '',
      undefined,
      'construct',
      collapsed,
    );
    expect(constructRows.some((r) => r.id === 'pt-a')).toBe(true);
  });
});
