import type { Context } from 'hono';
import type { Env, Variables } from '../types';
import { InvalidImageContainer, privateImageResponse, stripImageMetadata } from './imageMetadata';

/**
 * Photo storage. New uploads go to R2 (PHOTOS binding) under `r2/<owner>/<property>/<image>.<ext>`.
 * Photos uploaded before R2 was connected stay in D1 (`property_image_data`, served as `d1/<id>`)
 * until an administrator moves them with the storage migration.
 */
type C = Context<{ Bindings: Env; Variables: Variables }>;

export const r2Key = (ownerUid: string, propertyId: string, imageId: string, contentType: string) =>
  `r2/${ownerUid}/${propertyId}/${imageId}.${contentType.split('/')[1] ?? 'bin'}`;
export const isR2Key = (key: unknown): key is string => typeof key === 'string' && key.startsWith('r2/');

/** Reads a photo by storage key (R2 or legacy D1) and returns it with metadata stripped. */
export async function photoResponse(c: C, image: { id: string; content_type: string }, key: string | null) {
  if (isR2Key(key)) {
    if (!c.env.PHOTOS) return null;
    const object = await c.env.PHOTOS.get(key);
    return object ? privateImageResponse(new Uint8Array(await object.arrayBuffer()), image.content_type) : null;
  }
  const row = await c.env.DB.prepare('SELECT data FROM property_image_data WHERE image_id=?').bind(image.id).first<{ data: number[] | ArrayBuffer }>();
  return row ? privateImageResponse(new Uint8Array(row.data as ArrayBuffer), image.content_type) : null;
}

/** Best-effort removal of R2 objects after their database rows are gone. */
export async function deleteR2(c: C, keys: (string | null | undefined)[]) {
  const objects = [...new Set(keys.filter(isR2Key))];
  if (objects.length && c.env.PHOTOS) await c.env.PHOTOS.delete(objects).catch(() => undefined);
}

/** Moves up to `limit` legacy D1 photos to R2. Each one is verified in R2 before its D1 copy is deleted. */
export async function migrateD1Photos(c: C, limit: number) {
  if (!c.env.PHOTOS) throw new Error('R2_NOT_CONNECTED');
  const rows = await c.env.DB.prepare(`SELECT i.id,i.owner_uid,i.property_id,i.content_type,i.staging_key,i.public_key,d.data
    FROM property_images i JOIN property_image_data d ON d.image_id=i.id ORDER BY i.created_at LIMIT ?`).bind(limit).all<any>();
  let moved = 0, failed = 0;
  for (const row of rows.results) {
    try {
      let bytes = new Uint8Array(row.data as ArrayBuffer);
      // Legacy uploads may still carry camera metadata; store the cleaned version.
      try { bytes = stripImageMetadata(bytes, row.content_type); } catch (error) { if (!(error instanceof InvalidImageContainer)) throw error; }
      const key = r2Key(row.owner_uid, row.property_id, row.id, row.content_type);
      await c.env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: row.content_type } });
      const head = await c.env.PHOTOS.head(key);
      if (!head || head.size !== bytes.byteLength) throw new Error('R2 verification failed');
      const [updated] = await c.env.DB.batch([
        c.env.DB.prepare('UPDATE property_images SET staging_key=?,public_key=CASE WHEN public_key IS NULL THEN NULL ELSE ? END,bytes=? WHERE id=? AND staging_key IS ?')
          .bind(key, key, bytes.byteLength, row.id, row.staging_key),
        c.env.DB.prepare('DELETE FROM property_image_data WHERE image_id=? AND EXISTS(SELECT 1 FROM property_images WHERE id=? AND staging_key=?)').bind(row.id, row.id, key),
      ]);
      if (updated?.meta.changes) moved++; else { await c.env.PHOTOS.delete(key); failed++; }
    } catch { failed++; }
  }
  const remaining = (await c.env.DB.prepare('SELECT COUNT(*) n FROM property_image_data').first<{ n: number }>())?.n ?? 0;
  return { moved, failed, remaining };
}

/**
 * Deletes R2 photo files that no current photo row uses (deleted photos, removed listings,
 * interrupted uploads). Files newer than an hour are skipped so uploads in progress are safe.
 */
export async function cleanupUnusedR2(c: C) {
  if (!c.env.PHOTOS) throw new Error('R2_NOT_CONNECTED');
  const used = new Set<string>();
  const rows = await c.env.DB.prepare("SELECT staging_key,public_key FROM property_images WHERE status!='DELETED'").all<{ staging_key: string | null; public_key: string | null }>();
  for (const row of rows.results) { if (isR2Key(row.staging_key)) used.add(row.staging_key); if (isR2Key(row.public_key)) used.add(row.public_key); }
  const cutoff = Date.now() - 3_600_000;
  let cursor: string | undefined, checked = 0;
  const unused: string[] = [];
  do {
    const page = await c.env.PHOTOS.list({ prefix: 'r2/', cursor, limit: 1000 });
    for (const object of page.objects) {
      checked++;
      if (!used.has(object.key) && new Date(object.uploaded).getTime() < cutoff) unused.push(object.key);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  for (let i = 0; i < unused.length; i += 1000) await c.env.PHOTOS.delete(unused.slice(i, i + 1000));
  return { checked, removed: unused.length };
}
