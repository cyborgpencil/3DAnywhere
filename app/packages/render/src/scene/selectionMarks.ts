import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Points,
  ShaderMaterial,
  Uint32BufferAttribute,
  type Object3D,
} from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import {
  bodyOutlineSegments,
  bodySelectionMarks,
  marksEmpty,
  type SelectMode,
} from './selectionMarksData';
import { BODY_OUTLINE_ORANGE, type ModelSelectionRef, type WorldSolidMesh } from './worldSolids';

/** Design colors (design/mesh-mode/ frames). */
export const MARK_ACCENT = 0x2ec4c6;
export { BODY_OUTLINE_ORANGE };
const MARK_INK = 0x1b1f23;
const MARK_PAPER = 0xe9ecef;
const WHITE = 0xffffff;
/** Drawn after the bodies so marks sit on top of the faces they belong to. */
const MARK_RENDER_ORDER = 10;

/** One dot look: radius and stroke width in CSS px, like the SVG frames. */
export type DotStyle = {
  readonly radius: number;
  readonly fill: number;
  readonly fillAlpha: number;
  readonly stroke: number;
  readonly strokeAlpha: number;
  readonly strokeWidth: number;
};

export const DOT_STYLES = {
  vertex: {
    radius: 3.2,
    fill: MARK_INK,
    fillAlpha: 0.8,
    stroke: MARK_PAPER,
    strokeAlpha: 0.8,
    strokeWidth: 1,
  },
  vertexSelected: {
    radius: 5.4,
    fill: MARK_ACCENT,
    fillAlpha: 1,
    stroke: WHITE,
    strokeAlpha: 1,
    strokeWidth: 1.6,
  },
  vertexHalo: {
    radius: 8.5,
    fill: WHITE,
    fillAlpha: 0.25,
    stroke: WHITE,
    strokeAlpha: 0,
    strokeWidth: 0,
  },
  vertexHovered: {
    radius: 5.2,
    fill: MARK_PAPER,
    fillAlpha: 1,
    stroke: MARK_ACCENT,
    strokeAlpha: 1,
    strokeWidth: 1.8,
  },
  edgeEnd: {
    radius: 2.6,
    fill: WHITE,
    fillAlpha: 1,
    stroke: MARK_ACCENT,
    strokeAlpha: 1,
    strokeWidth: 1.4,
  },
} as const satisfies Record<string, DotStyle>;

/** One line look: width in CSS px. */
export type LineStyle = {
  readonly color: number;
  readonly opacity: number;
  readonly width: number;
};

export const LINE_STYLES = {
  bodySelected: { color: BODY_OUTLINE_ORANGE, opacity: 1, width: 3.4 },
  bodyHiddenGhost: { color: BODY_OUTLINE_ORANGE, opacity: 0.78, width: 2.6 },
  edgeSelected: { color: MARK_ACCENT, opacity: 1, width: 3.6 },
  edgeHovered: { color: WHITE, opacity: 0.55, width: 6.5 },
  faceSelected: { color: MARK_ACCENT, opacity: 1, width: 2.6 },
  faceHovered: { color: MARK_PAPER, opacity: 1, width: 1.8 },
} as const satisfies Record<string, LineStyle>;

const DOT_VERTEX = /* glsl */ `
uniform float uSize;
uniform float uLiftMm;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // Lift toward the camera a little so a corner dot wins over its own faces, but not so
  // much that corners hidden behind the body show through.
  mv.z += uLiftMm;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize;
}`;

const DOT_FRAGMENT = /* glsl */ `
uniform float uSize;
uniform float uRadius;
uniform float uStrokeWidth;
uniform vec3 uFill;
uniform float uFillAlpha;
uniform vec3 uStroke;
uniform float uStrokeAlpha;
void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * uSize;
  float outer = uRadius + uStrokeWidth * 0.5;
  if (d > outer + 0.5) discard;
  float edge = clamp(outer + 0.5 - d, 0.0, 1.0);
  bool inside = d < uRadius - uStrokeWidth * 0.5;
  vec3 rgb = inside ? uFill : uStroke;
  float a = inside ? uFillAlpha : uStrokeAlpha;
  gl_FragColor = vec4(rgb, a * edge);
}`;

export type SelectionMarksInput = {
  readonly solids: readonly WorldSolidMesh[];
  readonly selected: readonly ModelSelectionRef[];
  readonly hovered: readonly ModelSelectionRef[];
  readonly mode: SelectMode;
  /** X-ray: marks show through the bodies. */
  readonly xray: boolean;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly pixelRatio: number;
  /** Hidden bodies selected in Outliner: drawn as persistent orange ghost outlines without unhiding. */
  readonly ghostOutlines?: readonly WorldSolidMesh[] | undefined;
};

/** Round, ringed screen-size dots (no textures, so no DOM is needed). */
export function createDots(
  points: Float32Array,
  style: DotStyle,
  pixelRatio: number,
  xray: boolean,
  liftMm = 0,
): Points {
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(points, 3));
  const r = pixelRatio;
  const material = new ShaderMaterial({
    vertexShader: DOT_VERTEX,
    fragmentShader: DOT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: !xray,
    uniforms: {
      uLiftMm: { value: liftMm },
      uSize: { value: Math.ceil((style.radius + style.strokeWidth / 2 + 1) * 2 * r) },
      uRadius: { value: style.radius * r },
      uStrokeWidth: { value: style.strokeWidth * r },
      uFill: { value: new Color(style.fill) },
      uFillAlpha: { value: style.fillAlpha },
      uStroke: { value: new Color(style.stroke) },
      uStrokeAlpha: { value: style.strokeAlpha },
    },
  });
  const dots = new Points(geom, material);
  dots.renderOrder = MARK_RENDER_ORDER + 1;
  return dots;
}

