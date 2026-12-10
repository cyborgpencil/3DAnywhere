import {
  fileNameWithExtension,
  meshFromTessellation,
  shareOrDownloadFile,
  writeBinaryStl,
  writeThreeMf,
} from '@3da/io';
import type { ScanMeshData, ScanPointCloudData } from './scanModeFeature';
import { loadScanModeFeature } from './scanModeLoader';

/** Exports a scan's mesh (reconstructing first if raw points only) as binary `.stl` or `.3mf`. */
export async function exportScanAsMeshFile(
  cloud: ScanPointCloudData,
  name: string,
  format: 'stl' | '3mf' = 'stl',
): Promise<{
  readonly triangleCount: number;
  readonly fileName: string;
  readonly mesh: ScanMeshData;
}> {
  let mesh = cloud.mesh;
  if (!mesh || mesh.indices.length < 3) {
    const mod = await loadScanModeFeature();
    const reconstructed = mod.reconstructSurface(
      cloud.positions,
      cloud.normals,
      cloud.colors,
      cloud.boundsMm,
      { method: 'sdf', targetFaces: 25_000, depth: 7 },
    );
    mesh = reconstructed.mesh;
  }
  if (!mesh || mesh.indices.length < 3) {
    throw new Error('Could not build triangles from this scan.');
  }
  const imported = meshFromTessellation(mesh.positions, mesh.indices);
  const bytes =
    format === '3mf' ? writeThreeMf([imported], name) : writeBinaryStl([imported], '3danywhere');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const fileName = fileNameWithExtension(name, format === '3mf' ? '.3mf' : '.stl');
  const file = new File([copy], fileName, {
    type: 'application/octet-stream',
  });
  await shareOrDownloadFile(file);
  return { triangleCount: mesh.indices.length / 3, fileName, mesh };
}
