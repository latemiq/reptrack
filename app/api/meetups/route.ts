import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { acceptedFriendIds } from '@/lib/friends'
import { meetupsView, recentGyms, sanitizeGym, sanitizeStart, upcomingFor } from '@/lib/meetups'

const dbError = (err: unknown) => {
  console.error('Meetups error:', err)
  return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
}

/** Upcoming trainings with friends (mine and the ones I'm invited to) and my recent gyms. */
export async function GET() {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  try {
    const [{ meetups, participants }, gyms] = await Promise.all([upcomingFor(userId), recentGyms(userId)])
    const list = await meetupsView(userId, meetups, participants)
    return NextResponse.json({ meetups: list, gyms, unseen: list.filter(m => m.isNew && !m.cancelled).length })
  } catch (err) {
    return dbError(err)
  }
}

/**
 * Sets up a training: { friends: [ids], startsAt, gym: { name, address?, lat?, lon? }, templateId?, note? }.
 * Only accepted friends can be invited; the chosen template is copied, so later edits don't change it.
 */
export async function POST(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  const body = await req.json().catch(() => null)

  const startsAt = sanitizeStart(body?.startsAt)
  if (!startsAt) return NextResponse.json({ error: 'Wybierz termin w przyszłości (najwyżej pół roku naprzód).' }, { status: 400 })
  const gym = sanitizeGym(body?.gym)
  if (!gym) return NextResponse.json({ error: 'Wybierz siłownię.' }, { status: 400 })

  const asked: unknown[] = Array.isArray(body?.friends) ? body.friends.slice(0, 30) : []
  const ids = Array.from(new Set(asked.filter((x): x is string => typeof x === 'string' && x !== userId)))
  if (!ids.length) return NextResponse.json({ error: 'Wybierz przynajmniej jednego znajomego.' }, { status: 400 })
  const friends = await acceptedFriendIds(userId).catch(() => null)
  if (!friends) return dbError('friend list')
  const invited = ids.filter(id => friends.has(id))
  if (!invited.length) return NextResponse.json({ error: 'Możesz zapraszać tylko znajomych.' }, { status: 403 })

  const supabase = supabaseAdmin()
  let plan: { name: string; exercises: unknown[] } | null = null
  if (typeof body?.templateId === 'string') {
    const { data: t } = await supabase.from('workout_templates').select('name, exercises, warmup')
      .eq('id', body.templateId).eq('user_id', userId).maybeSingle()
    if (t) plan = { name: t.name, exercises: t.exercises ?? [], ...(Array.isArray(t.warmup) && t.warmup.length ? { warmup: t.warmup } : {}) }
  }
  const note = typeof body?.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : null

  const { data: meetup, error } = await supabase.from('meetups').insert({
    organizer_id: userId, starts_at: startsAt,
    gym_name: gym.name, gym_address: gym.address, gym_lat: gym.lat, gym_lon: gym.lon,
    plan, note,
  }).select('id').single()
  if (error || !meetup) return dbError(error)

  const { error: partError } = await supabase.from('meetup_participants')
    .insert(invited.map(user_id => ({ meetup_id: meetup.id, user_id })))
  if (partError) {
    await supabase.from('meetups').delete().eq('id', meetup.id)
    return dbError(partError)
  }
  return NextResponse.json({ id: meetup.id, invited: invited.length })
}

/** Marks every invitation I have as seen (after the home screen showed them). */
export async function PATCH() {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  await supabaseAdmin().from('meetup_participants').update({ seen_at: new Date().toISOString() })
    .eq('user_id', userId).is('seen_at', null)
  return NextResponse.json({ success: true })
}
