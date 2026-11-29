import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DocumentStorageService } from './document-storage.service';

describe('DocumentStorageService', () => {
  let storageDir: string;
  let storage: DocumentStorageService;

  beforeEach(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'wbl-storage-test-'));
    process.env.DOCUMENT_STORAGE_DIR = storageDir;
    storage = new DocumentStorageService();
  });

  afterEach(async () => {
    await rm(storageDir, { recursive: true, force: true });
    delete process.env.DOCUMENT_STORAGE_DIR;
  });

  it('round-trips the exact bytes it was given', async () => {
    const original = Buffer.from('hello, real document bytes');
    const key = await storage.save(original);
    const read = await storage.read(key);
    expect(read.equals(original)).toBe(true);
  });

  it('issues a distinct key per save, even for identical content', async () => {
    const content = Buffer.from('same bytes');
    const a = await storage.save(content);
    const b = await storage.save(content);
    expect(a).not.toBe(b);
    expect((await storage.read(a)).equals(content)).toBe(true);
    expect((await storage.read(b)).equals(content)).toBe(true);
  });

  it('rejects reading a key that was never saved', async () => {
    await expect(storage.read('not-a-real-key')).rejects.toThrow();
  });
});
