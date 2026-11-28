import { Readable } from 'node:stream';
import { beforeAll, describe, expect, it, vi } from 'vitest';

type SpikeApiRequest = {
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string | string[] | undefined>>;
  readonly body?: unknown;
  readonly [Symbol.asyncIterator]?: () => AsyncIterator<unknown>;
};

type SpikeApiResponse = {
  statusCode: number;
  setHeader?: (name: string, value: string) => void;
  json?: (body: unknown) => void;
  end: (chunk?: string) => void;
};

type SpikeHandler = (req: SpikeApiRequest, res: SpikeApiResponse) => Promise<void>;

type MockResponse = SpikeApiResponse & {
  headers: Record<string, string>;
  body: string;
};

let handler: SpikeHandler;

function createMockResponse(): MockResponse {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
    },
    end(chunk = '') {
      this.body = chunk;
    },
  };
}

describe('POST /api/spike-results', () => {
  beforeAll(async () => {
    const mod = (await import(new URL('../api/spike-results.js', import.meta.url).href)) as {
      default: SpikeHandler;
    };
    handler = mod.default;
  });

  it('rejects non-POST methods with 405', async () => {
    const res = createMockResponse();
    await handler({ method: 'GET', headers: {} }, res);
    expect(res.statusCode).toBe(405);
    expect(res.headers['allow']).toBe('POST');
  });

  it('rejects non-object JSON payloads with 400', async () => {
    const res = createMockResponse();
    const req = Object.assign(Readable.from(['[1,2,3]']), { method: 'POST', headers: {} });
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it('rejects payloads larger than 512 KB with 413', async () => {
    const res = createMockResponse();
    const huge = JSON.stringify({ data: 'x'.repeat(520 * 1024) });
    const req = Object.assign(Readable.from([huge]), { method: 'POST', headers: {} });
    await handler(req, res);
    expect(res.statusCode).toBe(413);
  });

  it('logs one SPIKE_RESULT JSON line and responds 200 { ok: true, receivedAt }', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const res = createMockResponse();
      const payload = { schemaVersion: 1, ok: true };
      const req = Object.assign(Readable.from([JSON.stringify(payload)]), {
        method: 'POST',
        headers: {},
      });
      await handler(req, res);

      expect(res.statusCode).toBe(200);
      const parsed = JSON.parse(res.body) as { ok?: boolean; receivedAt?: string };
      expect(parsed.ok).toBe(true);
      expect(typeof parsed.receivedAt).toBe('string');
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy.mock.calls[0]?.[0]).toBe(`SPIKE_RESULT ${JSON.stringify(payload)}`);
    } finally {
      logSpy.mockRestore();
    }
  });
});
