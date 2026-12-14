import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_FEATURE_FLAGS,
  isFeatureEnabled,
  resetFeatureFlags,
  setFeatureFlagOverride,
  type CamStockBox,
  type CamTool,
} from '@3da/core';
import {
  CAM_SIMULATE_GPU_JOB_KIND,
  DEFAULT_CAM_TOOLS,
  createWebGL2HeightfieldSession,
  decodeRgbaHeightsToGrid,
  detectWebGL2OffscreenSupport,
  encodeNormalizedDepth24,
  simulateStockRemoval,
  type StockSimulationInput,
} from './index';

function makeBoxMesh(dx: number, dy: number, dz: number) {
  const hx = dx / 2;
  const hy = dy / 2;
  return {
    nodeId: 'body-1',
    positions: new Float32Array([
      -hx,
      -hy,
      0,
      hx,
      -hy,
      0,
      hx,
      hy,
      0,
      -hx,
      hy,
      0,
      -hx,
      -hy,
      dz,
      hx,
      -hy,
      dz,
      hx,
      hy,
      dz,
      -hx,
      hy,
      dz,
    ]),
    indices: new Uint32Array([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3,
      0, 4, 3, 4, 7,
    ]),
  };
}

class SoftwareHeightfieldWebGL2Mock {
  readonly VERTEX_SHADER = 0x8b31;
  readonly FRAGMENT_SHADER = 0x8b30;
  readonly COMPILE_STATUS = 0x8b81;
  readonly LINK_STATUS = 0x8b82;
  readonly ARRAY_BUFFER = 0x8892;
  readonly STATIC_DRAW = 0x88e4;
  readonly DYNAMIC_DRAW = 0x88e8;
  readonly FLOAT = 0x1406;
  readonly FRAMEBUFFER = 0x8d40;
  readonly TEXTURE_2D = 0x0de1;
  readonly TEXTURE_MIN_FILTER = 0x2801;
  readonly TEXTURE_MAG_FILTER = 0x2800;
  readonly TEXTURE_WRAP_S = 0x2802;
  readonly TEXTURE_WRAP_T = 0x2803;
  readonly NEAREST = 0x2600;
  readonly CLAMP_TO_EDGE = 0x812f;
  readonly RGBA8 = 0x8058;
  readonly RGBA = 0x1908;
  readonly UNSIGNED_BYTE = 0x1401;
  readonly COLOR_ATTACHMENT0 = 0x8ce0;
  readonly RENDERBUFFER = 0x8d41;
  readonly DEPTH_COMPONENT24 = 0x81a6;
  readonly DEPTH_ATTACHMENT = 0x8d00;
  readonly FRAMEBUFFER_COMPLETE = 0x8cd5;
  readonly BLEND = 0x0be2;
  readonly DEPTH_TEST = 0x0b71;
  readonly LESS = 0x0201;
  readonly COLOR_BUFFER_BIT = 0x4000;
  readonly DEPTH_BUFFER_BIT = 0x0100;
  readonly PACK_ALIGNMENT = 0x0d05;
  readonly TRIANGLE_STRIP = 0x0005;

  private nx = 0;
  private ny = 0;
  private rgba = new Uint8Array(0);
  private depth = new Float32Array(0);
  private stamps = new Float32Array(0);
  private uniforms = new Map<string, readonly number[]>();
  private nextUniformId = 1;
  private locToName = new Map<number, string>();

