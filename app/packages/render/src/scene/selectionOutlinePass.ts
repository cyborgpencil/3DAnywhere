import {
  Color,
  DoubleSide,
  FrontSide,
  LessEqualDepth,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from 'three';

/** Screen-space selection silhouette stroke width in CSS px (desktop >= 1000 px, inner < 1000 px). */
export const SELECTION_OUTLINE_WIDTH_DESKTOP_PX = 3;
export const SELECTION_OUTLINE_WIDTH_INNER_PX = 4;

/** Blender-style orange palette distinguishing primary active selection, secondary items, and occluded parts. */
export const SELECTION_OUTLINE_COLORS = {
  activeHex: 0xff9f1c,
  secondaryHex: 0xe88915,
  activeOpacity: 1.0,
  secondaryOpacity: 0.72,
  occludedActiveOpacity: 0.38,
  occludedSecondaryOpacity: 0.26,
} as const;

export function resolveSelectionOutlineWidthPx(
  viewportWidth: number,
  coarsePointer = false,
): number {
  return viewportWidth < 1000 || coarsePointer
    ? SELECTION_OUTLINE_WIDTH_INNER_PX
    : SELECTION_OUTLINE_WIDTH_DESKTOP_PX;
}

export type SelectionOutlineTarget = {
  readonly mesh: Mesh;
  readonly active: boolean;
  readonly doubleSided?: boolean | undefined;
};

export type SelectionOutlineFrameInput = {
  readonly renderer: WebGLRenderer;
  readonly camera: Camera;
  readonly occluders: readonly Mesh[];
  readonly targets: readonly SelectionOutlineTarget[];
  readonly viewport: { readonly width: number; readonly height: number };
  readonly pixelRatio: number;
  readonly coarsePointer?: boolean | undefined;
  readonly xray?: boolean | undefined;
};

export type SelectionOutlinePass = {
  /** Draws screen-space silhouettes for `targets`; returns false with zero GPU work when empty. */
  readonly render: (input: SelectionOutlineFrameInput) => boolean;
  readonly dispose: () => void;
};

const MASK_VERTEX = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const MASK_FRAGMENT = /* glsl */ `
uniform float uVisible;
uniform float uObjId;
uniform float uActive;
void main() {
  gl_FragColor = vec4(uVisible, 1.0, uObjId, uActive);
}`;

const COMPOSITE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const COMPOSITE_FRAGMENT = /* glsl */ `
uniform sampler2D uMask;
uniform vec2 uTexelSize;
uniform float uRadiusPx;
uniform vec3 uActiveColor;
uniform vec3 uSecondaryColor;
uniform float uActiveOpacity;
uniform float uSecondaryOpacity;
uniform float uOccludedActiveOpacity;
uniform float uOccludedSecondaryOpacity;
varying vec2 vUv;

void main() {
  vec4 center = texture2D(uMask, vUv);
  float foundDist = uRadiusPx + 2.0;
  bool anyVisible = false;
  bool anyActive = false;

  if (center.g < 0.5) {
    for (int i = 0; i < 12; i += 1) {
      float a = float(i) * 0.5235987756;
      vec2 dir = vec2(cos(a), sin(a));
      vec4 s0 = texture2D(uMask, vUv + dir * (0.25 * uRadiusPx * uTexelSize));
      if (s0.g > 0.5) {
        foundDist = min(foundDist, 0.25 * uRadiusPx);
        anyVisible = anyVisible || (s0.r > 0.5);
        anyActive = anyActive || (s0.a > 0.75);
      }
      vec4 s1 = texture2D(uMask, vUv + dir * (0.50 * uRadiusPx * uTexelSize));
      if (s1.g > 0.5) {
        foundDist = min(foundDist, 0.50 * uRadiusPx);
        anyVisible = anyVisible || (s1.r > 0.5);
        anyActive = anyActive || (s1.a > 0.75);
      }
      vec4 s2 = texture2D(uMask, vUv + dir * (0.75 * uRadiusPx * uTexelSize));
      if (s2.g > 0.5) {
        foundDist = min(foundDist, 0.75 * uRadiusPx);
        anyVisible = anyVisible || (s2.r > 0.5);
        anyActive = anyActive || (s2.a > 0.75);
      }
      vec4 s3 = texture2D(uMask, vUv + dir * (uRadiusPx * uTexelSize));
      if (s3.g > 0.5) {
        foundDist = min(foundDist, uRadiusPx);
        anyVisible = anyVisible || (s3.r > 0.5);
        anyActive = anyActive || (s3.a > 0.75);
      }
    }
  } else {
    float seamRadius = max(1.0, 0.55 * uRadiusPx);
    for (int i = 0; i < 12; i += 1) {
      float a = float(i) * 0.5235987756;
      vec2 dir = vec2(cos(a), sin(a));
      vec4 s = texture2D(uMask, vUv + dir * (seamRadius * uTexelSize));
      if (s.g > 0.5 && abs(s.b - center.b) > 0.002) {
        foundDist = min(foundDist, seamRadius);
        anyVisible = anyVisible || (center.r > 0.5) || (s.r > 0.5);
        anyActive = anyActive || (center.a > 0.75) || (s.a > 0.75);
      }
    }
  }

  float edgeAlpha = foundDist <= 0.8 * uRadiusPx ? 1.0 : 0.85;
  if (foundDist > uRadiusPx + 0.5 || edgeAlpha <= 0.001) {
    discard;
  }
  vec3 color = anyActive ? uActiveColor : uSecondaryColor;
  float strength = anyVisible
    ? (anyActive ? uActiveOpacity : uSecondaryOpacity)
    : (anyActive ? uOccludedActiveOpacity : uOccludedSecondaryOpacity);
  gl_FragColor = vec4(color, strength * edgeAlpha);
  #include <colorspace_fragment>
}`;

type MaskMatSet = {
  readonly allFront: ShaderMaterial;
  readonly allDouble: ShaderMaterial;
  readonly visFront: ShaderMaterial;
  readonly visDouble: ShaderMaterial;
};

type OutlineResources = {
  readonly maskScene: Scene;
  readonly compositeScene: Scene;
  readonly compositeCam: OrthographicCamera;
  readonly compositeMat: ShaderMaterial;
  readonly quadGeom: PlaneGeometry;
  readonly occFrontMat: MeshBasicMaterial;
  readonly occDoubleMat: MeshBasicMaterial;
  readonly proxyPool: Mesh[];
  readonly maskMatPool: MaskMatSet[];
  readonly bufSize: Vector2;
  maskTarget: WebGLRenderTarget | null;
  targetW: number;
  targetH: number;
};

function makeMaskMaterial(visiblePass: boolean, doubleSided: boolean): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: MASK_VERTEX,
    fragmentShader: MASK_FRAGMENT,
    uniforms: {
      uVisible: { value: visiblePass ? 1.0 : 0.0 },
      uObjId: { value: 0.0 },
      uActive: { value: 1.0 },
    },
    transparent: false,
    blending: NoBlending,
    toneMapped: false,
    depthTest: visiblePass,
    depthFunc: LessEqualDepth,
    depthWrite: false,
    polygonOffset: visiblePass,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    side: doubleSided ? DoubleSide : FrontSide,
  });
}

