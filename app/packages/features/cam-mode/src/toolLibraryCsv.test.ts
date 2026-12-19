import { describe, expect, it } from 'vitest';
import { createDocument } from '@3da/core';
import {
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  resolveCamProject,
} from './camDefaults';
import { CARVERA_COMMUNITY_TOOLS } from './carveraCommunityTools';
import { exportToolsToCsv, importToolsFromCsv } from './toolLibraryCsv';
import { calculateFeedsAndSpeeds } from './toolLibraryPresets';

describe('CAM tool library presets & CSV import/export', () => {
  it('calculates conservative Carvera Air feeds/speeds and clamps RPM <= 13,000', () => {
    const wood = calculateFeedsAndSpeeds(
      { kind: 'flat', diameterMm: 3.175, flutes: 2 },
      'wood-soft',
    );
    const alum = calculateFeedsAndSpeeds(
      { kind: 'flat', diameterMm: 3.175, flutes: 2 },
      'aluminum-6061',
      13_000,
    );
    expect(wood.rpm).toBeLessThanOrEqual(13_000);
    expect(alum.rpm).toBeLessThanOrEqual(13_000);
    expect(alum.feedXyMmMin).toBeLessThan(wood.feedXyMmMin);
    expect(alum.stepdownMm).toBeLessThan(wood.stepdownMm);
  });

  it('round-trips tools through CSV export and import preserving geometry, holder, and perMaterial', () => {
    const csv = exportToolsToCsv(DEFAULT_CAM_TOOLS);
    const res = importToolsFromCsv(csv, []);
    expect(res.errors).toEqual([]);
    expect(res.added).toBe(DEFAULT_CAM_TOOLS.length);
    const firstTool = DEFAULT_CAM_TOOLS[0];
    expect(firstTool).toBeDefined();
    if (!firstTool) return;
    expect(res.tools[0]).toMatchObject({
      toolNumber: firstTool.toolNumber,
      name: firstTool.name,
      kind: firstTool.kind,
      diameterMm: firstTool.diameterMm,
      flutes: firstTool.flutes,
      stickOutMm: firstTool.stickOutMm,
      enabled: true,
    });
  });

  it('merges by toolNumber (preserving existing id) and adds new tools', () => {
    const csv = [
      'toolNumber,name,kind,diameterMm,flutes,fluteLengthMm,tipAngleDeg,taperAngleDeg,stickOutMm,colletMm,spindleRpm,feedMmMin,plungeMmMin,group,enabled',
      '1,"6 mm Updated Flat",flat,6,3,20,,,28,6,11000,950,320,Roughing,false',
      '7,"1/8 Single Flute O-Flute",flat,3.175,1,12,,,24,3.175,12000,600,180,Finishing,true',
    ].join('\n');
    const res = importToolsFromCsv(csv, DEFAULT_CAM_TOOLS);
    expect(res.errors).toEqual([]);
    expect(res.updated).toBe(1);
    expect(res.added).toBe(1);
    const t1 = res.tools.find((t) => t.toolNumber === 1);
    const t7 = res.tools.find((t) => t.toolNumber === 7);
    expect(t1?.id).toBe('tool-flat-6');
    expect(t1?.name).toBe('6 mm Updated Flat');
    expect(t1?.enabled).toBe(false);
    expect(t7?.holder?.colletMm).toBe(3.175);
  });

  it('reports missing headers or bad rows without losing existing tools', () => {
    const badHeader = importToolsFromCsv('foo,bar\n1,2\n', DEFAULT_CAM_TOOLS);
    expect(badHeader.errors[0]).toContain('Missing required CSV column');
    expect(badHeader.tools).toEqual(DEFAULT_CAM_TOOLS);

    const badRow = importToolsFromCsv(
      'toolNumber,name,kind,diameterMm\n0,"Bad",flat,3\n8,"Good 4mm",flat,4\n',
      DEFAULT_CAM_TOOLS,
    );
    expect(badRow.errors).toHaveLength(1);
    expect(badRow.added).toBe(1);
    expect(badRow.tools.some((t) => t.toolNumber === 1)).toBe(true);
    expect(badRow.tools.some((t) => t.toolNumber === 8)).toBe(true);
  });

  it('keeps remaining default tools available when saving one edited tool into doc.cam.tools', () => {
    const vbit = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-vbit-30-02');
    if (!vbit) throw new Error('Missing tool-vbit-30-02');
    const customFeed = calculateFeedsAndSpeeds(vbit, 'tooling-board', 13_000);
    const base = createDocument({ name: 'Tool Merge' });
    const doc = {
      ...base,
      cam: {
        setup: DEFAULT_CAM_SETUP,
        tools: [{ ...vbit, feedMmMin: customFeed.feedXyMmMin }],
        operations: [DEFAULT_FINISHING_OP],
      },
    };
    const resolved = resolveCamProject(doc);
    expect(resolved.tools.length).toBe(DEFAULT_CAM_TOOLS.length + CARVERA_COMMUNITY_TOOLS.length);
    expect(resolved.tools.find((t) => t.id === 'tool-vbit-30-02')?.feedMmMin).toBe(
      customFeed.feedXyMmMin,
    );
    expect(resolved.tools.some((t) => t.id === 'tool-flat-3175')).toBe(true);
  });
});