  createShader() {
    return {};
  }
  shaderSource() {}
  compileShader() {}
  getShaderParameter() {
    return true;
  }
  getShaderInfoLog() {
    return '';
  }
  deleteShader() {}
  createProgram() {
    return {};
  }
  attachShader() {}
  linkProgram() {}
  getProgramParameter() {
    return true;
  }
  getProgramInfoLog() {
    return '';
  }
  deleteProgram() {}
  createVertexArray() {
    return {};
  }
  bindVertexArray() {}
  createBuffer() {
    return {};
  }
  bindBuffer() {}
  bufferData(_target: number, data: Float32Array) {
    if (data.length !== 8) {
      this.stamps = new Float32Array(data);
    }
  }
  enableVertexAttribArray() {}
  vertexAttribPointer() {}
  vertexAttribDivisor() {}
  createFramebuffer() {
    return {};
  }
  bindFramebuffer() {}
  createTexture() {
    return {};
  }
  bindTexture() {}
  texParameteri() {}
  texImage2D(_t: number, _l: number, _ifmt: number, w: number, h: number) {
    this.nx = w;
    this.ny = h;
    this.rgba = new Uint8Array(w * h * 4);
    this.depth = new Float32Array(w * h).fill(1);
  }
  framebufferTexture2D() {}
  createRenderbuffer() {
    return {};
  }
  bindRenderbuffer() {}
  renderbufferStorage() {}
  framebufferRenderbuffer() {}
  checkFramebufferStatus() {
    return this.FRAMEBUFFER_COMPLETE;
  }
  viewport() {}
  disable() {}
  enable() {}
  depthMask() {}
  depthFunc() {}
  clearDepth() {}
  clearColor() {}
  clear() {
    this.rgba.fill(0);
    this.depth.fill(1);
  }
  useProgram() {}
  getUniformLocation(_p: unknown, name: string): number {
    const id = this.nextUniformId++;
    this.locToName.set(id, name);
    return id;
  }
  uniform1f(loc: number, v: number) {
    const name = this.locToName.get(loc);
    if (name) this.uniforms.set(name, [v]);
  }
  uniform1i(loc: number, v: number) {
    const name = this.locToName.get(loc);
    if (name) this.uniforms.set(name, [v]);
  }
  uniform2f(loc: number, x: number, y: number) {
    const name = this.locToName.get(loc);
    if (name) this.uniforms.set(name, [x, y]);
  }
  drawArraysInstanced(_mode: number, _first: number, _count: number, instanceCount: number) {
    const [minX = 0, minY = 0] = this.uniforms.get('uStockMin') ?? [];
    const [dx = 1, dy = 1] = this.uniforms.get('uCellStep') ?? [];
    const minZ = this.uniforms.get('uStockMinZ')?.[0] ?? 0;
    const maxZ = this.uniforms.get('uStockMaxZ')?.[0] ?? 10;
    const coverR = this.uniforms.get('uCoverRadius')?.[0] ?? 1;
    const profileR = this.uniforms.get('uProfileRadius')?.[0] ?? 1;
    const tanHalf = this.uniforms.get('uTanHalfAngle')?.[0] ?? 1;
    const toolKind = this.uniforms.get('uToolKind')?.[0] ?? 0;
    const span = Math.max(1e-5, maxZ - minZ);
    for (let s = 0; s < instanceCount; s += 1) {
      const px = this.stamps[s * 3] ?? 0;
      const py = this.stamps[s * 3 + 1] ?? 0;
      const pz = this.stamps[s * 3 + 2] ?? 0;
      for (let iy = 0; iy < this.ny; iy += 1) {
        const cy = minY + iy * dy;
        for (let ix = 0; ix < this.nx; ix += 1) {
          const cx = minX + ix * dx;
          const d = Math.hypot(cx - px, cy - py);
          if (d > coverR) continue;
          let zOff = 0;
          if (toolKind === 1) zOff = profileR - Math.sqrt(Math.max(0, profileR * profileR - d * d));
          else if (toolKind === 2) zOff = d / Math.max(0.1, tanHalf);
          const cutZ = Math.max(minZ, pz + zOff);
          if (cutZ >= maxZ) continue;
          const normZ = Math.max(0, Math.min(1, (cutZ - minZ) / span));
          const idx = iy * this.nx + ix;
          if (normZ < (this.depth[idx] ?? 1)) {
            this.depth[idx] = normZ;
            const [r, g, b] = encodeNormalizedDepth24(normZ);
            this.rgba[idx * 4] = r;
            this.rgba[idx * 4 + 1] = g;
            this.rgba[idx * 4 + 2] = b;
            this.rgba[idx * 4 + 3] = 255;
          }
        }
      }
    }
  }
  pixelStorei() {}
  readPixels(
    _x: number,
    _y: number,
    _w: number,
    _h: number,
    _f: number,
    _t: number,
    out: Uint8Array,
  ) {
    out.set(this.rgba);
  }
  deleteBuffer() {}
  deleteVertexArray() {}
  deleteTexture() {}
  deleteRenderbuffer() {}
  deleteFramebuffer() {}
  getExtension() {
    return { loseContext: () => {} };
  }
}

