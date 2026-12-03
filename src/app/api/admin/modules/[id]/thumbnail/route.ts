import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getAdminSession } from '@/lib/auth';
import { extensionFromMime, THUMBNAIL_MAX_BYTES } from '@/lib/storage-thumbnails';
import { saveModuleThumbnail } from '@/lib/save-thumbnail';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: moduleId } = await params;

    const { data: moduleRow, error: fetchError } = await supabaseAdmin
      .from('modules')
      .select('id, thumbnail_url')
      .eq('id', moduleId)
      .single();

    if (fetchError || !moduleRow) {
      return NextResponse.json({ error: 'Module not found' }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'Image file is required' }, { status: 400 });
    }

    if (file.size > THUMBNAIL_MAX_BYTES) {
      return NextResponse.json({ error: 'Image too large (max 5 MB)' }, { status: 400 });
    }

    if (!extensionFromMime(file.type)) {
      return NextResponse.json(
        { error: 'Unsupported image type. Use JPEG, PNG, WebP, or GIF.' },
        { status: 400 }
      );
    }

    const saved = await saveModuleThumbnail(
      moduleId,
      moduleRow.thumbnail_url,
      Buffer.from(await file.arrayBuffer()),
      file.type
    );
    return NextResponse.json({ module: saved });
  } catch (e) {
    console.error('[thumbnail]', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
