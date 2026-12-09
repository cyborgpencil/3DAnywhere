import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  IMPORT_MAX_3MF_NESTING,
  ImportSafetyError,
  assertInputSize,
  assertSafeXml,
  assertSafeZipPath,
  assertTriangleCount,
  assertUnzippedBudget,
} from '../safety/caps';
import type { ImportedMesh } from '../stl/stlCodec';

const UNIT_TO_MM: Readonly<Record<string, number>> = {
  micron: 0.001,
  millimeter: 1,
  centimetre: 10,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000,
};

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
`;

const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model" Id="rel0"/>
</Relationships>
`;

function unzipSafe(bytes: Uint8Array): Record<string, Uint8Array> {
  assertInputSize(bytes, '3MF');
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new ImportSafetyError('corrupt', 'The 3MF archive could not be read.');
  }
  let unzipped = 0;
  for (const [path, data] of Object.entries(files)) {
    assertSafeZipPath(path);
    unzipped += data.byteLength;
    assertUnzippedBudget(bytes.byteLength, unzipped, '3MF');
  }
  return files;
}

function findModelXml(files: Record<string, Uint8Array>): string {
  const names = Object.keys(files);
  const modelPath =
    names.find((name) => name.replaceAll('\\', '/').toLowerCase().endsWith('3dmodel.model')) ??
    names.find((name) => name.replaceAll('\\', '/').toLowerCase().endsWith('.model'));
  if (modelPath === undefined) {
    throw new ImportSafetyError('corrupt', 'The 3MF file has no 3D model.');
  }
  const data = files[modelPath];
  if (!data) {
    throw new ImportSafetyError('corrupt', 'The 3MF model part is missing.');
  }
  const xml = strFromU8(data);
  assertSafeXml(xml);
  return xml;
}

function unitScale(xml: string): number {
  const match = /unit\s*=\s*"([a-z]+)"/i.exec(xml);
  const unit = (match?.[1] ?? 'millimeter').toLowerCase();
  const scale = UNIT_TO_MM[unit];
  if (scale === undefined) {
    throw new ImportSafetyError('unsupported', `Unsupported 3MF unit "${unit}".`);
  }
  return scale;
}

function parseVertices(xml: string, scale: number): number[] {
  const positions: number[] = [];
  const pattern = /<vertex\b[^>]*\bx="([^"]+)"[^>]*\by="([^"]+)"[^>]*\bz="([^"]+)"/gi;
  let match = pattern.exec(xml);
  while (match) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    const z = Number(match[3]);
    if (![x, y, z].every(Number.isFinite)) {
      throw new ImportSafetyError('corrupt', 'The 3MF model has a non-numeric vertex.');
    }
    positions.push(x * scale, y * scale, z * scale);
    match = pattern.exec(xml);
  }
  return positions;
}

function parseTriangles(xml: string, vertexCount: number): number[] {
  const indices: number[] = [];
  const pattern = /<triangle\b[^>]*\bv1="([^"]+)"[^>]*\bv2="([^"]+)"[^>]*\bv3="([^"]+)"/gi;
  let match = pattern.exec(xml);
  while (match) {
    const a = Number(match[1]);
    const b = Number(match[2]);
    const c = Number(match[3]);
    if (![a, b, c].every((value) => Number.isInteger(value) && value >= 0 && value < vertexCount)) {
      throw new ImportSafetyError('corrupt', 'The 3MF model has an out-of-range triangle.');
    }
    indices.push(a, b, c);
    match = pattern.exec(xml);
  }
  return indices;
}

function assertComponentNesting(xml: string): void {
  const components = xml.match(/<component\b/gi)?.length ?? 0;
  if (components > IMPORT_MAX_3MF_NESTING) {
    throw new ImportSafetyError(
      'nesting',
      `The 3MF component nesting exceeds ${String(IMPORT_MAX_3MF_NESTING)}.`,
    );
  }
}

/** Parses a 3MF package into a millimetre mesh, applying the file's unit. */
export function parseThreeMf(bytes: Uint8Array): ImportedMesh {
  const files = unzipSafe(bytes);
  const xml = findModelXml(files);
  assertComponentNesting(xml);
  const scale = unitScale(xml);
  const positions = parseVertices(xml, scale);
  const indices = parseTriangles(xml, positions.length / 3);
  const triangleCount = indices.length / 3;
  if (triangleCount === 0) {
    throw new ImportSafetyError('corrupt', 'The 3MF model does not contain a mesh.');
  }
  assertTriangleCount(triangleCount);
  return {
    positionsMm: new Float32Array(positions),
    indices: new Uint32Array(indices),
    triangleCount,
    unitsAssumed: 'mm',
  };
}

