import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '@3da/mesh';
import { meshBodyToWorldSolid, parseMeshBodyId, polygonMeshToWorldData } from './meshToWorldSolid';

describe('meshToWorldSolid', () => {
  it('converts a quad cube mesh into retained solid data with 6 faceGroups, 12 edges and 6 faceCenters', () => {
    const cube = createCubeMesh(20, 20, 20, 1);
    const data = polygonMeshToWorldData(cube, 'm1:1');
    expect(data.triangleCount).toBe(12);
    expect(data.faceGroups).toHaveLength(6);
    expect(data.edgeGroups).toHaveLength(12);
    expect(data.edgePositionsMm?.length).toBe(12 * 6);
    expect(data.faceCentersMm?.length).toBe(6 * 3);
    expect(polygonMeshToWorldData(cube, 'm1:1')).toBe(data);
  });

  it('builds a WorldSolidMesh with mesh:<bodyId> handleId', () => {
    const cube = createCubeMesh(10, 10, 10);
    const solid = meshBodyToWorldSolid('body-1', cube, 2, {
      colorHex: '#44aaee',
      roughness: 0.4,
      metalness: 0.1,
    });
    expect(solid.handleId).toBe('mesh:body-1');
    expect(solid.featureId).toBeNull();
    expect(solid.style?.colorHex).toBe('#44aaee');
    expect(parseMeshBodyId(solid.handleId)).toBe('body-1');
    expect(parseMeshBodyId('solid:1')).toBeNull();
  });
});
