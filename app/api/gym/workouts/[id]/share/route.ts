import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { acceptedFriendIds, shareToken } from '@/lib/friends'
import { muscleSets, setsByGroup } from '@/lib/muscle-sets'

const dbError = (err: unknown) => {
  console.error('Workout share error:', err)
  return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
}

const linkUrl = (req: NextRequest, token: string) => `${new URL(req.url).origin}/w/${token}`

async function ownWorkout(id: string, userId: string) {
  const { data } = await supabaseAdmin().from('workouts')
    .select('id, workout_sets(exercise_id, exercise_name)')
    .eq('id', id).eq('user_id', userId).not('finished_at', 'is', null).maybeSingle()
  return data
}

/** For the share screen: the workout's muscles, its public link if made, and who already got it. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const workout = await ownWorkout(params.id, userId)
  if (!workout) return NextResponse.json({ error: 'Nie ma takiego treningu' }, { status: 404 })

  const supabase = supabaseAdmin()
  const [summary, shares] = await Promise.all([
    muscleSets(supabase, (workout.workout_sets ?? []) as { exercise_id: string; exercise_name: string | null }[]),
    supabase.from('workout_shares').select('recipient_id, token').eq('workout_id', params.id),
  ])
  if (shares.error) return dbError(shares.error)

  const token = shares.data?.find(s => s.token)?.token
  return NextResponse.json({
    muscles: setsByGroup(summary),
    link: token ? linkUrl(req, token) : null,
    sentTo: (shares.data ?? []).map(s => s.recipient_id).filter(Boolean),
  })
}

/**
 * Shares a finished workout: { recipients: [friend ids] } sends it to friends,
 * { link: true } returns a public link (the same one every time).
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const body = await req.json().catch(() => null)
  const workout = await ownWorkout(params.id, userId)
  if (!workout) return NextResponse.json({ error: 'Nie ma takiego treningu' }, { status: 404 })
  const supabase = supabaseAdmin()

  if (body?.link === true) {
    const { data: existing, error } = await supabase.from('workout_shares').select('token')
      .eq('workout_id', params.id).not('token', 'is', null).maybeSingle()
    if (error) return dbError(error)
    if (existing?.token) return NextResponse.json({ url: linkUrl(req, existing.token) })

    const token = shareToken()
    const { error: insertError } = await supabase.from('workout_shares').insert({ workout_id: params.id, owner_id: userId, token })
    if (insertError?.code === '23505') {
      // Made by a parallel tap: use that one.
      const { data } = await supabase.from('workout_shares').select('token').eq('workout_id', params.id).not('token', 'is', null).maybeSingle()
      if (data?.token) return NextResponse.json({ url: linkUrl(req, data.token) })
    }
    if (insertError) return dbError(insertError)
    return NextResponse.json({ url: linkUrl(req, token) })
  }

  const asked: unknown[] = Array.isArray(body?.recipients) ? body.recipients.slice(0, 100) : []
  const ids = Array.from(new Set(asked.filter((x): x is string => typeof x === 'string')))
  if (!ids.length) return NextResponse.json({ error: 'Wybierz znajomych' }, { status: 400 })

  const friends = await acceptedFriendIds(userId).catch(() => null)
  if (!friends) return dbError('friend list')
  const allowed = ids.filter(id => friends.has(id))
  if (!allowed.length) return NextResponse.json({ error: 'Możesz wysyłać treningi tylko znajomym' }, { status: 403 })

  // The unique index is partial, which upsert can't target: skip the ones already sent instead.
  const { data: already, error: readError } = await supabase.from('workout_shares').select('recipient_id')
    .eq('workout_id', params.id).in('recipient_id', allowed)
  if (readError) return dbError(readError)
  const fresh = allowed.filter(id => !already?.some(s => s.recipient_id === id))
  if (fresh.length) {
    const { error } = await supabase.from('workout_shares')
      .insert(fresh.map(recipient_id => ({ workout_id: params.id, owner_id: userId, recipient_id })))
    if (error && error.code !== '23505') return dbError(error)
  }
  return NextResponse.json({ sent: allowed.length })
}

/** Turns the public link off. */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  const { error } = await supabaseAdmin().from('workout_shares').delete()
    .eq('workout_id', params.id).eq('owner_id', userId).not('token', 'is', null)
  if (error) return dbError(error)
  return NextResponse.json({ success: true })
}
