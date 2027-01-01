-- Duplicate wardrobe photos: the SHA-256 (lowercase hex) of the exact photo bytes a student
-- uploaded. One student can't add the same photo twice; two students never block each other.
-- Backward-compatible: the column is nullable with no default (a metadata-only change), so
-- existing pieces keep null and are never blocked or compared. The partial unique index only
-- covers rows that have a hash, and also stops two identical uploads sent at the same moment.
alter table clothing_items add column photo_sha256 text
  constraint clothing_items_photo_sha256_check check (photo_sha256 ~ '^[0-9a-f]{64}$');

create unique index clothing_items_user_photo_sha256_key
  on clothing_items (user_id, photo_sha256)
  where photo_sha256 is not null;