function makeOccluderMaterial(doubleSided: boolean): MeshBasicMaterial {
  return new MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    side: doubleSided ? DoubleSide : FrontSide,
  });
}

function clearProxyScene(scene: Scene): void {
  for (let i = scene.children.length - 1; i >= 0; i -= 1) {
    const child = scene.children[i];
    if (child) scene.remove(child);
  }
}

/** Copies geometry and frozen world transform from a retained mesh onto a pass proxy. */
export function syncProxyFromMesh(proxy: Mesh, source: Mesh): void {
  source.updateWorldMatrix(true, false);
  proxy.geometry = source.geometry;
  proxy.matrix.copy(source.matrixWorld);
  proxy.matrixWorld.copy(source.matrixWorld);
  proxy.matrixWorldNeedsUpdate = false;
}

function setScalarUniform(mat: ShaderMaterial, name: string, value: number): void {
  const entry = mat.uniforms[name];
  if (entry) entry.value = value;
}

function getOrCreateProxy(res: OutlineResources, index: number): Mesh {
  let proxy = res.proxyPool[index];
  if (!proxy) {
    proxy = new Mesh();
    proxy.matrixAutoUpdate = false;
    proxy.frustumCulled = false;
    res.proxyPool[index] = proxy;
  }
  return proxy;
}

