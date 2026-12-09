import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';

const AXIS_FACE_DOT = 0.9;

/**
 * "top", "bottom", "front", "back", "left", "right" for a face whose first triangle faces along
 * a world axis (Z up, front toward -Y), or null for a tilted or curved face.
 */
export function faceDirectionName(
  solid: WorldSolidMesh,
  faceId: number | undefined,
): string | null {
  const group = solid.mesh.faceGroups?.find((g) => g.faceId === faceId);
  if (!group) return null;
  const { indices, positionsMm } = solid.mesh;
  const [a, b, c] = [0, 1, 2].map((k) => (indices[group.start * 3 + k] ?? 0) * 3);
  if (a === undefined || b === undefined || c === undefined) return null;
  const p = (i: number) => [positionsMm[i] ?? 0, positionsMm[i + 1] ?? 0, positionsMm[i + 2] ?? 0];
  const [p0, p1, p2] = [p(a), p(b), p(c)] as [number[], number[], number[]];
  const u = [(p1[0] ?? 0) - (p0[0] ?? 0), (p1[1] ?? 0) - (p0[1] ?? 0), (p1[2] ?? 0) - (p0[2] ?? 0)];
  const v = [(p2[0] ?? 0) - (p0[0] ?? 0), (p2[1] ?? 0) - (p0[1] ?? 0), (p2[2] ?? 0) - (p0[2] ?? 0)];
  const n = [
    (u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0),
    (u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0),
    (u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0),
  ];
  const len = Math.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0);
  if (len === 0) return null;
  const [x, y, z] = [(n[0] ?? 0) / len, (n[1] ?? 0) / len, (n[2] ?? 0) / len];
  if (Math.abs(z) >= AXIS_FACE_DOT) return z > 0 ? 'top' : 'bottom';
  if (Math.abs(y) >= AXIS_FACE_DOT) return y < 0 ? 'front' : 'back';
  if (Math.abs(x) >= AXIS_FACE_DOT) return x > 0 ? 'right' : 'left';
  return null;
}

/** Label of a body, face, edge, vertex, or sketch pick, such as `Extrude 1 · top face`. */
export function solidRefLabel(
  ref: ModelSelectionRef,
  solids: readonly WorldSolidMesh[],
  bodyName: (solid: WorldSolidMesh) => string,
): string {
  if (ref.kind === 'sketch') return ref.sketchId ? `Sketch · ${ref.sketchId}` : 'Sketch';
  const solid = solids.find((item) => item.handleId === ref.handleId);
  const name = solid ? bodyName(solid) : 'Body';
  if (ref.kind === 'body') return name;
  if (ref.kind === 'vertex') return `${name} · vertex`;
  if (ref.kind === 'edge') return `${name} · edge`;
  const direction = solid ? faceDirectionName(solid, ref.faceId) : null;
  return `${name} · ${direction ?? ''}${direction ? ' ' : ''}face`;
}