/** Screen-width lines (three's fat lines; 1 px is all plain WebGL lines can do). */
export function createFatLines(
  segments: Float32Array,
  style: LineStyle,
  viewport: { readonly width: number; readonly height: number },
  xray: boolean,
  dashed = false,
): LineSegments2 {
  const geom = new LineSegmentsGeometry();
  geom.setPositions(segments);
  const material = new LineMaterial({
    color: style.color,
    linewidth: style.width,
    transparent: true,
    opacity: style.opacity,
    depthWrite: false,
    depthTest: !xray,
    ...(dashed ? { dashed: true, dashSize: 5, gapSize: 3 } : {}),
  });
  material.resolution.set(Math.max(1, viewport.width), Math.max(1, viewport.height));
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
  material.polygonOffsetUnits = -4;
  const lines = new LineSegments2(geom, material);
  if (dashed) lines.computeLineDistances();
  lines.renderOrder = MARK_RENDER_ORDER;
  return lines;
}

function addHiddenGhostMesh(group: Object3D, solid: WorldSolidMesh): void {
  const { positionsMm, indices } = solid.mesh;
  if (positionsMm.length < 9 || indices.length < 3) return;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positionsMm, 3));
  geom.setIndex(new Uint32BufferAttribute(indices, 1));
  const mat = new MeshBasicMaterial({
    color: BODY_OUTLINE_ORANGE,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    depthTest: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(geom, mat);
  mesh.renderOrder = MARK_RENDER_ORDER;
  group.add(mesh);
}

/** View-space lift for a body's dots: 0.5% of its bounding-box diagonal. */
export function dotLiftMm(positionsMm: Float32Array): number {
  if (positionsMm.length < 3) return 0;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < positionsMm.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const v = positionsMm[i + k] ?? 0;
      if (v < (lo[k] ?? 0)) lo[k] = v;
      if (v > (hi[k] ?? 0)) hi[k] = v;
    }
  }
  const d = Math.hypot(
    (hi[0] ?? 0) - (lo[0] ?? 0),
    (hi[1] ?? 0) - (lo[1] ?? 0),
    (hi[2] ?? 0) - (lo[2] ?? 0),
  );
  return d * 0.005;
}

/**
 * Builds the vertex dots, edge and face highlight marks for every body into `group`.
 * These are small highlight-only objects rebuilt when hover, selection or the select mode
 * change; body geometry is never touched.
 */
export function buildSelectionMarks(group: Object3D, input: SelectionMarksInput): void {
  const { pixelRatio: pr, viewport: vp, xray } = input;
  for (const solid of input.solids) {
    const m = bodySelectionMarks(solid, input.mode, input.selected, input.hovered);
    if (marksEmpty(m)) continue;
    const body = new Group();
    body.name = `marks-${solid.handleId}`;
    const lines: [Float32Array, LineStyle][] = [
      [m.selectedBodyOutline, LINE_STYLES.bodySelected],
      [m.hoveredFaceOutline, LINE_STYLES.faceHovered],
      [m.selectedFaceOutline, LINE_STYLES.faceSelected],
      [m.hoveredEdges, LINE_STYLES.edgeHovered],
      [m.selectedEdges, LINE_STYLES.edgeSelected],
    ];
    for (const [segments, style] of lines) {
      if (segments.length >= 6) body.add(createFatLines(segments, style, vp, xray));
    }
    const dots: [Float32Array, DotStyle][] = [
      [m.vertexDots, DOT_STYLES.vertex],
      [m.faceCenterDots, DOT_STYLES.vertex],
      [m.selectedEdgeEnds, DOT_STYLES.edgeEnd],
      [m.hoveredVertices, DOT_STYLES.vertexHalo],
      [m.hoveredVertices, DOT_STYLES.vertexHovered],
      [m.selectedVertices, DOT_STYLES.vertexSelected],
    ];
    const lift = dotLiftMm(solid.mesh.positionsMm);
    for (const [points, style] of dots) {
      if (points.length >= 3) body.add(createDots(points, style, pr, xray, lift));
    }
    group.add(body);
  }
  for (const solid of input.ghostOutlines ?? []) {
    const segments = bodyOutlineSegments(solid);
    if (segments.length < 6 && solid.mesh.positionsMm.length < 9) continue;
    const ghostGroup = new Group();
    ghostGroup.name = `ghost-outline-${solid.handleId}`;
    addHiddenGhostMesh(ghostGroup, solid);
    if (segments.length >= 6) {
      const lines = createFatLines(segments, LINE_STYLES.bodyHiddenGhost, vp, true, true);
      lines.renderOrder = MARK_RENDER_ORDER + 1;
      ghostGroup.add(lines);
    }
    group.add(ghostGroup);
  }
}

/** Keeps fat lines the right width after a canvas resize, without rebuilding them. */
export function resizeSelectionMarks(
  group: Object3D,
  viewport: { readonly width: number; readonly height: number },
): void {
  group.traverse((child) => {
    if (child instanceof LineSegments2) {
      child.material.resolution.set(Math.max(1, viewport.width), Math.max(1, viewport.height));
    }
  });
}
