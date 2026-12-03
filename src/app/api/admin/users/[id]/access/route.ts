import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getAdminSession } from '@/lib/auth';
import { parseAccess } from '@/lib/specialisations';

/** Replaces the user's access rights. An empty list removes all access. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const access = parseAccess((await request.json()).access);
    if (!access) return NextResponse.json({ error: 'Invalid access' }, { status: 400 });

    // Revoke first: if the second step fails, the user has too little access, never too much.
    let revoke = supabaseAdmin.from('user_access').delete().eq('user_id', id);
    if (access.length > 0) revoke = revoke.not('access_type', 'in', `(${access.join(',')})`);
    const { error: revokeError } = await revoke;
    if (revokeError) return NextResponse.json({ error: revokeError.message }, { status: 500 });

    if (access.length > 0) {
      const { error } = await supabaseAdmin.from('user_access').upsert(
        access.map((access_type) => ({ user_id: id, access_type })),
        { onConflict: 'user_id,access_type', ignoreDuplicates: true }
      );
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ access });
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
