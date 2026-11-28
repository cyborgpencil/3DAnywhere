import { describe, expect, it, vi } from 'vitest';
import { createEventEmitter } from '@3da/core';

type TestEvents = {
  ping: { readonly count: number };
  done: string;
};

describe('createEventEmitter', () => {
  it('registers, emits to, and unsubscribes listeners', () => {
    const emitter = createEventEmitter<TestEvents>();
    const received: number[] = [];

    const unsub = emitter.on('ping', (payload) => {
      received.push(payload.count);
    });
    expect(emitter.listenerCount('ping')).toBe(1);

    emitter.emit('ping', { count: 1 });
    emitter.emit('ping', { count: 2 });
    unsub();
    emitter.emit('ping', { count: 3 });

    expect(received).toEqual([1, 2]);
    expect(emitter.listenerCount('ping')).toBe(0);
  });

  it('supports once() and unsubscribing during emit without skipping siblings', () => {
    const emitter = createEventEmitter<TestEvents>();
    const calls: string[] = [];

    emitter.once('done', (msg) => {
      calls.push(`once:${msg}`);
    });
    const second = vi.fn((msg: string) => {
      calls.push(`second:${msg}`);
    });
    emitter.on('done', second);

    emitter.emit('done', 'a');
    emitter.emit('done', 'b');

    expect(calls).toEqual(['once:a', 'second:a', 'second:b']);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it('supports off() and clear() per event or across all events', () => {
    const emitter = createEventEmitter<TestEvents>();
    const pingFn = vi.fn();
    const doneFn = vi.fn();

    emitter.on('ping', pingFn);
    emitter.on('done', doneFn);

    emitter.off('ping', pingFn);
    emitter.emit('ping', { count: 10 });
    expect(pingFn).not.toHaveBeenCalled();

    emitter.on('ping', pingFn);
    emitter.clear('ping');
    expect(emitter.listenerCount('ping')).toBe(0);
    expect(emitter.listenerCount('done')).toBe(1);

    emitter.clear();
    expect(emitter.listenerCount('done')).toBe(0);
  });
});
