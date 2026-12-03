import { randomUUID } from 'crypto';
import { supabaseAdmin } from '@/lib/supabase';
import {
  extensionFromMime,
  getThumbnailBucket,
  getThumbnailPublicUrl,
  objectPathFromThumbnailPublicUrl,
} from '@/lib/storage-thumbnails';
import { thumbnailUrlForAdminDisplay } from '@/lib/thumbnail-admin-url';

/**
 * Stores an image as a module's thumbnail and returns the updated module.
 * The previous image is removed last, so a failure never leaves the module without one.
 */
export async function saveModuleThumbnail(
  moduleId: string,
  previousUrl: string | null,
  image: Buffer,
  mime: string
) {
  const ext = extensionFromMime(mime);
  if (!ext) throw new Error('Unsupported image type');

  const storage = supabaseAdmin.storage.from(getThumbnailBucket());
  const objectPath = `${moduleId}/${randomUUID()}.${ext}`;

  const { error: uploadError } = await storage.upload(objectPath, image, { contentType: mime, upsert: false });
  if (uploadError) throw new Error(uploadError.message);

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('modules')
    .update({ thumbnail_url: getThumbnailPublicUrl(objectPath) })
    .eq('id', moduleId)
    .select(
      'id, order_index, title, description, video_id, duration_seconds, is_published, created_at, thumbnail_url, module_type'
    )
    .single();

  if (updateError || !updated) {
    await storage.remove([objectPath]);
    throw new Error(updateError?.message ?? 'Update failed');
  }

  const oldPath = objectPathFromThumbnailPublicUrl(previousUrl);
  if (oldPath) await storage.remove([oldPath]);

  const displayUrl = await thumbnailUrlForAdminDisplay(updated.thumbnail_url);
  return { ...updated, thumbnail_url: displayUrl ?? updated.thumbnail_url };
}
