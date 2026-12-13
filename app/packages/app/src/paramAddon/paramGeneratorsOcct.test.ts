import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  getComponentNode,
} from '@3da/core';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { describe, expect, it } from 'vitest';
import {
  BOLT_DEFINITION,
  BOLT_TOOL_DEFINITION,
  CASE_WITH_INSERTS_DEFINITION,
  CLAMPS_DEFINITION,
  CLIP_DEFINITION,
  HOSE_CONNECTOR_DEFINITION,
  L_BRACKET_DEFINITION,
  NUT_DEFINITION,
  TRACK_SLIDES_DEFINITION,
  buildParametricPlan,
} from '../../../features/param-addon/src/index';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

async function rebuildPlanInOcct(
  def: Parameters<typeof buildParametricPlan>[0],
  values: Record<string, number | string | boolean>,
) {
  const doc = createDocument({ name: 'OcctParamTest' });
  const store = createDocumentStore(doc);
  const built = buildParametricPlan(def, values, { componentId: doc.activeComponentId });
  if (!built.valid || !built.input) {
    throw new Error(`Invalid plan for ${def.id}: ${built.errors.join('; ')}`);
  }
  store.dispatch(applyParametricObjectCommand(built.input));
  const nextDoc = store.getDocument();
  const comp = getComponentNode(nextDoc, nextDoc.activeComponentId);
  const features = comp?.features ?? [];
  const input = prepareKernelInput(nextDoc, features, null);

  setOC(await initOpenCascade());
  const session = createSolidSession();
  try {
    return runRebuild(session, {
      features: input.features,
      profiles: input.profiles,
      planes: input.planes,
      axes: input.axes,
      points: input.points,
    });
  } finally {
    disposeSolidSession(session);
  }
}