function getOrCreateMaskMats(res: OutlineResources, index: number): MaskMatSet {
  let entry = res.maskMatPool[index];
  if (!entry) {
    entry = {
      allFront: makeMaskMaterial(false, false),
      allDouble: makeMaskMaterial(false, true),
      visFront: makeMaskMaterial(true, false),
      visDouble: makeMaskMaterial(true, true),
    };
    res.maskMatPool[index] = entry;
  }
  return entry;
}

function ensureOutlineTarget(res: OutlineResources, w: number, h: number): WebGLRenderTarget {
  if (res.maskTarget && res.targetW === w && res.targetH === h) return res.maskTarget;
  res.maskTarget?.dispose();
  res.targetW = w;
  res.targetH = h;
  res.maskTarget = new WebGLRenderTarget(w, h, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    format: RGBAFormat,
    type: UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
  });
  return res.maskTarget;
}

function createOutlineResources(): OutlineResources {
  const compositeScene = new Scene();
  const quadGeom = new PlaneGeometry(2, 2);
  const compositeMat = new ShaderMaterial({
    vertexShader: COMPOSITE_VERTEX,
    fragmentShader: COMPOSITE_FRAGMENT,
    uniforms: {
      uMask: { value: null },
      uTexelSize: { value: new Vector2(1, 1) },
      uRadiusPx: { value: SELECTION_OUTLINE_WIDTH_DESKTOP_PX },
      uActiveColor: { value: new Color(SELECTION_OUTLINE_COLORS.activeHex) },
      uSecondaryColor: { value: new Color(SELECTION_OUTLINE_COLORS.secondaryHex) },
      uActiveOpacity: { value: SELECTION_OUTLINE_COLORS.activeOpacity },
      uSecondaryOpacity: { value: SELECTION_OUTLINE_COLORS.secondaryOpacity },
      uOccludedActiveOpacity: { value: SELECTION_OUTLINE_COLORS.occludedActiveOpacity },
      uOccludedSecondaryOpacity: { value: SELECTION_OUTLINE_COLORS.occludedSecondaryOpacity },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new Mesh(quadGeom, compositeMat);
  quad.frustumCulled = false;
  compositeScene.add(quad);
  const maskScene = new Scene();
  maskScene.matrixWorldAutoUpdate = false;
  return {
    maskScene,
    compositeScene,
    compositeCam: new OrthographicCamera(-1, 1, 1, -1, 0, 1),
    compositeMat,
    quadGeom,
    occFrontMat: makeOccluderMaterial(false),
    occDoubleMat: makeOccluderMaterial(true),
    proxyPool: [],
    maskMatPool: [],
    bufSize: new Vector2(),
    maskTarget: null,
    targetW: 0,
    targetH: 0,
  };
}

function renderMaskTarget(
  res: OutlineResources,
  input: SelectionOutlineFrameInput,
  target: WebGLRenderTarget,
): void {
  const { renderer, camera, occluders, targets, xray } = input;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, false);
  renderer.autoClear = false;

  if (!xray && occluders.length > 0) {
    clearProxyScene(res.maskScene);
    for (let i = 0; i < occluders.length; i += 1) {
      const src = occluders[i];
      if (!src) continue;
      const proxy = getOrCreateProxy(res, i);
      syncProxyFromMesh(proxy, src);
      const srcMat = src.material;
      const isDouble = !Array.isArray(srcMat) && srcMat.side === DoubleSide;
      proxy.material = isDouble ? res.occDoubleMat : res.occFrontMat;
      res.maskScene.add(proxy);
    }
    renderer.render(res.maskScene, camera);
  }

  for (const visiblePass of [false, true] as const) {
    clearProxyScene(res.maskScene);
    for (let i = 0; i < targets.length; i += 1) {
      const item = targets[i];
      if (!item) continue;
      const proxy = getOrCreateProxy(res, i);
      syncProxyFromMesh(proxy, item.mesh);
      const mats = getOrCreateMaskMats(res, i);
      const mat = visiblePass
        ? item.doubleSided
          ? mats.visDouble
          : mats.visFront
        : item.doubleSided
          ? mats.allDouble
          : mats.allFront;
      setScalarUniform(mat, 'uVisible', visiblePass ? 1.0 : 0.0);
      setScalarUniform(mat, 'uObjId', ((i % 250) + 1) / 255.0);
      setScalarUniform(mat, 'uActive', item.active ? 1.0 : 0.5);
      proxy.material = mat;
      res.maskScene.add(proxy);
    }
    renderer.render(res.maskScene, camera);
  }
  clearProxyScene(res.maskScene);
}

function disposeOutlineResources(res: OutlineResources): void {
  clearProxyScene(res.maskScene);
  clearProxyScene(res.compositeScene);
  res.maskTarget?.dispose();
  res.maskTarget = null;
  res.occFrontMat.dispose();
  res.occDoubleMat.dispose();
  for (const entry of res.maskMatPool) {
    entry.allFront.dispose();
    entry.allDouble.dispose();
    entry.visFront.dispose();
    entry.visDouble.dispose();
  }
  res.maskMatPool.length = 0;
  res.quadGeom.dispose();
  res.compositeMat.dispose();
}

/** Creates a reusable screen-space selection silhouette pass for Three.js WebGL2 viewports. */
export function createSelectionOutlinePass(): SelectionOutlinePass {
  const res = createOutlineResources();
  const savedClearColor = new Color();

  return {
    render: (input) => {
      if (input.targets.length === 0 || input.viewport.width < 1 || input.viewport.height < 1) {
        return false;
      }
      const dpr = Math.max(1, input.pixelRatio);
      const { renderer } = input;
      res.bufSize.set(0, 0);
      renderer.getDrawingBufferSize(res.bufSize);
      const hasBuf = res.bufSize.x > 0 && res.bufSize.y > 0;
      const w = hasBuf
        ? Math.floor(res.bufSize.x)
        : Math.max(1, Math.floor(input.viewport.width * dpr));
      const h = hasBuf
        ? Math.floor(res.bufSize.y)
        : Math.max(1, Math.floor(input.viewport.height * dpr));
      const target = ensureOutlineTarget(res, w, h);

      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      renderer.getClearColor(savedClearColor);
      const prevClearAlpha = renderer.getClearAlpha();

      try {
        renderMaskTarget(res, input, target);

        renderer.setRenderTarget(prevTarget);
        renderer.autoClear = false;
        const cssWidthPx = resolveSelectionOutlineWidthPx(
          input.viewport.width,
          Boolean(input.coarsePointer),
        );
        const maskUniform = res.compositeMat.uniforms.uMask;
        if (maskUniform) maskUniform.value = target.texture;
        const texelUniform = res.compositeMat.uniforms.uTexelSize;
        if (texelUniform?.value instanceof Vector2) texelUniform.value.set(1 / w, 1 / h);
        const radiusScale = w / input.viewport.width;
        setScalarUniform(res.compositeMat, 'uRadiusPx', cssWidthPx * radiusScale);
        renderer.render(res.compositeScene, res.compositeCam);
      } finally {
        renderer.setClearColor(savedClearColor, prevClearAlpha);
        renderer.autoClear = prevAutoClear;
        renderer.setRenderTarget(prevTarget);
      }
      return true;
    },
    dispose: () => {
      disposeOutlineResources(res);
    },
  };
}
