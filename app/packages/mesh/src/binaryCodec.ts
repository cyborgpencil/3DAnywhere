import { MESH_MAX_BYTES, MESH_TRIANGLE_CAP } from '@3da/core';
import { createPolygonMesh } from './polygonMesh';
import { MeshError, type PolygonMesh } from './types';

const MAGIC = 0x4133444d; // "M3DA" little-endian
const FORMAT_VERSION = 1;
const HEADER_BYTES = 20;

/** Encodes a mesh as `meshes/<id>.bin`: a 20 byte header then positions, face offsets and corners. */
export function encodeMesh(mesh: PolygonMesh): Uint8Array {
  const vertexCount = mesh.positionsMm.length / 3;
  const faceCount = mesh.faceOffsets.length - 1;
  const cornerCount = mesh.faceIndices.length;
  const total = HEADER_BYTES + (vertexCount * 3 + faceCount + 1 + cornerCount) * 4;
  if (total > MESH_MAX_BYTES) throw new MeshError('too-large', 'The mesh is too large to save.');
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, FORMAT_VERSION, true);
  view.setUint32(8, vertexCount, true);
  view.setUint32(12, faceCount, true);
  view.setUint32(16, cornerCount, true);
  let at = HEADER_BYTES;
  for (const value of mesh.positionsMm) {
    view.setFloat32(at, value, true);
    at += 4;
  }
  for (const value of mesh.faceOffsets) {
    view.setUint32(at, value, true);
    at += 4;
  }
  for (const value of mesh.faceIndices) {
    view.setUint32(at, value, true);
    at += 4;
  }
  return bytes;
}

/** Decodes and validates a mesh payload; hostile sizes are refused before anything is allocated. */
export function decodeMesh(bytes: Uint8Array): PolygonMesh {
  if (bytes.byteLength < HEADER_BYTES || bytes.byteLength > MESH_MAX_BYTES) {
    throw new MeshError('corrupt', 'The mesh payload has an invalid size.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== FORMAT_VERSION) {
    throw new MeshError('corrupt', 'The mesh payload is not a supported mesh file.');
  }
  const vertexCount = view.getUint32(8, true);
  const faceCount = view.getUint32(12, true);
  const cornerCount = view.getUint32(16, true);
  const expected = HEADER_BYTES + (vertexCount * 3 + faceCount + 1 + cornerCount) * 4;
  if (expected !== bytes.byteLength || cornerCount > MESH_TRIANGLE_CAP * 3) {
    throw new MeshError('corrupt', 'The mesh payload size does not match its header.');
  }
  const positions = new Float32Array(vertexCount * 3);
  const offsets = new Uint32Array(faceCount + 1);
  const indices = new Uint32Array(cornerCount);
  let at = HEADER_BYTES;
  for (let i = 0; i < positions.length; i += 1, at += 4) positions[i] = view.getFloat32(at, true);
  for (let i = 0; i < offsets.length; i += 1, at += 4) offsets[i] = view.getUint32(at, true);
  for (let i = 0; i < indices.length; i += 1, at += 4) indices[i] = view.getUint32(at, true);
  try {
    return createPolygonMesh(positions, offsets, indices);
  } catch (error) {
    if (error instanceof MeshError && error.code === 'invalid') {
      throw new MeshError('corrupt', 'The mesh payload holds an invalid mesh.');
    }
    throw error;
  }
}
