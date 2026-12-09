import { Color, type Material, type WebGLProgramParametersWithUniforms } from 'three';

/** Maximum per-face selection IDs passed simultaneously via shader uniforms. */
export const MAX_HIGHLIGHT_FACES = 32;

export type BodyHighlightMode = 0 | 1 | 2;

export type FaceHighlightUniforms = {
  readonly uBaseColor: { value: Color };
  readonly uBodyMode: { value: number };
  readonly uBodyColor: { value: Color };
  readonly uSelectedFaceCount: { value: number };
  readonly uSelectedFaces: { value: Float32Array };
  readonly uSelectedFaceColor: { value: Color };
  readonly uHoveredFaceId: { value: number };
  readonly uHoveredFaceColor: { value: Color };
};

export type FaceHighlightInput = {
  readonly baseColorHex: number;
  /** 0 = base, 1 = selected/preview body (beats face selection), 2 = hovered body (after selected faces). */
  readonly bodyMode: BodyHighlightMode;
  readonly bodyColorHex: number;
  readonly selectedFaceIds: readonly number[];
  readonly selectedFaceColorHex: number;
  readonly hoveredFaceId: number | null;
  readonly hoveredFaceColorHex: number;
};

const VERTEX_DECL = 'attribute float aFaceId;\nvarying float vFaceId;\n';
const FRAGMENT_DECL = [
  'uniform vec3 uBaseColor;',
  'uniform float uBodyMode;',
  'uniform vec3 uBodyColor;',
  'uniform int uSelectedFaceCount;',
  `uniform float uSelectedFaces[${String(MAX_HIGHLIGHT_FACES)}];`,
  'uniform vec3 uSelectedFaceColor;',
  'uniform float uHoveredFaceId;',
  'uniform vec3 uHoveredFaceColor;',
  'varying float vFaceId;',
  '',
].join('\n');

const FRAGMENT_TINT = [
  '#include <color_fragment>',
  'vec3 daTint = uBaseColor;',
  'bool daSelectedFace = false;',
  `for (int i = 0; i < ${String(MAX_HIGHLIGHT_FACES)}; i++) {`,
  '  if (i >= uSelectedFaceCount) break;',
  '  if (abs(vFaceId - uSelectedFaces[i]) < 0.25) {',
  '    daSelectedFace = true;',
  '    break;',
  '  }',
  '}',
  'if (uBodyMode > 0.5 && uBodyMode < 1.5) {',
  '  daTint = uBodyColor;',
  '} else if (daSelectedFace) {',
  '  daTint = uSelectedFaceColor;',
  '} else if (uBodyMode > 1.5) {',
  '  daTint = uBodyColor;',
  '} else if (uHoveredFaceId >= -0.5 && abs(vFaceId - uHoveredFaceId) < 0.25) {',
  '  daTint = uHoveredFaceColor;',
  '}',
  'diffuseColor.rgb *= daTint;',
].join('\n');

export function createFaceHighlightUniforms(baseColorHex = 0xc8ced4): FaceHighlightUniforms {
  return {
    uBaseColor: { value: new Color(baseColorHex) },
    uBodyMode: { value: 0 },
    uBodyColor: { value: new Color(baseColorHex) },
    uSelectedFaceCount: { value: 0 },
    uSelectedFaces: { value: new Float32Array(MAX_HIGHLIGHT_FACES) },
    uSelectedFaceColor: { value: new Color(0x87cace) },
    uHoveredFaceId: { value: -1 },
    uHoveredFaceColor: { value: new Color(0xd4d9dd) },
  };
}

/** Attaches the per-face highlight uniform shader to a solid material in place. */
export function attachFaceHighlightShader(
  material: Material,
  baseColorHex = 0xc8ced4,
): FaceHighlightUniforms {
  const uniforms = createFaceHighlightUniforms(baseColorHex);
  material.userData.faceHighlightUniforms = uniforms;
  material.customProgramCacheKey = () => '3da-face-highlight-v1';
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `${VERTEX_DECL}${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvFaceId = aFaceId;',
    );
    shader.fragmentShader = `${FRAGMENT_DECL}${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      FRAGMENT_TINT,
    );
  };
  return uniforms;
}

/** Updates highlight and base PBR tint uniforms in place without touching geometry or compiling shaders. */
export function updateFaceHighlightUniforms(
  uniforms: FaceHighlightUniforms,
  input: FaceHighlightInput,
): void {
  uniforms.uBaseColor.value.setHex(input.baseColorHex);
  uniforms.uBodyMode.value = input.bodyMode;
  uniforms.uBodyColor.value.setHex(input.bodyColorHex);
  const count = Math.min(input.selectedFaceIds.length, MAX_HIGHLIGHT_FACES);
  uniforms.uSelectedFaceCount.value = count;
  for (let i = 0; i < count; i += 1) {
    uniforms.uSelectedFaces.value[i] = input.selectedFaceIds[i] ?? -1;
  }
  uniforms.uSelectedFaceColor.value.setHex(input.selectedFaceColorHex);
  uniforms.uHoveredFaceId.value = input.hoveredFaceId ?? -1;
  uniforms.uHoveredFaceColor.value.setHex(input.hoveredFaceColorHex);
}
