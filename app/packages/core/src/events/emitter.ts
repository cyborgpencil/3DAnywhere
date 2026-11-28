export type Unsubscribe = () => void;

export type EventListener<Payload> = (payload: Payload) => void;

export type EventEmitter<EventMap extends Record<string, unknown>> = {
  readonly on: <K extends keyof EventMap>(
    event: K,
    listener: EventListener<EventMap[K]>,
  ) => Unsubscribe;
  readonly once: <K extends keyof EventMap>(
    event: K,
    listener: EventListener<EventMap[K]>,
  ) => Unsubscribe;
  readonly off: <K extends keyof EventMap>(event: K, listener: EventListener<EventMap[K]>) => void;
  readonly emit: <K extends keyof EventMap>(event: K, payload: EventMap[K]) => void;
  readonly clear: (event?: keyof EventMap) => void;
  readonly listenerCount: (event: keyof EventMap) => number;
};

type ListenerFn = (payload: never) => void;

/** Creates a typed, DOM-free event emitter safe for unsubscribing during emit. */
export function createEventEmitter<
  EventMap extends Record<string, unknown>,
>(): EventEmitter<EventMap> {
  const listenersByEvent = new Map<keyof EventMap, Set<ListenerFn>>();

  const off = <K extends keyof EventMap>(event: K, listener: EventListener<EventMap[K]>): void => {
    const set = listenersByEvent.get(event);
    if (!set) {
      return;
    }
    set.delete(listener);
    if (set.size === 0) {
      listenersByEvent.delete(event);
    }
  };

  const on = <K extends keyof EventMap>(
    event: K,
    listener: EventListener<EventMap[K]>,
  ): Unsubscribe => {
    let set = listenersByEvent.get(event);
    if (!set) {
      set = new Set<ListenerFn>();
      listenersByEvent.set(event, set);
    }
    set.add(listener);
    return () => {
      off(event, listener);
    };
  };

  const once = <K extends keyof EventMap>(
    event: K,
    listener: EventListener<EventMap[K]>,
  ): Unsubscribe => {
    const unsubscribe = on(event, (payload) => {
      unsubscribe();
      listener(payload);
    });
    return unsubscribe;
  };

  const emit = <K extends keyof EventMap>(event: K, payload: EventMap[K]): void => {
    const set = listenersByEvent.get(event);
    if (!set || set.size === 0) {
      return;
    }
    const snapshot = [...set] as EventListener<EventMap[K]>[];
    for (const listener of snapshot) {
      listener(payload);
    }
  };

  const clear = (event?: keyof EventMap): void => {
    if (event === undefined) {
      listenersByEvent.clear();
      return;
    }
    listenersByEvent.delete(event);
  };

  const listenerCount = (event: keyof EventMap): number => {
    return listenersByEvent.get(event)?.size ?? 0;
  };

  return { on, once, off, emit, clear, listenerCount };
}
