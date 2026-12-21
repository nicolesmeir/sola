/**
 * Photo storage. Deployed: a private Railway Bucket (S3 API), shown to the student through
 * short-lived presigned links. Local development and tests: an in-memory store, which
 * deployed environments refuse (see assertFakesAllowed).
 *
 * Keys are always `{inspiration|wardrobe}/{userId}/{uuid}.jpg`, made here from the session's
 * user id. Never accept a key from a client without isOwnPhotoKey().
 */
import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface PhotoStorage {
  put(key: string, jpeg: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  /** A link the student's browser can load for a few minutes. */
  displayUrl(key: string): Promise<string>;
}

/** How long a photo link works. Pages fetch fresh links on every load. */
export const DISPLAY_URL_SECONDS = 10 * 60;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export type PhotoKind = "inspiration" | "wardrobe";

/** A new key `{kind}/{userId}/{uuid}.jpg`, always made from the session's user id. */
export function newPhotoKey(kind: PhotoKind, userId: string): string {
  if (!new RegExp(`^${UUID}$`).test(userId)) throw new Error("invalid user id");
  return `${kind}/${userId}/${randomUUID()}.jpg`;
}

/** True only for a well-formed key of this kind inside this user's own folder. */
export function isOwnPhotoKey(kind: PhotoKind, userId: string, key: unknown): key is string {
  if (typeof key !== "string") return false;
  const m = new RegExp(`^${kind}/(${UUID})/${UUID}\\.jpg$`).exec(key);
  return m !== null && m[1] === userId;
}

export const newInspirationKey = (userId: string) => newPhotoKey("inspiration", userId);
export const isOwnInspirationKey = (userId: string, key: unknown): key is string => isOwnPhotoKey("inspiration", userId, key);

export type BucketConfig = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export function createBucketStorage(cfg: BucketConfig): PhotoStorage {
  // Railway Buckets use virtual-hosted–style URLs (bucket name as subdomain).
  const s3 = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    forcePathStyle: false,
  });
  return {
    async put(key, jpeg) {
      await s3.send(new PutObjectCommand({ Bucket: cfg.bucket, Key: key, Body: jpeg, ContentType: "image/jpeg" }));
    },
    async get(key) {
      const res = await s3.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
      if (!res.Body) throw new Error("photo not found");
      return Buffer.from(await res.Body.transformToByteArray());
    },
    async delete(key) {
      await s3.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
    },
    displayUrl(key) {
      return getSignedUrl(s3, new GetObjectCommand({ Bucket: cfg.bucket, Key: key }), { expiresIn: DISPLAY_URL_SECONDS });
    },
  };
}

/** Local/test only: photos live in memory and are shown as data: URLs. */
export function createMemoryStorage(): PhotoStorage & { keys(): string[] } {
  const files = new Map<string, Buffer>();
  return {
    async put(key, jpeg) {
      files.set(key, jpeg);
    },
    async get(key) {
      const f = files.get(key);
      if (!f) throw new Error("photo not found");
      return f;
    },
    async delete(key) {
      files.delete(key);
    },
    async displayUrl(key) {
      const f = files.get(key);
      return f ? `data:image/jpeg;base64,${f.toString("base64")}` : "";
    },
    keys: () => [...files.keys()],
  };
}