function escapeAttr(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

function normalizeThreeMfHex(hex: string | undefined): string | null {
  if (!hex) return null;
  const trimmed = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : null;
}

function buildThreeMfPalette(
  meshesLength: number,
  colorsHex: readonly (string | undefined)[] | undefined,
): { readonly palette: readonly string[]; readonly objectMaterials: readonly (number | null)[] } {
  const palette: string[] = [];
  const paletteIndexByHex = new Map<string, number>();
  const objectMaterials: (number | null)[] = [];
  for (let i = 0; i < meshesLength; i += 1) {
    const hex = normalizeThreeMfHex(colorsHex?.[i]);
    if (!hex) {
      objectMaterials.push(null);
      continue;
    }
    let idx = paletteIndexByHex.get(hex);
    if (idx === undefined) {
      idx = palette.length;
      palette.push(hex);
      paletteIndexByHex.set(hex, idx);
    }
    objectMaterials.push(idx);
  }
  return { palette, objectMaterials };
}

/** Packs one or more millimetre meshes into a 3MF zip, optionally with `<basematerials>` colors. */
export function writeThreeMf(
  meshes: readonly ImportedMesh[],
  objectName = 'Part',
  colorsHex?: readonly (string | undefined)[],
): Uint8Array {
  const { palette, objectMaterials } = buildThreeMfPalette(meshes.length, colorsHex);
  const hasMaterials = palette.length > 0;
  const materialResourceId = 1;
  const baseMaterialsBlock = hasMaterials
    ? `    <basematerials id="${String(materialResourceId)}">\n${palette
        .map((hex, i) => `      <base name="Material ${String(i + 1)}" displaycolor="${hex}"/>`)
        .join('\n')}\n    </basematerials>\n`
    : '';
  const objects: string[] = [];
  const items: string[] = [];
  let nextId = hasMaterials ? 2 : 1;
  let totalTriangles = 0;
  for (let mIdx = 0; mIdx < meshes.length; mIdx += 1) {
    const mesh = meshes[mIdx];
    if (!mesh) continue;
    totalTriangles += mesh.triangleCount;
    const vertices: string[] = [];
    const count = mesh.positionsMm.length / 3;
    for (let i = 0; i < count; i += 1) {
      const x = mesh.positionsMm[i * 3] ?? 0;
      const y = mesh.positionsMm[i * 3 + 1] ?? 0;
      const z = mesh.positionsMm[i * 3 + 2] ?? 0;
      vertices.push(`        <vertex x="${String(x)}" y="${String(y)}" z="${String(z)}"/>`);
    }
    const triangles: string[] = [];
    for (let t = 0; t + 2 < mesh.indices.length; t += 3) {
      const a = mesh.indices[t] ?? 0;
      const b = mesh.indices[t + 1] ?? 0;
      const c = mesh.indices[t + 2] ?? 0;
      triangles.push(`        <triangle v1="${String(a)}" v2="${String(b)}" v3="${String(c)}"/>`);
    }
    const matIdx = objectMaterials[mIdx];
    const matAttrs =
      matIdx !== null && matIdx !== undefined
        ? ` pid="${String(materialResourceId)}" pindex="${String(matIdx)}"`
        : '';
    objects.push(
      `    <object id="${String(nextId)}" type="model" name="${escapeAttr(objectName)}"${matAttrs}>
      <mesh>
        <vertices>
${vertices.join('\n')}
        </vertices>
        <triangles>
${triangles.join('\n')}
        </triangles>
      </mesh>
    </object>`,
    );
    items.push(`    <item objectid="${String(nextId)}"/>`);
    nextId += 1;
  }
  assertTriangleCount(totalTriangles);
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <resources>
${baseMaterialsBlock}${objects.join('\n')}
  </resources>
  <build>
${items.join('\n')}
  </build>
</model>
`;
  return zipSync({
    '[Content_Types].xml': strToU8(CONTENT_TYPES),
    '_rels/.rels': strToU8(RELS),
    '3D/3dmodel.model': strToU8(model),
  });
}
