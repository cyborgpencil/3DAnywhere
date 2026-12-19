import type { CamStockBox, CamTool } from '@3da/core';
import type { CamHeightfieldDirtyBounds, SimGridDims } from './stockSim';

const DEPTH_24_MAX = 16_777_215;

export type OffscreenCanvasLike = {
  width: number;
  height: number;
  getContext: (
    contextId: 'webgl2',
    options?: WebGLContextAttributes,
  ) => WebGL2RenderingContext | null;
};

export type OffscreenScopeLike = {
  readonly OffscreenCanvas?:
    (new (width: number, height: number) => OffscreenCanvasLike) | undefined;
};

export type GpuHeightfieldResources = {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: OffscreenCanvasLike;
  readonly program: WebGLProgram;
  readonly vao: WebGLVertexArrayObject;
  readonly quadVbo: WebGLBuffer;
  readonly stampVbo: WebGLBuffer;
  readonly fbo: WebGLFramebuffer;
  readonly colorTex: WebGLTexture;
  readonly depthRb: WebGLRenderbuffer;
  nx: number;
  ny: number;
  rgba: Uint8Array;
};

/** Encodes a normalized `[0, 1]` height ratio into 24-bit `[R, G, B]` byte channels. */
export function encodeNormalizedDepth24(norm01: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, norm01));
  const u24 = Math.max(0, Math.min(DEPTH_24_MAX, Math.round(clamped * DEPTH_24_MAX)));
  return [(u24 >> 16) & 255, (u24 >> 8) & 255, u24 & 255];
}

