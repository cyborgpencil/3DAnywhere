import { describe, expect, it } from 'vitest';
import { createDocument, createDocumentStore, formatLength, renameProjectCommand } from '@3da/core';
import { createDocument as createDocumentFromEntry } from './index';

describe('core public entry', () => {
  it('exposes the core document store and unit helpers through @3da/core', () => {
    const doc = createDocument({ name: 'Smoke' });
    expect(doc.name).toBe('Smoke');
    expect(createDocumentFromEntry({ name: 'Direct' }).name).toBe('Direct');

    const store = createDocumentStore(doc);
    store.dispatch(renameProjectCommand('Updated'));
    expect(store.getDocument().name).toBe('Updated');
    expect(formatLength(25.4, 'in')).toBe('1.000 in');
  });
});
