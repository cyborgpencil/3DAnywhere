export type NodeId = string;

export type IdGenerator = () => NodeId;

type CryptoWithRandomUuid = {
  readonly randomUUID?: () => string;
};

/** Generates a stable UUID v4 identifier without relying on DOM APIs. */
export function createId(): NodeId {
  const globalObj = globalThis as unknown as { readonly crypto?: CryptoWithRandomUuid };
  const randomUuid = globalObj.crypto?.randomUUID;
  if (typeof randomUuid === 'function') {
    return randomUuid.call(globalObj.crypto);
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const rand = Math.floor(Math.random() * 16);
    const nibble = ch === 'x' ? rand : (rand & 0x3) | 0x8;
    return nibble.toString(16);
  });
}