const SMALL_STOCK: CamStockBox = {
  min: { x: -12, y: -12, z: 0 },
  max: { x: 12, y: 12, z: 10 },
  wcsOriginMm: { x: 0, y: 0, z: 10 },
};

describe('C37 GPU heightfield simulation parity and feature flag', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('defaults camSimWorker to ON and allows explicit false and test overrides', () => {
    expect(DEFAULT_FEATURE_FLAGS.camSimWorker).toBe(true);
    expect(isFeatureEnabled('camSimWorker')).toBe(true);
    setFeatureFlagOverride('camSimWorker', false);
    expect(isFeatureEnabled('camSimWorker')).toBe(false);
    setFeatureFlagOverride('camSimWorker', true);
    expect(isFeatureEnabled('camSimWorker')).toBe(true);
    expect(CAM_SIMULATE_GPU_JOB_KIND).toBe('cam:simulate-gpu');
  });

  it('encodes and decodes 24-bit RGBA heights accurately while preserving untouched sentinels', () => {
    const rgba = new Uint8Array(4 * 4).fill(0);
    const [r, g, b] = encodeNormalizedDepth24(0.35);
    rgba[4] = r;
    rgba[5] = g;
    rgba[6] = b;
    rgba[7] = 255;
    const decoded = decodeRgbaHeightsToGrid(rgba, 2, 2, 0, 20);
    expect(decoded.heights[0]).toBe(20);
    expect(decoded.heights[1]).toBeCloseTo(7, 4);
    expect(decoded.dirtyRect).toEqual({ minX: 1, minY: 0, maxX: 1, maxY: 0 });
  });

  it('reports OffscreenCanvas support accurately in worker and fallback probes', () => {
    expect(detectWebGL2OffscreenSupport({ OffscreenCanvas: undefined })).toEqual({
      supported: false,
      reason: 'OffscreenCanvas unavailable',
    });
    class FakeOffscreen {
      width = 1;
      height = 1;
      getContext(id: string) {
        return id === 'webgl2'
          ? (new SoftwareHeightfieldWebGL2Mock() as unknown as WebGL2RenderingContext)
          : null;
      }
    }
    expect(
      detectWebGL2OffscreenSupport({
        OffscreenCanvas: FakeOffscreen as unknown as NonNullable<
          Parameters<typeof detectWebGL2OffscreenSupport>[0]
        >['OffscreenCanvas'],
      }),
    ).toEqual({ supported: true });
  });

  it('matches CPU simulateStockRemoval heightfield, stats, and warnings across flat/ball/vbit tools', () => {
    class FakeOffscreen {
      width = 1;
      height = 1;
      getContext(id: string) {
        return id === 'webgl2'
          ? (new SoftwareHeightfieldWebGL2Mock() as unknown as WebGL2RenderingContext)
          : null;
      }
    }
    const flatTool = DEFAULT_CAM_TOOLS[0] as CamTool;
    const ballTool = DEFAULT_CAM_TOOLS.find((t) => t.kind === 'ball') ?? flatTool;
    const vbitTool = DEFAULT_CAM_TOOLS.find((t) => t.kind === 'vbit') ?? flatTool;
    const session = createWebGL2HeightfieldSession({
      OffscreenCanvas: FakeOffscreen as unknown as NonNullable<
        Parameters<typeof createWebGL2HeightfieldSession>[0]
      >['OffscreenCanvas'],
    });

    for (const tool of [flatTool, ballTool, vbitTool]) {
      const input: StockSimulationInput = {
        stock: SMALL_STOCK,
        meshes: [makeBoxMesh(14, 14, 6)],
        tool,
        fixturePreset: 'hobby-mod-vise',
        gridSize: 20,
        progress01: 1,
        segments: [
          { start: { x: -4, y: 0, z: 12 }, end: { x: -4, y: 0, z: 4 }, kind: 'plunge' },
          { start: { x: -4, y: 0, z: 4 }, end: { x: 4, y: 0, z: 4 }, kind: 'feed' },
          { start: { x: 4, y: 0, z: 6 }, end: { x: 4, y: 8, z: 6 }, kind: 'rapid' },
          { start: { x: 4, y: 8, z: 6 }, end: { x: 4, y: -30, z: 1 }, kind: 'feed' },
        ],
      };
      const cpu = simulateStockRemoval(input);
      const gpu = session.simulate(input);
      expect(gpu).not.toBeNull();
      if (!gpu) continue;
      expect(gpu.simBackend).toBe('webgl2-worker');
      expect(gpu.removedPct).toBeCloseTo(cpu.removedPct, 2);
      expect(gpu.rapidCollisions).toBe(cpu.rapidCollisions);
      expect(gpu.gouges).toBe(cpu.gouges);
      expect(gpu.fixtureCollisions).toBe(cpu.fixtureCollisions);
      expect(gpu.stickoutWarnings).toBe(cpu.stickoutWarnings);
      expect(gpu.heightfield.dirtyRect).toEqual(cpu.heightfield.dirtyRect);
      expect(gpu.warnings.length).toBe(cpu.warnings.length);
      for (let i = 0; i < cpu.heightfield.heights.length; i += 1) {
        expect(gpu.heightfield.heights[i]).toBeCloseTo(cpu.heightfield.heights[i] ?? 0, 3);
      }
    }
    session.dispose();
  });

  it('disposes and returns null cleanly when WebGL2 context is lost before or during readback', () => {
    let contextLost = false;
    class ContextLossGlMock extends SoftwareHeightfieldWebGL2Mock {
      isContextLost() {
        return contextLost;
      }
      override readPixels(
        x: number,
        y: number,
        w: number,
        h: number,
        fmt: number,
        type: number,
        dst: Uint8Array,
      ) {
        if (contextLost) {
          dst.fill(0);
          return;
        }
        super.readPixels(x, y, w, h, fmt, type, dst);
      }
    }
    const glInstances: ContextLossGlMock[] = [];
    class FakeOffscreen {
      width = 1;
      height = 1;
      getContext(id: string) {
        if (id !== 'webgl2') return null;
        const gl = new ContextLossGlMock();
        glInstances.push(gl);
        return gl as unknown as WebGL2RenderingContext;
      }
    }
    const session = createWebGL2HeightfieldSession({
      OffscreenCanvas: FakeOffscreen as unknown as NonNullable<
        Parameters<typeof createWebGL2HeightfieldSession>[0]
      >['OffscreenCanvas'],
    });
    const input: StockSimulationInput = {
      stock: SMALL_STOCK,
      meshes: [makeBoxMesh(14, 14, 6)],
      tool: DEFAULT_CAM_TOOLS[0] as CamTool,
      gridSize: 16,
      progress01: 1,
      segments: [{ start: { x: -2, y: 0, z: 6 }, end: { x: 2, y: 0, z: 6 }, kind: 'feed' }],
    };

    expect(session.simulate(input)).not.toBeNull();
    expect(glInstances).toHaveLength(1);

    // Case 1: context already lost before simulate() -> disposes stale session and recreates cleanly.
    contextLost = true;
    const lostDuringReadback = session.simulate(input);
    expect(lostDuringReadback).toBeNull();
    expect(glInstances).toHaveLength(2);

    // Case 2: context recovers on next call.
    contextLost = false;
    const recovered = session.simulate(input);
    expect(recovered?.simBackend).toBe('webgl2-worker');
    expect(glInstances).toHaveLength(3);

    // Case 3: context flips lost during readPixels -> returns null instead of corrupt all-zero grid.
    class ReadbackLossGlMock extends ContextLossGlMock {
      override readPixels(
        x: number,
        y: number,
        w: number,
        h: number,
        fmt: number,
        type: number,
        dst: Uint8Array,
      ) {
        contextLost = true;
        super.readPixels(x, y, w, h, fmt, type, dst);
      }
    }
    class FakeReadbackLossOffscreen {
      width = 1;
      height = 1;
      getContext(id: string) {
        return id === 'webgl2'
          ? (new ReadbackLossGlMock() as unknown as WebGL2RenderingContext)
          : null;
      }
    }
    contextLost = false;
    const readbackSession = createWebGL2HeightfieldSession({
      OffscreenCanvas: FakeReadbackLossOffscreen as unknown as NonNullable<
        Parameters<typeof createWebGL2HeightfieldSession>[0]
      >['OffscreenCanvas'],
    });
    expect(readbackSession.simulate(input)).toBeNull();
    session.dispose();
    readbackSession.dispose();
  });
});
