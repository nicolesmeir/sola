/**
 * Photo storage. Deployed: a private Railway Bucket (S3 API). Local development and tests:
 * an in-memory store, which deployed environments refuse (see assertFakesAllowed).
 *
 * Browsers never talk to the bucket: photos are shown through SOLA's own address
 * (`/photos/<key>` on the frontend → `GET /api/photos/<key>` here, session and ownership
 * checked). User decision 2026-12-27, after a campus network's DNS filter blocked the
 * bucket's storage domain and every photo broke while the site itself loaded.
 *
 * Keys are always `{inspiration|wardrobe}/{userId}/{uuid}.jpg`, made here from the session's
 * user id. Never accept a key from a client without isOwnPhotoKey().
 */
import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export interface PhotoStorage {
  put(key: string, jpeg: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  /** Where the student's browser loads the photo: SOLA's own address, never the bucket. */
  displayUrl(key: string): Promise<string>;
}

/** The same-origin path a photo is shown at (served by the frontend's /photos route). */
export const photoPath = (key: string) => `/photos/${key}`;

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
    async displayUrl(key) {
      return photoPath(key);
    },
  };
}

/** Local/test only: photos live in memory (shown through the same /photos route as deployed). */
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
      return photoPath(key);
    },
    keys: () => [...files.keys()],
  };
}
