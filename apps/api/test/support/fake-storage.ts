import type { PresignedUrl, StoragePort, StoredObject } from '../../src/storage/port'

const grant = (path: string, expiresInSeconds: number): PresignedUrl => ({
  url: `https://fake-storage.test/${path}`,
  expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
})

/**
 * In-memory `StoragePort` for tests — no MinIO. `put` simulates the client's direct PUT landing bytes at
 * a key, so a test drives the completion HEAD by choosing to put (upload succeeded), put a short object
 * (oversized/short), or not put at all (upload never landed → `failed`).
 */
export function createFakeStorage() {
  const objects = new Map<string, StoredObject>()
  // Every key `deleteObject` was asked to remove, in order — the unambiguous signal a cleanup test needs.
  // `has(key) === false` alone cannot tell "deleted" from "never landed"; `deletes` records the intent.
  const deletes: string[] = []
  const port: StoragePort = {
    createUploadUrl: async (input) => grant(`put/${input.key}`, input.expiresInSeconds),
    statObject: async (input) => objects.get(input.key) ?? null,
    createDownloadUrl: async (input) => grant(`get/${input.key}`, input.expiresInSeconds),
    deleteObject: async (input) => {
      deletes.push(input.key)
      objects.delete(input.key)
    },
  }
  return {
    port,
    /** Simulate the client's PUT landing bytes in storage. */
    put: (key: string, object: StoredObject) => objects.set(key, object),
    has: (key: string) => objects.has(key),
    /** The keys `deleteObject` was called with, in order — assert orphan cleanup against this. */
    deletes,
  }
}
