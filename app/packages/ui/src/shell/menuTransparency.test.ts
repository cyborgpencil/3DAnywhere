import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MENU_TRANSPARENCY,
  MAX_MENU_TRANSPARENCY,
  MENU_TRANSPARENCY_KEY,
  MIN_MENU_TRANSPARENCY,
  clampMenuTransparency,
  menuTransparencyToOpacity,
  parseMenuTransparency,
  readMenuTransparency,
  writeMenuTransparency,
  type MenuTransparencyStorage,
} from './menuTransparency';

function createMemoryStorage(initial?: Record<string, string>): MenuTransparencyStorage {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('menuTransparency', () => {
  it('defines the expected key and bounds', () => {
    expect(MENU_TRANSPARENCY_KEY).toBe('3da.ui.menuTransparency');
    expect(MIN_MENU_TRANSPARENCY).toBe(0);
    expect(MAX_MENU_TRANSPARENCY).toBe(40);
    expect(DEFAULT_MENU_TRANSPARENCY).toBe(20);
  });

  it('clamps, rounds, and falls back on non-finite values', () => {
    expect(clampMenuTransparency(0)).toBe(0);
    expect(clampMenuTransparency(20)).toBe(20);
    expect(clampMenuTransparency(40)).toBe(40);
    expect(clampMenuTransparency(19.6)).toBe(20);
    expect(clampMenuTransparency(19.4)).toBe(19);
    expect(clampMenuTransparency(-10)).toBe(0);
    expect(clampMenuTransparency(75)).toBe(40);
    expect(clampMenuTransparency(Number.NaN)).toBe(20);
    expect(clampMenuTransparency(Number.POSITIVE_INFINITY)).toBe(20);
    expect(clampMenuTransparency(Number.NEGATIVE_INFINITY)).toBe(20);
  });

  it('parses valid strings and defaults missing or invalid values to 20', () => {
    expect(parseMenuTransparency(null)).toBe(20);
    expect(parseMenuTransparency(undefined)).toBe(20);
    expect(parseMenuTransparency('')).toBe(20);
    expect(parseMenuTransparency('   ')).toBe(20);
    expect(parseMenuTransparency('abc')).toBe(20);
    expect(parseMenuTransparency('20%')).toBe(20);
    expect(parseMenuTransparency('NaN')).toBe(20);
    expect(parseMenuTransparency('Infinity')).toBe(20);
    expect(parseMenuTransparency('0')).toBe(0);
    expect(parseMenuTransparency('20')).toBe(20);
    expect(parseMenuTransparency('40')).toBe(40);
    expect(parseMenuTransparency(' 15 ')).toBe(15);
    expect(parseMenuTransparency('12.7')).toBe(13);
    expect(parseMenuTransparency('-5')).toBe(0);
    expect(parseMenuTransparency('99')).toBe(40);
  });

  it('converts transparency percent to opacity', () => {
    expect(menuTransparencyToOpacity(0)).toBe(1);
    expect(menuTransparencyToOpacity(20)).toBe(0.8);
    expect(menuTransparencyToOpacity(40)).toBe(0.6);
    expect(menuTransparencyToOpacity(15)).toBe(0.85);
    expect(menuTransparencyToOpacity(-5)).toBe(1);
    expect(menuTransparencyToOpacity(99)).toBe(0.6);
    expect(menuTransparencyToOpacity(Number.NaN)).toBe(0.8);
  });

  it('reads and writes storage safely and handles failing storage', () => {
    expect(readMenuTransparency(null)).toBe(20);
    expect(readMenuTransparency(createMemoryStorage())).toBe(20);
    expect(readMenuTransparency(createMemoryStorage({ [MENU_TRANSPARENCY_KEY]: '32' }))).toBe(32);
    expect(readMenuTransparency(createMemoryStorage({ [MENU_TRANSPARENCY_KEY]: 'bad' }))).toBe(20);
    expect(readMenuTransparency(createMemoryStorage({ [MENU_TRANSPARENCY_KEY]: '99' }))).toBe(40);

    const store = createMemoryStorage();
    expect(writeMenuTransparency(12.6, store)).toBe(13);
    expect(store.getItem(MENU_TRANSPARENCY_KEY)).toBe('13');
    expect(readMenuTransparency(store)).toBe(13);

    expect(writeMenuTransparency(90, store)).toBe(40);
    expect(store.getItem(MENU_TRANSPARENCY_KEY)).toBe('40');

    const throwingStorage: MenuTransparencyStorage = {
      getItem: () => {
        throw new Error('storage blocked');
      },
      setItem: () => {
        throw new Error('quota exceeded');
      },
    };
    expect(readMenuTransparency(throwingStorage)).toBe(20);
    expect(() => writeMenuTransparency(15, throwingStorage)).not.toThrow();
    expect(writeMenuTransparency(15, throwingStorage)).toBe(15);
  });
});
