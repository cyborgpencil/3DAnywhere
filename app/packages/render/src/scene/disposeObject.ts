import type { Object3D } from 'three';

/** Disposes geometries, materials and light shadows under `root` (not shared textures). */
export function disposeObject(root: Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as {
      geometry?: { dispose: () => void };
      material?: { dispose: () => void } | Array<{ dispose: () => void }>;
    };
    const shadow = (obj as { shadow?: { dispose?: () => void } }).shadow;
    if (typeof shadow?.dispose === 'function') shadow.dispose();
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => {
        m.dispose();
      });
    } else {
      mesh.material?.dispose();
    }
  });
}
