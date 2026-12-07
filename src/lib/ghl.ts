import { after } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

/**
 * Tells GoHighLevel when someone is invited or sets their password, through the inbound webhook
 * of a GHL workflow (GHL_WEBHOOK_URL). It runs after the response is sent, so admins and students
 * never wait for GHL, and a GHL failure never breaks inviting or activating.
 * The student backend sends the same payload: keep metcare-elearning-backend/src/utils/ghl.js in step.
 */
export type GhlEvent = 'invited' | 'accepted';

const TRAINING_LABELS: Record<string, string> = {
  week: 'WEEK',
  'full-body': 'Body Recovery™',
  'full-face': 'Face Recovery™',
  'scar-recovery': 'Scar Recovery',
  'lymphatic-preop': 'Drainage Lymphatique & Accompagnement pré-opératoire',
};

const TIMEOUT_MS = 8000;

async function post(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

async function send(event: GhlEvent, userId: string, language: string | null): Promise<void> {
  const url = process.env.GHL_WEBHOOK_URL?.trim();
  if (!url) return;

  const [{ data: user, error }, { data: access }] = await Promise.all([
    supabaseAdmin.from('users').select('full_name, email').eq('id', userId).single(),
    supabaseAdmin.from('user_access').select('access_type').eq('user_id', userId),
  ]);
  if (error || !user) {
    console.error('[ghl] user not found, nothing sent:', userId, error?.message);
    return;
  }

  const words = user.full_name.trim().split(/\s+/);
  const codes = (access ?? []).map((row) => row.access_type as string);
  const body = {
    event,
    source: 'MET Academy',
    email: user.email,
    full_name: user.full_name.trim(),
    first_name: words[0] ?? '',
    last_name: words.slice(1).join(' '),
    trainings: codes.map((code) => TRAINING_LABELS[code] ?? code).join(', '),
    training_codes: codes.join(','),
    language: language ?? '',
    occurred_at: new Date().toISOString(),
  };

  // One retry for a network error or a GHL server error; a 4xx means the request itself is wrong.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await post(url, body);
      if (res.ok) return;
      if (res.status < 500) {
        console.error('[ghl] webhook refused', event, res.status, await res.text().catch(() => ''));
        return;
      }
      console.error('[ghl] webhook error', event, res.status, `attempt ${attempt}`);
    } catch (err) {
      console.error('[ghl] webhook unreachable', event, `attempt ${attempt}`, err instanceof Error ? err.message : err);
    }
  }
}

/** Queues the GHL update to run after the current response has been sent. */
export function notifyGhl(event: GhlEvent, userId: string, language: string | null = null): void {
  if (!process.env.GHL_WEBHOOK_URL?.trim()) return;
  after(() => send(event, userId, language).catch((err) => console.error('[ghl]', err)));
}
