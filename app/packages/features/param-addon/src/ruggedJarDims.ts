import type { GripPatternParams, GripResolvedSpec } from './gripPatternTypes';
import { readGripPatternParams } from './gripPatternFields';
import { resolveGripPattern, validateGripPattern } from './gripPatternPlan';
import { r3 } from './ruggedBoxDims';

export type RuggedJarLayoutMode = 'plate' | 'assembled';

export type RuggedJarDims = {
  readonly outerDiameter: number;
  readonly height: number;
  readonly wallThickness: number;
  readonly floorThickness: number;
  readonly lidHeight: number;
  readonly floorDomeHeight: number;
  readonly rimBevel: number;
  readonly layout: RuggedJarLayoutMode;
  readonly threadPitch: number;
  readonly threadTurns: number;
  readonly threadClearance: number;
  readonly includeGasket: boolean;
  readonly gasketGrooveWidth: number;
  readonly gasketGrooveDepth: number;
  readonly grip: GripPatternParams;
};

export type RuggedJarGeometry = {
  readonly outerR: number;
  readonly shellSolidOuterD: number;
  readonly lidCapT: number;
  readonly lidCavityDepth: number;
  readonly jarBodyHeight: number;
  readonly neckHeight: number;
  readonly jarTotalHeight: number;
  readonly rimBevelEff: number;
  readonly availThreadH: number;
  readonly effectiveTurns: number;
  readonly actualPitch: number;
  readonly threadDepth: number;
  readonly lidThreadMajorD: number;
  readonly lidThreadMinorD: number;
  readonly jarThreadMajorD: number;
  readonly jarThreadMinorD: number;
  readonly jarInnerD: number;
  readonly bevelTopD: number;
  readonly gasketOuterD: number;
  readonly gasketInnerD: number;
  readonly ringOuterD: number;
  readonly ringInnerD: number;
  readonly ringHeight: number;
  readonly jarGripSpec: GripResolvedSpec;
  readonly lidGripSpec: GripResolvedSpec;
  readonly warnings: readonly string[];
};

const num = (
  v: Readonly<Record<string, number | string | boolean>>,
  k: string,
  fb: number,
): number => {
  const raw = v[k];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fb;
};

/** Reads normalized `RuggedJarDims` from form values. */
export function readRuggedJarDims(
  v: Readonly<Record<string, number | string | boolean>>,
): RuggedJarDims {
  const rawGrip = readGripPatternParams(v);
  return {
    outerDiameter: num(v, 'outerDiameter', 56),
    height: num(v, 'height', 39.25),
    wallThickness: num(v, 'wallThickness', 2.4),
    floorThickness: num(v, 'floorThickness', 2.4),
    lidHeight: num(v, 'lidHeight', 10),
    floorDomeHeight: num(v, 'floorDomeHeight', 1.2),
    rimBevel: num(v, 'rimBevel', 1.0),
    layout: v.layout === 'assembled' ? 'assembled' : 'plate',
    threadPitch: num(v, 'threadPitch', 3.5),
    threadTurns: Math.round(num(v, 'threadTurns', 4)),
    threadClearance: num(v, 'threadClearance', 0.3),
    includeGasket: v.includeGasket !== false,
    gasketGrooveWidth: num(v, 'gasketGrooveWidth', 2.4),
    gasketGrooveDepth: num(v, 'gasketGrooveDepth', 1.6),
    grip: rawGrip,
  };
}

function resolveThreadAndDiaSpecs(
  dims: RuggedJarDims,
  availThreadH: number,
  shellSolidOuterD: number,
  rimBevelEff: number,
) {
  const warnings: string[] = [];
  let effectiveTurns = Math.max(1, dims.threadTurns);
  let actualPitch = dims.threadPitch;
  if (effectiveTurns * actualPitch > availThreadH && availThreadH >= 2.0) {
    effectiveTurns = Math.min(
      effectiveTurns,
      Math.max(
        2,
        Math.floor(availThreadH / Math.max(1.2, Math.min(actualPitch, availThreadH / 2))),
      ),
    );
    actualPitch = r3(Math.min(dims.threadPitch, availThreadH / effectiveTurns));
    warnings.push(
      `Lid height (${String(dims.lidHeight)} mm) fits ${String(effectiveTurns)} turns at ${String(actualPitch)} mm pitch (increase Lid height for full ${String(dims.threadTurns)} × ${String(dims.threadPitch)} mm turns).`,
    );
  }

  const threadDepth = r3(Math.max(0.55, Math.min(1.6, actualPitch * 0.36)));
  const lidThreadMajorD = r3(shellSolidOuterD - 2 * dims.wallThickness);
  const lidThreadMinorD = r3(lidThreadMajorD - 2 * threadDepth);
  const jarThreadMajorD = r3(lidThreadMajorD - 2 * dims.threadClearance);
  const jarThreadMinorD = r3(jarThreadMajorD - 2 * threadDepth);
  const jarInnerD = r3(jarThreadMinorD - 2 * dims.wallThickness);
  const bevelTopD = r3(
    Math.max(
      jarInnerD + Math.max(0.6, dims.wallThickness * 0.35),
      jarThreadMinorD - 2 * rimBevelEff * 0.7,
    ),
  );
  return {
    warnings,
    effectiveTurns,
    actualPitch,
    threadDepth,
    lidThreadMajorD,
    lidThreadMinorD,
    jarThreadMajorD,
    jarThreadMinorD,
    jarInnerD,
    bevelTopD,
  };
}

