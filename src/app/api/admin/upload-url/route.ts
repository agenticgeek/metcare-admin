import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';

const MAX_BYTES = 4 * 1024 * 1024 * 1024;
/** Used when the browser could not read the video's duration. */
const FALLBACK_DURATION_SECONDS = 60 * 60;
const MAX_DURATION_SECONDS = 6 * 60 * 60;

const b64 = (value: string) => Buffer.from(value, 'utf8').toString('base64');

function streamConfig() {
  const { CF_ACCOUNT_ID, CF_STREAM_API_TOKEN } = process.env;
  if (!CF_ACCOUNT_ID || !CF_STREAM_API_TOKEN) return null;
  return {
    url: `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/stream`,
    headers: { Authorization: `Bearer ${CF_STREAM_API_TOKEN}` },
  };
}

/** Creates a one-time URL the browser uploads to directly; the API token stays on the server. */
export async function POST(request: Request) {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const config = streamConfig();
    if (!config) return NextResponse.json({ error: 'Cloudflare credentials missing' }, { status: 500 });

    const { uploadLength, name, durationSeconds } = await request.json();
    if (!Number.isInteger(uploadLength) || uploadLength <= 0 || uploadLength > MAX_BYTES) {
      return NextResponse.json({ error: 'Invalid file size' }, { status: 400 });
    }

    // Cloudflare reserves this much storage time until the upload finishes.
    const maxDuration =
      typeof durationSeconds === 'number' && durationSeconds > 0
        ? Math.min(Math.ceil(durationSeconds) + 60, MAX_DURATION_SECONDS)
        : FALLBACK_DURATION_SECONDS;
    const label = typeof name === 'string' && name.trim() ? name.trim().slice(0, 200) : 'Admin Video';

    const cfResponse = await fetch(`${config.url}?direct_user=true`, {
      method: 'POST',
      headers: {
        ...config.headers,
        'Tus-Resumable': '1.0.0',
        'Upload-Length': String(uploadLength),
        'Upload-Metadata': `name ${b64(label)},requiresignedurls,maxDurationSeconds ${b64(String(maxDuration))}`,
      },
    });

    if (!cfResponse.ok) {
      console.error('[upload-url]', cfResponse.status, await cfResponse.text());
      return NextResponse.json({ error: `Cloudflare error ${cfResponse.status}` }, { status: 502 });
    }

    const uid = cfResponse.headers.get('stream-media-id');
    const uploadUrl = cfResponse.headers.get('location');
    if (!uid || !uploadUrl) {
      return NextResponse.json({ error: 'Cloudflare returned no upload URL' }, { status: 502 });
    }

    return NextResponse.json({ uploadUrl, uid });
  } catch (err) {
    console.error('[upload-url]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** Discards an upload that never became a module. Refuses if a module uses the video. */
export async function DELETE(request: Request) {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const config = streamConfig();
    if (!config) return NextResponse.json({ error: 'Cloudflare credentials missing' }, { status: 500 });

    const uid = new URL(request.url).searchParams.get('uid');
    if (!uid || !/^[a-f0-9]{32}$/.test(uid)) {
      return NextResponse.json({ error: 'Invalid uid' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin.from('modules').select('id').eq('video_id', uid).limit(1);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (data.length > 0) return NextResponse.json({ error: 'Video is in use' }, { status: 409 });

    // The account also holds videos that are not modules (e.g. public clips),
    // so only discard recent uploads that require signed URLs, as ours do.
    const infoResponse = await fetch(`${config.url}/${uid}`, { headers: config.headers });
    if (infoResponse.status === 404) return NextResponse.json({ success: true });
    const video = (await infoResponse.json()).result;
    const ageMs = Date.now() - new Date(video?.created ?? 0).getTime();
    if (!infoResponse.ok || !video?.requireSignedURLs || ageMs > 24 * 60 * 60 * 1000) {
      return NextResponse.json({ error: 'Not a recent upload' }, { status: 409 });
    }

    const cfResponse = await fetch(`${config.url}/${uid}`, { method: 'DELETE', headers: config.headers });
    if (!cfResponse.ok && cfResponse.status !== 404) {
      return NextResponse.json({ error: `Cloudflare error ${cfResponse.status}` }, { status: 502 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[upload-url delete]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
