import type { ExtrudeDirection } from '@3da/core';

type Vec3Like = { readonly x: number; readonly y: number; readonly z: number };

/**
 * Direction that makes a one-sided Cut run INTO the target bodies. A sketch on a body face has an
 * outward normal, so the default positive direction cuts into thin air and removes nothing
 * ("Cut operation left target volume unchanged"). The body side is read from the centre of the
 * target meshes' bounds against the sketch plane.
 */
export function cutDirectionIntoBody(
  plane: { readonly origin: Vec3Like; readonly normal: Vec3Like },
  bodies: readonly { readonly mesh: { readonly positionsMm: Float32Array } }[],
): ExtrudeDirection {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (const body of bodies) {
    const p = body.mesh.positionsMm;
    for (let i = 0; i + 2 < p.length; i += 3) {
      any = true;
      for (let k = 0; k < 3; k += 1) {
        const v = p[i + k] ?? 0;
        if (v < (min[k] ?? Infinity)) min[k] = v;
        if (v > (max[k] ?? -Infinity)) max[k] = v;
      }
    }
  }
  if (!any) return 'positive';
  const c = [0, 1, 2].map((k) => ((min[k] ?? 0) + (max[k] ?? 0)) / 2);
  const side =
    ((c[0] ?? 0) - plane.origin.x) * plane.normal.x +
    ((c[1] ?? 0) - plane.origin.y) * plane.normal.y +
    ((c[2] ?? 0) - plane.origin.z) * plane.normal.z;
  return side < 0 ? 'negative' : 'positive';
}

/**
 * The meshes a one-sided Cut (or Join) will act on when the direction is chosen: the bodies the
 * user picked, else only the newest body, because the kernel applies an untargeted Cut or Join to
 * the newest body, not to every body. Using every body skewed the bounds centre and flipped the
 * default direction for parts built far from the model centre.
 */
export function defaultTargetMeshes<T extends { readonly featureId: string | null }>(
  meshes: readonly T[],
  targetBodyIds: readonly string[],
): readonly T[] {
  if (targetBodyIds.length > 0) {
    return meshes.filter((m) => m.featureId !== null && targetBodyIds.includes(m.featureId));
  }
  const newest = meshes[meshes.length - 1];
  return newest === undefined ? [] : [newest];
}
/** Plain-language text for a failed Cut shown after OK (never while editing). */
export function friendlyRebuildMessage(message: string): string {
  if (/left target volume unchanged/i.test(message)) {
    return 'Cut removed no material from the target body. Move the cut so it overlaps the body, or flip the direction.';
  }
  return message;
}
