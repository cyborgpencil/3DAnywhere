import { describe, expect, it, vi } from 'vitest';
import {
  bluetoothLaserSupported,
  connectLaserMeter,
  parseLaserReadingMm,
  type BluetoothLike,
  type LaserReading,
} from './bluetoothLaser';

describe('bluetoothLaser', () => {
  it('parses ASCII laser readings in mm, cm, m, and in', () => {
    expect(parseLaserReadingMm('42.5 mm')?.valueMm).toBeCloseTo(42.5, 4);
    expect(parseLaserReadingMm('1.250 m')?.valueMm).toBeCloseTo(1250, 4);
    expect(parseLaserReadingMm('12.4 cm')?.valueMm).toBeCloseTo(124, 4);
    expect(parseLaserReadingMm('2 in')?.valueMm).toBeCloseTo(50.8, 4);
    expect(parseLaserReadingMm('105.2')?.valueMm).toBeCloseTo(105.2, 4);
  });

  it('parses Leica 4-byte float32 LE and Bosch GLM binary packets', () => {
    const leica = new DataView(new ArrayBuffer(4));
    leica.setFloat32(0, 0.345, true);
    const lParsed = parseLaserReadingMm(leica);
    expect(lParsed?.protocol).toBe('leica-f32');
    expect(lParsed?.valueMm).toBeCloseTo(345, 2);

    const bosch = new DataView(new ArrayBuffer(12));
    bosch.setUint8(0, 0xc0);
    bosch.setUint8(1, 0x55);
    bosch.setFloat32(7, 1.5, true);
    const bParsed = parseLaserReadingMm(bosch);
    expect(bParsed?.protocol).toBe('bosch-glm');
    expect(bParsed?.valueMm).toBeCloseTo(1500, 2);
  });

  it('returns null on invalid or non-positive payloads', () => {
    expect(parseLaserReadingMm('error')).toBeNull();
    expect(parseLaserReadingMm('-10 mm')).toBeNull();
    expect(parseLaserReadingMm(new Uint8Array([0, 1, 2]))).toBeNull();
  });

  it('connects a mocked Web Bluetooth meter, receives a reading, and disconnects cleanly', async () => {
    expect(bluetoothLaserSupported(null)).toBe(false);
    const listenerHolder: { fn: ((ev: unknown) => void) | null } = { fn: null };
    const disconnect = vi.fn();
    const stopNotifications = vi.fn(() => Promise.resolve());
    const bt: BluetoothLike = {
      requestDevice: () =>
        Promise.resolve({
          name: 'DISTO D2',
          gatt: {
            connected: true,
            connect: function () {
              return Promise.resolve(this);
            },
            disconnect,
            getPrimaryServices: () =>
              Promise.resolve([
                {
                  getCharacteristics: () =>
                    Promise.resolve([
                      {
                        properties: { notify: true },
                        startNotifications: () => Promise.resolve(),
                        stopNotifications,
                        addEventListener: (_type, fn) => {
                          listenerHolder.fn = fn;
                        },
                        removeEventListener: vi.fn(),
                      },
                    ]),
                },
              ]),
          },
        }),
    };
    expect(bluetoothLaserSupported(bt)).toBe(true);

    const readings: LaserReading[] = [];
    const conn = await connectLaserMeter((r) => readings.push(r), vi.fn(), bt);
    expect(conn?.deviceName).toBe('DISTO D2');
    const bytes = new TextEncoder().encode('88.4 mm');
    listenerHolder.fn?.({ target: { value: new DataView(bytes.buffer) } });
    expect(readings).toHaveLength(1);
    expect(readings[0]?.valueMm).toBeCloseTo(88.4, 3);

    conn?.disconnect();
    expect(stopNotifications).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
