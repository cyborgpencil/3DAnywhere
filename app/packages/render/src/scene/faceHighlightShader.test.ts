import { describe, expect, it } from 'vitest';
import { Color, MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from 'three';
import {
  attachFaceHighlightShader,
  MAX_HIGHLIGHT_FACES,
  updateFaceHighlightUniforms,
} from './faceHighlightShader';

describe('faceHighlightShader', () => {
  it('injects aFaceId attribute and uniform tinting on beforeCompile with a stable cache key', () => {
    const material = new MeshStandardMaterial({ vertexColors: false, color: 0xffffff });
    const uniforms = attachFaceHighlightShader(material, 0xc8ced4);
    expect(material.userData.faceHighlightUniforms).toBe(uniforms);
    expect(material.customProgramCacheKey()).toBe('3da-face-highlight-v1');

    const mockShader = {
      uniforms: {},
      vertexShader: 'void main() {\n#include <begin_vertex>\n}',
      fragmentShader: 'void main() {\n#include <color_fragment>\n}',
    } as unknown as WebGLProgramParametersWithUniforms;

    material.onBeforeCompile(mockShader, {} as never);
    expect(mockShader.vertexShader).toContain('attribute float aFaceId;');
    expect(mockShader.vertexShader).toContain('vFaceId = aFaceId;');
    expect(mockShader.fragmentShader).toContain('uniform float uHoveredFaceId;');
    expect(mockShader.fragmentShader).toContain('diffuseColor.rgb *= daTint;');
    expect(mockShader.uniforms.uBaseColor).toBe(uniforms.uBaseColor);
  });

  it('updates base color, body mode, selected faces (capped), and hover face in place', () => {
    const material = new MeshStandardMaterial();
    const uniforms = attachFaceHighlightShader(material);
    const overLimit = Array.from({ length: MAX_HIGHLIGHT_FACES + 5 }, (_, i) => i + 1);
    updateFaceHighlightUniforms(uniforms, {
      baseColorHex: 0xd94b4b,
      bodyMode: 2,
      bodyColorHex: 0x3d9c9e,
      selectedFaceIds: overLimit,
      selectedFaceColorHex: 0x87cace,
      hoveredFaceId: 7,
      hoveredFaceColorHex: 0xd4d9dd,
    });
    expect(uniforms.uBaseColor.value.getHex()).toBe(new Color(0xd94b4b).getHex());
    expect(uniforms.uBodyMode.value).toBe(2);
    expect(uniforms.uBodyColor.value.getHex()).toBe(new Color(0x3d9c9e).getHex());
    expect(uniforms.uSelectedFaceCount.value).toBe(MAX_HIGHLIGHT_FACES);
    expect(uniforms.uSelectedFaces.value[0]).toBe(1);
    expect(uniforms.uSelectedFaces.value[MAX_HIGHLIGHT_FACES - 1]).toBe(MAX_HIGHLIGHT_FACES);
    expect(uniforms.uHoveredFaceId.value).toBe(7);
  });
});
