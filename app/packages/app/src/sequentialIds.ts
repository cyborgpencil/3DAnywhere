import type { IdGenerator } from '@3da/core';

/** Deterministic ids (`id-1`, `id-2`, …) for tests that reset the runtime with `deterministicIds`. */
export function createSequentialIdGenerator(): IdGenerator {
  let counter = 0;
  return () => {
    counter += 1;
    return `id-${String(counter)}`;
  };
}
