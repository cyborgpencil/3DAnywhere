export const LEICA_DISTO_SERVICE_UUID = '3ab10100-f831-4395-b29d-570977d5bf94';
export const BOSCH_GLM_SERVICE_UUID = '00005301-0000-0041-5253-534f46540000';
export const NORDIC_UART_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';

export type LaserProtocol = 'leica-f32' | 'bosch-glm' | 'ascii';

export type LaserReading = {
  readonly id: number;
  readonly valueMm: number;
  readonly rawText: string;
  readonly protocol: LaserProtocol;
  readonly deviceName: string;
  readonly timestamp: number;
};

export type BluetoothCharacteristicLike = {
  readonly properties?: { readonly notify?: boolean; readonly indicate?: boolean };
  readonly value?: DataView | null;
  startNotifications(): Promise<unknown>;
  stopNotifications?(): Promise<unknown>;
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
};

export type BluetoothServiceLike = {
  getCharacteristics(): Promise<readonly BluetoothCharacteristicLike[]>;
};

export type BluetoothServerLike = {
  readonly connected: boolean;
  connect(): Promise<BluetoothServerLike>;
  disconnect(): void;
  getPrimaryServices(): Promise<readonly BluetoothServiceLike[]>;
};

export type BluetoothDeviceLike = {
  readonly name?: string | undefined;
  readonly gatt?: BluetoothServerLike | undefined;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
};

export type BluetoothLike = {
  requestDevice(opts: {
    acceptAllDevices?: boolean;
    optionalServices?: readonly string[];
  }): Promise<BluetoothDeviceLike>;
};

export type LaserMeterConnection = {
  readonly deviceName: string;
  readonly disconnect: () => void;
};

const UNIT_TO_MM: Readonly<Record<string, number>> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
};

function defaultBluetooth(): BluetoothLike | null {
  const nav = (globalThis as { navigator?: { bluetooth?: BluetoothLike } }).navigator;
  return nav?.bluetooth ?? null;
}

/** True when Web Bluetooth is available on this browser (Chrome desktop or Android). */
export function bluetoothLaserSupported(bt: BluetoothLike | null = defaultBluetooth()): boolean {
  return Boolean(bt && typeof bt.requestDevice === 'function');
}

function toBytes(input: DataView | Uint8Array): Uint8Array {
  return input instanceof Uint8Array
    ? input
    : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
}

function hasControlChars(s: string): boolean {
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if ((code >= 0 && code <= 8) || (code >= 14 && code <= 31)) return true;
  }
  return false;
}

/**
 * Parses a BLE laser meter payload into millimetres. Supports:
 * - Bosch GLM binary packet (`0xC0 0x55`, float32 LE metres at offset 7)
 * - Leica DISTO 4-byte float32 LE metres (`0.005..300 m`)
 * - Plain UTF-8 ASCII readings such as `"42.5 mm"`, `"1.250 m"`, `"12.4 cm"`, `"3.5 in"`, `"42.5"`
 */
export function parseLaserReadingMm(
  data: DataView | Uint8Array | string,
): { readonly valueMm: number; readonly rawText: string; readonly protocol: LaserProtocol } | null {
  if (typeof data !== 'string') {
    const bytes = toBytes(data);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // Bosch GLM MT protocol frame: 0xC0 0x55 <cmd> <len> ... <float32 LE metres at offset 7>
    if (bytes.length >= 11 && bytes[0] === 0xc0 && bytes[1] === 0x55) {
      const meters = view.getFloat32(7, true);
      if (Number.isFinite(meters) && meters >= 0.005 && meters <= 300) {
        const valueMm = meters * 1000;
        return { valueMm, rawText: `${valueMm.toFixed(2)} mm`, protocol: 'bosch-glm' };
      }
    }
    // Leica DISTO characteristic: 4-byte IEEE-754 float32 LE in metres
    if (bytes.length === 4) {
      const meters = view.getFloat32(0, true);
      if (Number.isFinite(meters) && meters >= 0.005 && meters <= 300) {
        const valueMm = meters * 1000;
        return { valueMm, rawText: `${valueMm.toFixed(2)} mm`, protocol: 'leica-f32' };
      }
    }
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    return parseLaserReadingMm(decoded);
  }

  const trimmed = data.replace(/\0/g, '').trim();
  if (!trimmed || hasControlChars(trimmed)) return null;
  const match = trimmed.match(/(-?\d+(?:\.\d+)?)\s*(mm|cm|m|in)?\b/i);
  if (!match || !match[1]) return null;
  const num = Number(match[1]);
  const unit = (match[2] ?? 'mm').toLowerCase();
  const mult = UNIT_TO_MM[unit];
  if (!Number.isFinite(num) || num <= 0 || !mult) return null;
  const valueMm = num * mult;
  if (!Number.isFinite(valueMm) || valueMm <= 0 || valueMm > 500_000) return null;
  return { valueMm, rawText: trimmed, protocol: 'ascii' };
}

/** Prompts the user to pair a Web Bluetooth laser distance meter and streams readings in mm. */
export async function connectLaserMeter(
  onReading: (reading: LaserReading) => void,
  onStatus: (text: string) => void,
  bt: BluetoothLike | null = defaultBluetooth(),
): Promise<LaserMeterConnection | null> {
  if (!bt) {
    onStatus('Web Bluetooth is unavailable here; enter known length manually.');
    return null;
  }
  const device = await bt.requestDevice({
    acceptAllDevices: true,
    optionalServices: [LEICA_DISTO_SERVICE_UUID, BOSCH_GLM_SERVICE_UUID, NORDIC_UART_SERVICE_UUID],
  });
  const deviceName = device.name?.trim() || 'Laser meter';
  if (!device.gatt) {
    onStatus(`${deviceName} has no GATT interface.`);
    return null;
  }
  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  let nextId = 1;
  const active: Array<{
    readonly ch: BluetoothCharacteristicLike;
    readonly fn: (ev: unknown) => void;
  }> = [];

  for (const svc of services) {
    const chars = await svc.getCharacteristics();
    for (const ch of chars) {
      if (!ch.properties?.notify && !ch.properties?.indicate) continue;
      const fn = (ev: unknown): void => {
        const target = ev as { target?: { value?: DataView | null } } | null;
        const dv = target?.target?.value ?? ch.value;
        if (!dv) return;
        const parsed = parseLaserReadingMm(dv);
        if (!parsed) return;
        onReading({
          id: nextId++,
          valueMm: parsed.valueMm,
          rawText: parsed.rawText,
          protocol: parsed.protocol,
          deviceName,
          timestamp: Date.now(),
        });
      };
      ch.addEventListener('characteristicvaluechanged', fn);
      await ch.startNotifications();
      active.push({ ch, fn });
    }
  }

  onStatus(
    active.length > 0
      ? `Connected to ${deviceName}; trigger laser to capture.`
      : `Connected to ${deviceName}, but no notify channels were exposed.`,
  );

  return {
    deviceName,
    disconnect: () => {
      for (const { ch, fn } of active) {
        ch.removeEventListener('characteristicvaluechanged', fn);
        void ch.stopNotifications?.();
      }
      if (server.connected) server.disconnect();
      onStatus(`${deviceName} disconnected.`);
    },
  };
}
