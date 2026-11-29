import { describe, expect, it } from 'vitest';
import { createDocument } from '@3da/core';
import { createMemoryProjectStorage } from './projectStorage';

describe('project admin attachments and delete', () => {
  it('stores an attachment, marks export, and deletes the project', async () => {
    const storage = createMemoryProjectStorage({ now: () => 42 });
    const doc = createDocument({ name: 'Part.3da' });
    await storage.saveProject(doc);
    const payload = new Uint8Array([7, 8, 9]);
    await storage.writeAttachment(doc.id, 'body-1.stl', payload);
    const names = await storage.listAttachments(doc.id);
    expect(names).toContain('body-1.stl');
    const read = await storage.readAttachment(doc.id, 'body-1.stl');
    expect(Array.from(read ?? [])).toEqual([7, 8, 9]);
    await storage.markExported(doc.id, 99);
    const entry = (await storage.listProjects()).find((item) => item.id === doc.id);
    expect(entry?.lastExportedAt).toBe(99);
    await storage.deleteProject(doc.id);
    expect(await storage.loadProject(doc.id)).toBeNull();
    expect(await storage.listProjects()).toHaveLength(0);
  });
});
