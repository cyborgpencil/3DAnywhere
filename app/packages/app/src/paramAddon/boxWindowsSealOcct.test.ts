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
  CASE_WITH_INSERTS_DEFINITION,
  RUGGED_BOX_DEFINITION,
  buildParametricPlan,
} from '../../../features/param-addon/src/index';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

async function rebuildInOcct(
  def: Parameters<typeof buildParametricPlan>[0],
  values: Record<string, number | string | boolean>,
) {
  const doc = createDocument({ name: 'OcctBoxWinSeal' });
  const store = createDocumentStore(doc);
  const built = buildParametricPlan(def, values, { componentId: doc.activeComponentId });
  if (!built.valid || !built.input) {
    throw new Error(`Invalid plan: ${built.errors.join('; ')}`);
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

describe('Parametric box windows and seals real OCCT rebuild', () => {
  it('rebuilds Rugged Box lid clear-recess window + O-ring seal + separate bodies in real OCCT', async () => {
    const res = await rebuildInOcct(RUGGED_BOX_DEFINITION, {
      iw: 140,
      il: 110,
      hb: 48,
      ht: 34,
      windowEnabled: true,
      windowSide: 'lid',
      windowWidth: 52,
      windowHeight: 36,
      windowCornerRadius: 4,
      windowInsertType: 'clear-recess',
      sealProfile: 'oring',
      sealPlacement: 'both',
      sealExportBody: true,
    });
    expect(res.status).toBe('ok');
    // 16 rugged bodies + 1 window panel + 1 O-ring seal = 18 bodies
    expect(res.shapes).toHaveLength(18);
  }, 45000);

  it('rebuilds Rugged Box front solid-panel window + tongue-and-groove seal in real OCCT', async () => {
    const res = await rebuildInOcct(RUGGED_BOX_DEFINITION, {
      iw: 140,
      il: 110,
      hb: 54,
      ht: 34,
      latches: '0',
      lip: true,
      windowEnabled: true,
      windowSide: 'front',
      windowWidth: 42,
      windowHeight: 20,
      windowCornerRadius: 3,
      windowInsertType: 'solid-panel',
      sealProfile: 'tongue-groove',
      sealPlacement: 'bottom',
      sealExportBody: true,
    });
    expect(res.status).toBe('ok');
    // 2 shells + 1 hinge screw + 1 hinge nut (latches='0') + 1 window panel + 1 gasket = 6 bodies
    expect(res.shapes).toHaveLength(6);
  }, 45000);

  it('rebuilds Case with Inserts with clear-recess lid window + flat-gasket seal and front solid-panel + foam channel', async () => {
    const resA = await rebuildInOcct(CASE_WITH_INSERTS_DEFINITION, {
      H_lid: 12,
      lid_top: 2.4,
      windowEnabled: true,
      windowSide: 'lid',
      windowWidth: 44,
      windowHeight: 28,
      windowCornerRadius: 3,
      windowInsertType: 'clear-recess',
      sealProfile: 'flat-gasket',
      sealPlacement: 'both',
      sealExportBody: true,
    });
    expect(resA.status).toBe('ok');
    expect(resA.shapes).toHaveLength(5);

    const resB = await rebuildInOcct(CASE_WITH_INSERTS_DEFINITION, {
      H_base: 42,
      H_lid: 12,
      windowEnabled: true,
      windowSide: 'front',
      windowWidth: 36,
      windowHeight: 16,
      windowCornerRadius: 2,
      windowInsertType: 'solid-panel',
      sealProfile: 'foam-channel',
      sealPlacement: 'lid',
      sealExportBody: true,
    });
    expect(resB.status).toBe('ok');
    expect(resB.shapes).toHaveLength(5);
  }, 45000);
});
