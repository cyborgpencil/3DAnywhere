import { describe, expect, it } from 'vitest';
import { Group } from 'three';
import type { Pcb3dOverlaySpec } from '@3da/core';
import { addPcb3dOverlay } from './pcb3dLayer';

describe('pcb3dLayer', () => {
  it('adds substrate, copper, silkscreen, components, and clash wireframes', () => {
    const spec: Pcb3dOverlaySpec = {
      boardOutlineMm: [
        { xMm: 0, yMm: 0 },
        { xMm: 60, yMm: 0 },
        { xMm: 60, yMm: 40 },
        { xMm: 0, yMm: 40 },
      ],
      holes: [
        {
          id: 'h1',
          pointsMm: [
            { xMm: 4, yMm: 4 },
            { xMm: 7, yMm: 4 },
            { xMm: 7, yMm: 7 },
            { xMm: 4, yMm: 7 },
          ],
        },
      ],
      boardOffsetZMm: 0,
      thicknessMm: 1.6,
      solderMaskColor: '#1f6f43',
      silkscreenColor: '#f2f4f5',
      showCopper: true,
      showSilkscreen: true,
      showComponents: true,
      traces: [{ id: 't1', layer: 'top', widthMm: 0.4, x1Mm: 10, y1Mm: 10, x2Mm: 20, y2Mm: 10 }],
      pads: [{ id: 'p1', side: 'top', xMm: 10, yMm: 10, wMm: 1.5, hMm: 1.5, kind: 'smd' }],
      vias: [{ id: 'v1', xMm: 20, yMm: 10, drillMm: 0.3, diameterMm: 0.6 }],
      pours: [],
      components: [
        {
          id: 'c1',
          partId: 'part-1',
          refDes: 'C1',
          shape: 'cylinder',
          side: 'top',
          xMm: 25,
          yMm: 20,
          zBaseMm: 1.6,
          wMm: 8,
          dMm: 8,
          hMm: 10,
          rotationDeg: 0,
          colorHex: '#2c3e50',
          clashState: 'clash',
        },
      ],
      silkRects: [{ id: 'sr1', side: 'top', xMm: 25, yMm: 20, wMm: 9, dMm: 9 }],
      clashes: [
        {
          id: 'cl1',
          refDes: 'C1',
          severity: 'clash',
          boxMinMm: { x: 21, y: 16, z: 1.6 },
          boxMaxMm: { x: 29, y: 24, z: 11.6 },
          worldPointMm: { x: 25, y: 20, z: 11.6 },
          message: 'C1 collides with lid',
        },
      ],
    };
    const root = new Group();
    addPcb3dOverlay(root, spec);
    const overlay = root.getObjectByName('pcb3d-overlay');
    expect(overlay).toBeDefined();
    expect(overlay?.getObjectByName('pcb3d-substrate')).toBeDefined();
    expect(overlay?.getObjectByName('pcb3d-copper')).toBeDefined();
    expect(overlay?.getObjectByName('pcb3d-silkscreen')).toBeDefined();
    expect(overlay?.getObjectByName('pcb3d-components')).toBeDefined();
    expect(overlay?.getObjectByName('pcb3d-clashes')).toBeDefined();
  });

  it('adds nothing when spec is null', () => {
    const root = new Group();
    addPcb3dOverlay(root, null);
    expect(root.children.length).toBe(0);
  });

  it('uses imported customMesh BufferGeometry when provided on a component', () => {
    const spec: Pcb3dOverlaySpec = {
      boardOutlineMm: [
        { xMm: 0, yMm: 0 },
        { xMm: 20, yMm: 0 },
        { xMm: 20, yMm: 20 },
        { xMm: 0, yMm: 20 },
      ],
      holes: [],
      boardOffsetZMm: 0,
      thicknessMm: 1.6,
      solderMaskColor: '#1f6f43',
      silkscreenColor: '#f2f4f5',
      showCopper: false,
      showSilkscreen: false,
      showComponents: true,
      traces: [],
      pads: [],
      vias: [],
      pours: [],
      components: [
        {
          id: 'u1-fp',
          partId: 'u1',
          refDes: 'U1',
          shape: 'box',
          side: 'top',
          xMm: 10,
          yMm: 10,
          zBaseMm: 1.6,
          wMm: 4,
          dMm: 4,
          hMm: 2,
          rotationDeg: 0,
          colorHex: '#222222',
          customMesh: {
            positionsMm: [-2, -2, 0, 2, -2, 0, 0, 2, 0, 0, 0, 2],
            indices: [0, 1, 2, 0, 1, 3, 1, 2, 3, 2, 0, 3],
          },
        },
      ],
      silkRects: [],
      clashes: [],
    };
    const root = new Group();
    addPcb3dOverlay(root, spec);
    const meshObj = root.getObjectByName('pcb3d-comp-U1');
    expect(meshObj).toBeDefined();
    expect(meshObj?.position.z).toBeCloseTo(1.6, 5);
  });
});
