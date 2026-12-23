import { describe, expect, it } from 'vitest';
import { getLibraryPart, searchLibraryParts, STARTER_LIBRARY_PARTS } from './index';

describe('Electronics clean-room starter library', () => {
  it('contains 60 to 100 unique offline parts with symbol, footprint, and 3D primitive specs', () => {
    expect(STARTER_LIBRARY_PARTS.length).toBeGreaterThanOrEqual(60);
    expect(STARTER_LIBRARY_PARTS.length).toBeLessThanOrEqual(100);

    const ids = new Set<string>();
    for (const part of STARTER_LIBRARY_PARTS) {
      expect(ids.has(part.id)).toBe(false);
      ids.add(part.id);
      expect(part.name.length).toBeGreaterThan(0);
      expect(part.graphics.length).toBeGreaterThan(0);
      if (!part.powerSymbol) {
        expect(part.footprintId.length).toBeGreaterThan(0);
        expect(part.footprintPads.length).toBeGreaterThan(0);
        expect(part.primitive3d.hMm).toBeGreaterThan(0);
      } else {
        expect(part.netOverride).toBeTruthy();
        expect(part.pins).toHaveLength(1);
      }
    }
  });

  it('includes required passive, connector, discrete, MCU, mounting hole, and power parts', () => {
    const required = [
      'r-0603',
      'r-0805',
      'r-1206',
      'c-0805',
      'r-axial-025w',
      'c-rad-5mm',
      'hdr-1x4',
      'jst-xh-3p',
      'term-350-2p',
      'term-508-3p',
      'conn-barrel-jack',
      'conn-usbc',
      'sw-tact-6mm',
      'q-sot23-npn',
      'q-to92-npn',
      'q-to220-nmos',
      'reg-ams1117-3v3',
      'reg-lm7805',
      'ic-dip8-opamp',
      'ic-soic8-opamp',
      'mcu-esp32',
      'mcu-nano',
      'mcu-pico',
      'mh-m2',
      'mh-m3',
      'mh-m4',
      'pwr-5v',
      'pwr-3v3',
      'pwr-gnd',
    ];
    for (const id of required) {
      expect(getLibraryPart(id), `missing ${id}`).toBeDefined();
    }
  });

  it('filters parts by query and category cleanly', () => {
    const regs = searchLibraryParts('ams1117');
    expect(regs.map((p) => p.id)).toEqual(['reg-ams1117-3v3', 'reg-ams1117-5v']);
    const power = searchLibraryParts('', 'power');
    expect(power.length).toBeGreaterThanOrEqual(6);
    expect(power.every((p) => p.powerSymbol)).toBe(true);
  });

  it('includes multi-gate ICs (LM358, 74HC00) and package variants on passives and ICs', () => {
    const lm358 = getLibraryPart('ic-lm358-dual');
    expect(lm358?.gates?.map((g) => g.id)).toEqual(['A', 'B', 'PWR']);
    expect(lm358?.packageVariants?.map((v) => v.id)).toEqual(['SOIC-8', 'DIP-8']);

    const hc00 = getLibraryPart('ic-74hc00-quad');
    expect(hc00?.gates?.map((g) => g.id)).toEqual(['A', 'B', 'C', 'D', 'PWR']);
    expect(hc00?.packageVariants?.map((v) => v.id)).toEqual(['SOIC-14', 'DIP-14']);

    const r0805 = getLibraryPart('r-0805');
    expect(r0805?.packageVariants?.map((v) => v.footprintId)).toEqual([
      'R_0603',
      'R_0805',
      'R_1206',
    ]);
    expect(r0805?.swappablePinGroups).toEqual([['1', '2']]);
  });
});