/** Decodes WebGL2 `RGBA8` readback bytes (`a === 0` untouched sentinel) to heightfield arrays. */
export function decodeRgbaHeightsToGrid(
  rgba: Uint8Array,
  nx: number,
  ny: number,
  minZ: number,
  maxZ: number,
): { readonly heights: Float32Array; readonly dirtyRect: CamHeightfieldDirtyBounds | null } {
  const heights = new Float32Array(nx * ny);
  const span = maxZ - minZ;
  let dirty: CamHeightfieldDirtyBounds | null = null;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const i = iy * nx + ix;
      const p4 = i * 4;
      if ((rgba[p4 + 3] ?? 0) === 0) {
        heights[i] = maxZ;
        continue;
      }
      const r = rgba[p4] ?? 0;
      const g = rgba[p4 + 1] ?? 0;
      const b = rgba[p4 + 2] ?? 0;
      const u24 = (r << 16) | (g << 8) | b;
      heights[i] = minZ + (u24 / DEPTH_24_MAX) * span;
      dirty = dirty
        ? {
            minX: Math.min(dirty.minX, ix),
            minY: Math.min(dirty.minY, iy),
            maxX: Math.max(dirty.maxX, ix),
            maxY: Math.max(dirty.maxY, iy),
          }
        : { minX: ix, minY: iy, maxX: ix, maxY: iy };
    }
  }
  return { heights, dirtyRect: dirty };
}

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 aStamp;
uniform vec2 uStockMin;
uniform vec2 uCellStep;
uniform vec2 uGridSize;
uniform float uStampHalfSpan;
out vec3 vStamp;
void main() {
  vec2 world = aStamp.xy + aCorner * uStampHalfSpan;
  vec2 pix = (world - uStockMin) / uCellStep + vec2(0.5);
  vec2 ndc = (pix / uGridSize) * 2.0 - 1.0;
  vStamp = aStamp;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uStockMin;
uniform vec2 uCellStep;
uniform float uStockMinZ;
uniform float uStockMaxZ;
uniform float uCoverRadius;
uniform float uProfileRadius;
uniform float uTipRadius;
uniform float uCornerRadius;
uniform float uTanHalfAngle;
uniform int uToolKind;
in vec3 vStamp;
out vec4 fragColor;
void main() {
  float cx = uStockMin.x + (gl_FragCoord.x - 0.5) * uCellStep.x;
  float cy = uStockMin.y + (gl_FragCoord.y - 0.5) * uCellStep.y;
  float d = length(vec2(cx - vStamp.x, cy - vStamp.y));
  if (d > uCoverRadius) discard;
  float zOff = 0.0;
  if (uToolKind == 1) {
    zOff = uProfileRadius - sqrt(max(0.0, uProfileRadius * uProfileRadius - d * d));
  } else if (uToolKind == 2) {
    zOff = max(0.0, d - uTipRadius) / max(0.05, uTanHalfAngle);
  } else if (uToolKind == 3) {
    float flatR = max(0.0, uProfileRadius - uCornerRadius);
    if (d > flatR) {
      float dd = min(uCornerRadius, d - flatR);
      zOff = uCornerRadius - sqrt(max(0.0, uCornerRadius * uCornerRadius - dd * dd));
    }
  } else if (uToolKind == 4) {
    if (uTipRadius > 0.0 && d <= uTipRadius) {
      zOff = uTipRadius - sqrt(max(0.0, uTipRadius * uTipRadius - d * d));
    } else {
      zOff = uTipRadius + max(0.0, d - uTipRadius) / max(0.05, uTanHalfAngle);
    }
  }
  float cutZ = max(uStockMinZ, vStamp.z + zOff);
  if (cutZ >= uStockMaxZ) discard;
  float span = max(0.00001, uStockMaxZ - uStockMinZ);
  float normZ = clamp((cutZ - uStockMinZ) / span, 0.0, 1.0);
  gl_FragDepth = normZ;
  int u24 = clamp(int(floor(normZ * 16777215.0 + 0.5)), 0, 16777215);
  int rByte = (u24 >> 16) & 255;
  int gByte = (u24 >> 8) & 255;
  int bByte = u24 & 255;
  fragColor = vec4(float(rByte) / 255.0, float(gByte) / 255.0, float(bByte) / 255.0, 1.0);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to create WebGL2 shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? 'unknown error';
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function linkProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const program = gl.createProgram();
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) ?? 'unknown link error';
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${info}`);
  }
  return program;
}

/** Allocates retained WebGL2 program, VAO, buffers, and FBO attachments on the offscreen canvas. */
export function createGpuHeightfieldResources(
  canvas: OffscreenCanvasLike,
): GpuHeightfieldResources {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: true,
    stencil: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error('WebGL2 context unavailable');
  const program = linkProgram(gl);
  const vao = gl.createVertexArray();
  const quadVbo = gl.createBuffer();
  const stampVbo = gl.createBuffer();
  const fbo = gl.createFramebuffer();
  const colorTex = gl.createTexture();
  const depthRb = gl.createRenderbuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, stampVbo);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 12, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null);
  return {
    gl,
    canvas,
    program,
    vao,
    quadVbo,
    stampVbo,
    fbo,
    colorTex,
    depthRb,
    nx: 0,
    ny: 0,
    rgba: new Uint8Array(0),
  };
}

/** Updates tool geometry uniforms without clearing the active FBO (for multi-tool G-code). */
export function applyGpuToolUniforms(
  res: GpuHeightfieldResources,
  dims: SimGridDims,
  tool: CamTool,
): void {
  const { gl, program } = res;
  const coverR = Math.max(0.2, tool.diameterMm / 2);
  const profileR = Math.max(0.05, tool.diameterMm / 2);
  const isTapered = tool.kind === 'tapered';
  const tipR = isTapered
    ? Math.min(
        profileR,
        Math.max(
          0,
          tool.tipDiameterMm !== undefined && tool.tipDiameterMm > 0
            ? tool.tipDiameterMm / 2
            : Math.min(profileR * 0.35, 0.25),
        ),
      )
    : Math.max(0, (tool.tipDiameterMm ?? 0) / 2);
  const cornerR = Math.min(
    profileR,
    Math.max(
      0,
      tool.cornerRadiusMm !== undefined ? tool.cornerRadiusMm : Math.min(profileR * 0.25, 0.8),
    ),
  );
  const pad = Math.max(dims.dx, dims.dy) + 0.05;
  const toolKind =
    tool.kind === 'ball'
      ? 1
      : tool.kind === 'flat' || tool.kind === 'drill' || tool.kind === 'thread'
        ? 0
        : tool.kind === 'bull'
          ? 3
          : isTapered
            ? 4
            : 2;
  const tanHalf = isTapered
    ? Math.max(0.05, Math.tan(((tool.taperAngleDeg ?? 5.4) * Math.PI) / 180))
    : Math.max(0.05, Math.tan(((tool.tipAngleDeg ?? 60) * Math.PI) / 360));
  gl.uniform1f(gl.getUniformLocation(program, 'uStampHalfSpan'), coverR + pad);
  gl.uniform1f(gl.getUniformLocation(program, 'uCoverRadius'), coverR);
  gl.uniform1f(gl.getUniformLocation(program, 'uProfileRadius'), profileR);
  gl.uniform1f(gl.getUniformLocation(program, 'uTipRadius'), tipR);
  gl.uniform1f(gl.getUniformLocation(program, 'uCornerRadius'), cornerR);
  gl.uniform1f(gl.getUniformLocation(program, 'uTanHalfAngle'), tanHalf);
  gl.uniform1i(gl.getUniformLocation(program, 'uToolKind'), toolKind);
}

/** Prepares and clears the FBO plus tool uniforms for a GPU heightfield simulation pass. */
export function prepareGpuPass(
  res: GpuHeightfieldResources,
  stock: CamStockBox,
  dims: SimGridDims,
  tool: CamTool,
): void {
  const { gl, program } = res;
  if (res.nx !== dims.nx || res.ny !== dims.ny || res.rgba.length !== dims.nx * dims.ny * 4) {
    res.canvas.width = dims.nx;
    res.canvas.height = dims.ny;
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
    gl.bindTexture(gl.TEXTURE_2D, res.colorTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, dims.nx, dims.ny, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, res.colorTex, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, res.depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, dims.nx, dims.ny);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, res.depthRb);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Incomplete WebGL2 FBO status: ${String(status)}`);
    }
    res.nx = dims.nx;
    res.ny = dims.ny;
    res.rgba = new Uint8Array(dims.nx * dims.ny * 4);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
  gl.viewport(0, 0, dims.nx, dims.ny);
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.depthFunc(gl.LESS);
  gl.clearDepth(1.0);
  gl.clearColor(1.0, 1.0, 1.0, 0.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);
  gl.uniform2f(gl.getUniformLocation(program, 'uStockMin'), stock.min.x, stock.min.y);
  gl.uniform2f(gl.getUniformLocation(program, 'uCellStep'), dims.dx, dims.dy);
  gl.uniform2f(gl.getUniformLocation(program, 'uGridSize'), dims.nx, dims.ny);
  gl.uniform1f(gl.getUniformLocation(program, 'uStockMinZ'), stock.min.z);
  gl.uniform1f(gl.getUniformLocation(program, 'uStockMaxZ'), stock.max.z);
  applyGpuToolUniforms(res, dims, tool);
}

