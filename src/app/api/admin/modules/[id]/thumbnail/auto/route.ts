import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getAdminSession } from '@/lib/auth';
import { saveModuleThumbnail } from '@/lib/save-thumbnail';

/** Early enough to avoid the "Répétition du geste" caption, late enough to skip a fade-in. */
const FRAME_POSITION = 0.1;

/** Uses a frame of the video as its thumbnail. Never replaces an existing thumbnail. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { CF_ACCOUNT_ID, CF_STREAM_API_TOKEN } = process.env;
    if (!CF_ACCOUNT_ID || !CF_STREAM_API_TOKEN) {
      return NextResponse.json({ error: 'Cloudflare credentials missing' }, { status: 500 });
    }

    const { id } = await params;
    const { data: row, error } = await supabaseAdmin
      .from('modules')
      .select('id, video_id, thumbnail_url')
      .eq('id', id)
      .single();
    if (error || !row) return NextResponse.json({ error: 'Module not found' }, { status: 404 });
    if (row.thumbnail_url) return NextResponse.json({ error: 'Thumbnail already exists' }, { status: 409 });
    if (!row.video_id) return NextResponse.json({ error: 'Module has no video' }, { status: 409 });

    const streamUrl = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/stream/${row.video_id}`;
    const headers = { Authorization: `Bearer ${CF_STREAM_API_TOKEN}` };

    const infoResponse = await fetch(streamUrl, { headers });
    const video = (await infoResponse.json()).result;
    if (!infoResponse.ok || !video) return NextResponse.json({ error: 'Video not found' }, { status: 502 });
    if (video.status?.state !== 'ready' || !video.thumbnail) {
      return NextResponse.json({ error: 'Video is still processing' }, { status: 409 });
    }

    // Protected videos need a signed token in place of the video id, for images too.
    let key: string = row.video_id;
    if (video.requireSignedURLs) {
      const tokenResponse = await fetch(`${streamUrl}/token`, { method: 'POST', headers });
      key = (await tokenResponse.json()).result?.token;
      if (!key) return NextResponse.json({ error: 'Could not sign the video' }, { status: 502 });
    }

    const seconds = Math.max(0, video.duration * FRAME_POSITION).toFixed(1);
    const frame = await fetch(
      `https://${new URL(video.thumbnail).host}/${key}/thumbnails/thumbnail.jpg?time=${seconds}s&height=720`
    );
    if (!frame.ok || !frame.headers.get('content-type')?.startsWith('image/jpeg')) {
      return NextResponse.json({ error: `Cloudflare image error ${frame.status}` }, { status: 502 });
    }

    const saved = await saveModuleThumbnail(id, null, Buffer.from(await frame.arrayBuffer()), 'image/jpeg');
    return NextResponse.json({ module: saved });
  } catch (err) {
    console.error('[thumbnail auto]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
