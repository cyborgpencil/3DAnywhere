import { describe, expect, it, vi } from 'vitest';

const tessellate = vi.fn(() => Promise.resolve({ ok: true }));
let initImpl: () => Promise<void> = () => Promise.resolve();
const createOcctAppKernel = vi.fn(() => ({
  init: vi.fn(() => initImpl()),
  tessellate,
  getSupervisorSnapshot: vi.fn(),
  setHeapRecycleThresholdBytes: vi.fn(),
  simulateCrash: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock('./modelEngineLoader', () => ({
  loadModelEngine: vi.fn(() => Promise.resolve({ createOcctAppKernel })),
}));

const { createModelKernel } = await import('./createModelKernel');

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('createModelKernel (OCCT, deferred start)', () => {
  it('does not create the kernel client (no worker) at launch', async () => {
    createOcctAppKernel.mockClear();
    const handle = createModelKernel({ useFakeKernel: false });
    await tick();
    await tick();
    expect(createOcctAppKernel).not.toHaveBeenCalled();
    expect(handle.getStatus()).toBe('idle');
    handle.dispose();
  });

  it('creates the client once and becomes ready on init', async () => {
    createOcctAppKernel.mockClear();
    initImpl = () => Promise.resolve();
    const handle = createModelKernel({ useFakeKernel: false });
    const pending = handle.init();
    expect(handle.getStatus()).toBe('loading');
    await pending;
    expect(handle.getStatus()).toBe('ready');
    await handle.init();
    expect(createOcctAppKernel).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it('a first kernel call starts the engine and shows loading', async () => {
    createOcctAppKernel.mockClear();
    initImpl = () => Promise.resolve();
    const handle = createModelKernel({ useFakeKernel: false });
    const call = handle.kernel.tessellate({} as never);
    expect(handle.getStatus()).toBe('loading');
    await call;
    expect(tessellate).toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(handle.getStatus()).toBe('ready');
    });
    expect(createOcctAppKernel).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it('reports a plain-words timeout message and can be retried', async () => {
    createOcctAppKernel.mockClear();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    initImpl = () => Promise.reject(new Error('OCCT worker timed out after 120000 ms'));
    const handle = createModelKernel({ useFakeKernel: false });
    await handle.init().catch(() => undefined);
    expect(handle.getStatus()).toBe('error');
    expect(handle.getErrorMessage()).toBe('3D engine is taking too long to start');
    initImpl = () => Promise.resolve();
    await handle.init();
    expect(handle.getStatus()).toBe('ready');
    expect(handle.getErrorMessage()).toBeNull();
    warn.mockRestore();
    handle.dispose();
  });

  it('does not create the kernel when disposed before the client chunk arrives', async () => {
    createOcctAppKernel.mockClear();
    const handle = createModelKernel({ useFakeKernel: false });
    void handle.init().catch(() => undefined);
    handle.dispose();
    await tick();
    expect(createOcctAppKernel).not.toHaveBeenCalled();
  });
});
