import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Injectable } from '@nestjs/common';

/**
 * Local-disk storage for uploaded and generated application documents -
 * real file bytes, not just metadata (closes the whole-app bug scan's "no
 * real file storage exists anywhere" finding).
 *
 * Single-instance deployment, same rationale as `PendingLoginStore`'s
 * in-memory store: a real multi-instance deployment would swap this
 * service for an S3-compatible client behind the same `save()`/`read()`
 * interface - nothing else in the codebase needs to change when that
 * happens (see ADR-0012).
 *
 * `storageKey` is always a `crypto.randomUUID()` this service generated
 * itself on `save()` - callers never construct one from user input, so
 * there is no path-traversal surface in `read()`.
 */
@Injectable()
export class DocumentStorageService {
  private readonly root =
    process.env.DOCUMENT_STORAGE_DIR ??
    join(process.cwd(), 'storage', 'documents');

  async save(buffer: Buffer): Promise<string> {
    await mkdir(this.root, { recursive: true });
    const storageKey = randomUUID();
    await writeFile(join(this.root, storageKey), buffer);
    return storageKey;
  }

  async read(storageKey: string): Promise<Buffer> {
    return readFile(join(this.root, storageKey));
  }

  /**
   * Removes a previously-saved file - used when a checklist item is
   * re-uploaded and its old `storageKey` is about to be replaced, so the
   * superseded file doesn't linger on disk forever. Best-effort: a missing
   * file (already gone, or never written) is not an error.
   */
  async delete(storageKey: string): Promise<void> {
    await rm(join(this.root, storageKey), { force: true });
  }
}
