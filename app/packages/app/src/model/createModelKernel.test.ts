import { describe, expect, it, vi } from 'vitest';

const createOcctAppKernel = vi.fn(() => ({
  init: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
}));

vi.mock('./modelEngineLoader', () => ({
  loadModelEngine: vi.fn(() => Promise.resolve({ createOcctAppKernel })),
}));

const { createModelKernel } = await import('./createModelKernel');

describe('createModelKernel (OCCT)', () => {
  it('creates the kernel client (and so spawns the worker) at launch, without starting init', async () => {
    createOcctAppKernel.mockClear();
    const handle = createModelKernel({ useFakeKernel: false });
    await vi.waitFor(() => {
      expect(createOcctAppKernel).toHaveBeenCalledTimes(1);
    });
    expect(handle.getStatus()).toBe('idle');
    await handle.init();
    expect(handle.getStatus()).toBe('ready');
    expect(createOcctAppKernel).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it('does not create the kernel when disposed before the client chunk arrives', async () => {
    createOcctAppKernel.mockClear();
    const handle = createModelKernel({ useFakeKernel: false });
    handle.dispose();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createOcctAppKernel).not.toHaveBeenCalled();
  });
});
