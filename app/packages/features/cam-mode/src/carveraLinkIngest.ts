import {
  MAKERA_FRAME_TYPE,
  decodeMakeraFrames,
  parseCarveraStatusReport,
  type CarveraStatusReport,
} from './carveraProtocol';
import type { CarveraWireMode } from './carveraTransport';

const DECODER = new TextDecoder();
const RX_CAP_BYTES = 16_384;

export type CarveraRxDecoderCallbacks = {
  readonly getWireMode: () => CarveraWireMode | null;
  readonly onStatus: (status: CarveraStatusReport) => void;
  readonly onLine: (line: string) => void;
};

/** Stateful Makera 0x8668 frame + Smoothie newline/status decoder with bounded buffers. */
export function createCarveraRxDecoder(cb: CarveraRxDecoderCallbacks): {
  readonly reset: () => void;
  readonly ingest: (bytes: Uint8Array) => void;
  readonly getProbeText: () => string;
} {
  let rx: Uint8Array = new Uint8Array(0);
  let textBuf = '';
  let probeText = '';

  const handleLine = (raw: string): void => {
    const line = raw.replace(/\r/g, '').trim();
    if (line === '') return;
    const status = line.includes('<') ? parseCarveraStatusReport(line) : null;
    if (status) {
      cb.onStatus(status);
      return;
    }
    cb.onLine(line);
  };

  const ingestText = (text: string): void => {
    if (cb.getWireMode() === null) probeText += text;
    textBuf += text;
    let idx = textBuf.indexOf('\n');
    while (idx >= 0) {
      handleLine(textBuf.slice(0, idx));
      textBuf = textBuf.slice(idx + 1);
      idx = textBuf.indexOf('\n');
    }
    if (textBuf.trimEnd().endsWith('>') && textBuf.includes('<')) {
      handleLine(textBuf);
      textBuf = '';
    }
    if (textBuf.length > RX_CAP_BYTES) textBuf = '';
  };

  const ingestFrame = (frameType: number, text: string): void => {
    if (frameType === MAKERA_FRAME_TYPE.STATUS || frameType === MAKERA_FRAME_TYPE.DIAGNOSE) {
      for (const line of text.split('\n')) handleLine(line);
    } else if (frameType === MAKERA_FRAME_TYPE.TEXT) {
      ingestText(text);
    }
  };

  return {
    reset: () => {
      rx = new Uint8Array(0);
      textBuf = '';
      probeText = '';
    },
    getProbeText: () => probeText,
    ingest: (bytes) => {
      if (cb.getWireMode() === 'makera') {
        const joined = new Uint8Array(rx.length + bytes.length);
        joined.set(rx, 0);
        joined.set(bytes, rx.length);
        const { frames, remainder } = decodeMakeraFrames(joined);
        rx = remainder.length > RX_CAP_BYTES ? new Uint8Array(0) : remainder;
        for (const f of frames) ingestFrame(f.frameType, DECODER.decode(f.payload));
        return;
      }
      ingestText(DECODER.decode(bytes));
    },
  };
}