describe('Parametric generators real OCCT rebuild', () => {
  it('rebuilds Nuts & Bolts nut styles, Case with bolts, L-Bracket, Hose Connector, Clamps, Track Slides, and Clip in real OCCT', async () => {
    const nbFlange = await rebuildPlanInOcct(BOLT_TOOL_DEFINITION, {
      partMode: 'bolt-and-nut',
      system: 'metric',
      metricSize: 'M6',
      headStyle: 'hex',
      metricLength: '25',
      nutStyle: 'flange',
    });
    expect(nbFlange.status).toBe('ok');
    expect(nbFlange.shapes).toHaveLength(2);

    const nbWing = await rebuildPlanInOcct(BOLT_TOOL_DEFINITION, {
      partMode: 'nut-only',
      system: 'metric',
      metricSize: 'M8',
      nutStyle: 'wing',
    });
    expect(nbWing.status).toBe('ok');
    expect(nbWing.shapes).toHaveLength(1);

    const nbCap = await rebuildPlanInOcct(BOLT_TOOL_DEFINITION, {
      partMode: 'nut-only',
      system: 'metric',
      metricSize: 'M5',
      nutStyle: 'cap',
    });
    expect(nbCap.status).toBe('ok');
    expect(nbCap.shapes).toHaveLength(1);

    const caseWithBolts = await rebuildPlanInOcct(CASE_WITH_INSERTS_DEFINITION, {
      hardwareBolts: true,
      boltSize: 'M3',
    });
    expect(caseWithBolts.status).toBe('ok');
    expect(caseWithBolts.shapes).toHaveLength(7);

    const lBracket = await rebuildPlanInOcct(L_BRACKET_DEFINITION, {
      mountingDisc: true,
      discJoinMode: 'bridge',
    });
    expect(lBracket.status).toBe('ok');
    expect(lBracket.shapes).toHaveLength(1);

    const asymBracket = await rebuildPlanInOcct(L_BRACKET_DEFINITION, {
      legA: 120,
      legAHoles: 3,
      legAHoleDia: 8,
      legAHoleEdgeOffset: 20,
      legAHoleSpacing: 32,
      legB: 75,
      legBHoles: 1,
      legBHoleDia: 10,
      legBHoleEdgeOffset: 30,
      legBHoleSpacing: 25,
    });
    expect(asymBracket.status).toBe('ok');
    expect(asymBracket.shapes).toHaveLength(1);

    const hoseR2S = await rebuildPlanInOcct(HOSE_CONNECTOR_DEFINITION, {
      connectorType: 'coupler',
      endAShape: 'round',
      endASize: 63.5,
      endBShape: 'square',
      endBSize: 50,
      barbCount: 2,
      flange: true,
    });
    expect(hoseR2S.status).toBe('ok');
    expect(hoseR2S.shapes).toHaveLength(1);

    const hoseElbow = await rebuildPlanInOcct(HOSE_CONNECTOR_DEFINITION, {
      connectorType: 'elbow-90',
      endAShape: 'round',
      endASize: 50,
      endBShape: 'round',
      endBSize: 50,
    });
    expect(hoseElbow.status).toBe('ok');
    expect(hoseElbow.shapes).toHaveLength(1);

    const cClamp = await rebuildPlanInOcct(CLAMPS_DEFINITION, {
      clampType: 'c-clamp',
      metricScrewSize: 'M8',
    });
    expect(cClamp.status).toBe('ok');
    expect(cClamp.shapes).toHaveLength(3);

    const trackSlide = await rebuildPlanInOcct(TRACK_SLIDES_DEFINITION, {
      railType: 'track-saw',
      clampStyle: 'screw-clamp',
    });
    expect(trackSlide.status).toBe('ok');
    expect(trackSlide.shapes).toHaveLength(3);

    const flatClip = await rebuildPlanInOcct(CLIP_DEFINITION, {
      profileStyle: 'flat',
    });
    expect(flatClip.status).toBe('ok');
    expect(flatClip.shapes).toHaveLength(1);

    const ruggedClip = await rebuildPlanInOcct(CLIP_DEFINITION, {
      profileStyle: 'rugged-clip',
    });
    expect(ruggedClip.status).toBe('ok');
    expect(ruggedClip.shapes).toHaveLength(1);
  }, 120_000);

  it('rebuilds Nuts & Bolts modeled threads and custom/disabled chamfers in real OCCT', async () => {
    const plain = await rebuildPlanInOcct(BOLT_TOOL_DEFINITION, {
      partMode: 'bolt-and-nut',
      system: 'metric',
      metricSize: 'M6',
      headStyle: 'hex',
      metricLength: '25',
      nutStyle: 'hex',
      modelThreads: false,
      enableChamfer: true,
      chamferMode: 'standard',
    });
    expect(plain.status).toBe('ok');
    expect(plain.shapes).toHaveLength(2);
    const plainBolt = plain.shapes[0];
    const plainNut = plain.shapes[1];
    expect(plainBolt).toBeDefined();
    expect(plainNut).toBeDefined();
    if (!plainBolt || !plainNut) return;

    const threaded = await rebuildPlanInOcct(BOLT_TOOL_DEFINITION, {
      partMode: 'bolt-and-nut',
      system: 'metric',
      metricSize: 'M6',
      headStyle: 'hex',
      metricLength: '25',
      nutStyle: 'hex',
      modelThreads: true,
      enableChamfer: true,
      chamferMode: 'custom',
      chamferSizeMm: 1.2,
      chamferAngleDeg: 30,
    });
    expect(threaded.status).toBe('ok');
    expect(threaded.shapes).toHaveLength(2);
    const thBolt = threaded.shapes[0];
    const thNut = threaded.shapes[1];
    expect(thBolt).toBeDefined();
    expect(thNut).toBeDefined();
    if (!thBolt || !thNut) return;

    // Modeled threads cut grooves into major diameter on bolt & keep bore crests inside nut
    expect(thBolt.faceCount).toBeGreaterThan(plainBolt.faceCount);
    expect(thBolt.volumeMm3).toBeLessThan(plainBolt.volumeMm3);
    expect(thNut.faceCount).toBeGreaterThan(plainNut.faceCount);
    expect(thNut.volumeMm3).toBeGreaterThan(plainNut.volumeMm3);

    const noChamfer = await rebuildPlanInOcct(BOLT_TOOL_DEFINITION, {
      partMode: 'bolt-and-nut',
      system: 'metric',
      metricSize: 'M6',
      headStyle: 'hex',
      metricLength: '25',
      nutStyle: 'hex',
      modelThreads: false,
      enableChamfer: false,
    });
    expect(noChamfer.status).toBe('ok');
    expect(noChamfer.shapes).toHaveLength(2);
    expect(noChamfer.shapes[0]?.volumeMm3).toBeGreaterThan(plainBolt.volumeMm3);
    expect(noChamfer.shapes[1]?.volumeMm3).toBeGreaterThan(plainNut.volumeMm3);

    const splitBolt = await rebuildPlanInOcct(BOLT_DEFINITION, {
      system: 'metric',
      metricSize: 'M6',
      headStyle: 'hex',
      metricLength: '25',
    });
    expect(splitBolt.status).toBe('ok');
    expect(splitBolt.shapes).toHaveLength(1);

    const splitNut = await rebuildPlanInOcct(NUT_DEFINITION, {
      system: 'metric',
      metricSize: 'M6',
      nutStyle: 'flange',
      nutClearanceMm: 0.2,
    });
    expect(splitNut.status).toBe('ok');
    expect(splitNut.shapes).toHaveLength(1);
  }, 120_000);
});
