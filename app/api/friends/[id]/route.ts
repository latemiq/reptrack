import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { friendPair } from '@/lib/friends'

/** Accepts a request the other person (`id`) sent me: { action: 'accept' }. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const body = await req.json().catch(() => null)
  if (body?.action !== 'accept') return NextResponse.json({ error: 'Nieznana akcja' }, { status: 400 })

  const pair = friendPair(userId, params.id)
  const { data, error } = await supabaseAdmin().from('friendships')
    .update({ status: 'accepted', accepted_at: new Date().toISOString() })
    .eq('user_a', pair.user_a).eq('user_b', pair.user_b)
    .eq('status', 'pending').eq('requested_by', params.id)
    .select('user_a').maybeSingle()
  if (error) {
    console.error('Friend accept error:', error)
    return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Nie ma takiego zaproszenia' }, { status: 404 })
  return NextResponse.json({ success: true })
}

/**
 * Removes a friend, declines their request or withdraws mine. Workouts the two sent
 * each other go away with the friendship.
 */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const supabase = supabaseAdmin()
  const pair = friendPair(userId, params.id)
  const { error } = await supabase.from('friendships').delete().eq('user_a', pair.user_a).eq('user_b', pair.user_b)
  if (!error) {
    await supabase.from('workout_shares').delete().eq('owner_id', userId).eq('recipient_id', params.id)
    await supabase.from('workout_shares').delete().eq('owner_id', params.id).eq('recipient_id', userId)
  }
  if (error) {
    console.error('Friend remove error:', error)
    return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
