import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { StorageConfig } from '../../config'
import type { PresignedUrl, StoragePort, StoredObject } from './port'

const expiryFrom = (expiresInSeconds: number): Date =>
  new Date(Date.now() + expiresInSeconds * 1000)

/**
 * The ONE `StoragePort` implementation. It signs URLs and issues a HEAD/DELETE; it never streams bytes
 * through the API. A 404 from HEAD is an ABSENT object, not an error — the completion flow reads that as
 * "the upload did not land" and marks the asset `failed`.
 */
export function createS3Storage(config: StorageConfig): StoragePort {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: { accessKeyId: config.accessKey, secretAccessKey: config.secretKey },
  })
  const { bucket } = config

  return {
    async createUploadUrl(input): Promise<PresignedUrl> {
      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: input.key,
        ContentType: input.contentType,
      })
      const url = await getSignedUrl(client, command, { expiresIn: input.expiresInSeconds })
      return { url, expiresAt: expiryFrom(input.expiresInSeconds) }
    },

    async statObject(input): Promise<StoredObject | null> {
      try {
        const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: input.key }))
        return {
          size: head.ContentLength ?? 0,
          contentType: head.ContentType ?? 'application/octet-stream',
        }
      } catch (err) {
        if (isNotFound(err)) return null
        throw err
      }
    },

    async createDownloadUrl(input): Promise<PresignedUrl> {
      const command = new GetObjectCommand({ Bucket: bucket, Key: input.key })
      const url = await getSignedUrl(client, command, { expiresIn: input.expiresInSeconds })
      return { url, expiresAt: expiryFrom(input.expiresInSeconds) }
    },

    async deleteObject(input): Promise<void> {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: input.key }))
    },
  }
}

/** S3/MinIO signal that the object is not there — the metadata status is the reliable check. */
function isNotFound(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } }
  return e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404
}