/** Resolves jar, neck, thread, gasket, and dual grip specs from `RuggedJarDims`. */
export function resolveRuggedJarGeometry(dims: RuggedJarDims): RuggedJarGeometry {
  const outerR = r3(dims.outerDiameter / 2);
  const cutGrip = dims.grip.relief === 'cut' && dims.grip.pattern !== 'none';
  const shellSolidOuterD = r3(
    cutGrip ? dims.outerDiameter - 2 * dims.grip.depthMm : dims.outerDiameter,
  );
  const lidCapT = r3(
    Math.max(dims.floorThickness, dims.includeGasket ? dims.gasketGrooveDepth + 1.0 : 1.4),
  );
  const lidCavityDepth = r3(dims.lidHeight - lidCapT);
  const jarBodyHeight = r3(dims.height - dims.lidHeight);
  const neckHeight = r3(lidCavityDepth - 0.3);
  const jarTotalHeight = r3(jarBodyHeight + neckHeight);
  const rimBevelEff =
    dims.rimBevel >= 0.05 ? r3(Math.min(dims.rimBevel, Math.max(0.2, neckHeight * 0.25))) : 0;
  const availThreadH = r3(Math.max(0, neckHeight - 0.6 - Math.max(0.6, rimBevelEff + 0.2)));
  const th = resolveThreadAndDiaSpecs(dims, availThreadH, shellSolidOuterD, rimBevelEff);

  const gasketCenterD = r3((th.jarThreadMinorD + th.jarInnerD) / 2);
  const gasketOuterD = r3(
    Math.min(gasketCenterD + dims.gasketGrooveWidth, th.lidThreadMinorD - 0.2),
  );
  const gasketInnerD = r3(gasketOuterD - 2 * dims.gasketGrooveWidth);
  const ringOuterD = r3(gasketOuterD - 0.1);
  const ringInnerD = r3(gasketInnerD + 0.1);
  const ringHeight = r3(dims.gasketGrooveDepth + 0.4);

  const jarGripSpec = resolveGripPattern(
    outerR,
    jarBodyHeight,
    { ...dims.grip, bandStartMm: 0, bandHeightMm: jarBodyHeight },
    { maxRingPoints: 144, maxAxialSlices: 32 },
  );
  const lidMarginBot = r3(Math.min(dims.grip.marginBottomMm, Math.max(0.4, dims.lidHeight * 0.15)));
  const lidMarginTop = r3(Math.min(dims.grip.marginTopMm, Math.max(0.4, dims.lidHeight * 0.15)));
  const lidGripSpec = resolveGripPattern(
    outerR,
    dims.lidHeight,
    {
      ...dims.grip,
      bandStartMm: 0,
      bandHeightMm: dims.lidHeight,
      marginBottomMm: lidMarginBot,
      marginTopMm: lidMarginTop,
    },
    { maxRingPoints: 144, maxAxialSlices: 32 },
  );

  return {
    outerR,
    shellSolidOuterD,
    lidCapT,
    lidCavityDepth,
    jarBodyHeight,
    neckHeight,
    jarTotalHeight,
    rimBevelEff,
    availThreadH,
    ...th,
    gasketOuterD,
    gasketInnerD,
    ringOuterD,
    ringInnerD,
    ringHeight,
    jarGripSpec,
    lidGripSpec,
  };
}

/** Validates jar, lid, thread, gasket, and grip-pattern constraints. */
export function validateRuggedJar(dims: RuggedJarDims, g: RuggedJarGeometry): string[] {
  const errors: string[] = [];
  if (dims.outerDiameter < 20 || dims.outerDiameter > 200) {
    errors.push('Outer diameter must be between 20 mm and 200 mm.');
  }
  if (dims.height < 16 || dims.height > 240) {
    errors.push('Closed height must be between 16 mm and 240 mm.');
  }
  if (dims.lidHeight < 6 || dims.lidHeight > dims.height * 0.65) {
    errors.push('Lid height must be at least 6 mm and no more than 65% of closed height.');
  }
  if (g.lidCavityDepth < 4.0) {
    errors.push('Lid height is too shallow for cap floor thickness and gasket groove.');
  }
  if (g.availThreadH < 2.0) {
    errors.push('Neck height after margins must be at least 2.0 mm for threads.');
  }
  if (g.jarBodyHeight < dims.floorThickness + dims.floorDomeHeight + 3.0) {
    errors.push('Jar body height cannot fit floor thickness and floor dome.');
  }
  if (g.jarInnerD < 8) {
    errors.push('Wall thickness and thread clearance leave less than 8 mm inner jar diameter.');
  }
  if (g.jarThreadMajorD <= g.lidThreadMinorD + 0.2) {
    errors.push('Thread clearance exceeds thread engagement depth.');
  }
  if (dims.includeGasket && (g.gasketInnerD < 4 || g.ringOuterD - g.ringInnerD < 0.4)) {
    errors.push('Gasket groove width is incompatible with inner bore diameter.');
  }
  for (const msg of validateGripPattern(g.jarGripSpec)) errors.push(msg);
  for (const msg of validateGripPattern(g.lidGripSpec)) {
    if (!errors.includes(msg)) errors.push(`Lid: ${msg}`);
  }
  return errors;
}