/** Draws queued instanced stamps onto the active FBO without clearing. */
export function flushGpuStamps(res: GpuHeightfieldResources, stamps: number[]): void {
  if (stamps.length === 0) return;
  const { gl, vao, stampVbo } = res;
  const data = new Float32Array(stamps);
  stamps.length = 0;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, stampVbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / 3);
  gl.bindVertexArray(null);
}

/** Reads the `RGBA8` FBO back and decodes Z heights + dirty rectangle. */
export function readGpuHeightfieldGrid(res: GpuHeightfieldResources, stock: CamStockBox) {
  const { gl, nx, ny, rgba } = res;
  gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
  gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  return decodeRgbaHeightsToGrid(rgba, nx, ny, stock.min.z, stock.max.z);
}

/** Releases all allocated WebGL2 heightfield resources and loses the context cleanly. */
export function disposeGpuHeightfieldResources(res: GpuHeightfieldResources): void {
  const { gl } = res;
  gl.deleteBuffer(res.quadVbo);
  gl.deleteBuffer(res.stampVbo);
  gl.deleteVertexArray(res.vao);
  gl.deleteTexture(res.colorTex);
  gl.deleteRenderbuffer(res.depthRb);
  gl.deleteFramebuffer(res.fbo);
  gl.deleteProgram(res.program);
  if (typeof gl.getExtension === 'function') {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
