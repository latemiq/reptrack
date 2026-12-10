import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { sanitizeGym, sanitizeStart } from '@/lib/meetups'

const dbError = (err: unknown) => {
  console.error('Meetup update error:', err)
  return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
}

/**
 * An invited friend answers: { response: 'going' | 'declined' }.
 * The organiser changes it: { startsAt?, gym?, note? } (everyone is asked again when the time or
 * place moves), or calls it off: { cancel: true }.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  const body = await req.json().catch(() => null)
  const supabase = supabaseAdmin()

  const { data: meetup } = await supabase.from('meetups').select('id, organizer_id, status').eq('id', params.id).maybeSingle()
  if (!meetup) return NextResponse.json({ error: 'Nie ma takiego treningu' }, { status: 404 })

  if (body?.response === 'going' || body?.response === 'declined') {
    if (meetup.status === 'cancelled') return NextResponse.json({ error: 'Ten trening został odwołany' }, { status: 409 })
    const now = new Date().toISOString()
    const { data, error } = await supabase.from('meetup_participants')
      .update({ response: body.response, responded_at: now, seen_at: now })
      .eq('meetup_id', params.id).eq('user_id', userId).select('user_id').maybeSingle()
    if (error) return dbError(error)
    if (!data) return NextResponse.json({ error: 'Nie jesteś zaproszony na ten trening' }, { status: 403 })
    return NextResponse.json({ success: true })
  }

  if (meetup.organizer_id !== userId) return NextResponse.json({ error: 'Zmieniać może tylko organizator' }, { status: 403 })

  if (body?.cancel === true) {
    const { error } = await supabase.from('meetups').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', params.id)
    if (error) return dbError(error)
    // Show the cancellation as news to everyone invited.
    await supabase.from('meetup_participants').update({ seen_at: null }).eq('meetup_id', params.id)
    return NextResponse.json({ success: true })
  }

  const patch: Record<string, unknown> = {}
  if (body?.startsAt !== undefined) {
    const startsAt = sanitizeStart(body.startsAt)
    if (!startsAt) return NextResponse.json({ error: 'Wybierz termin w przyszłości (najwyżej pół roku naprzód).' }, { status: 400 })
    patch.starts_at = startsAt
  }
  if (body?.gym !== undefined) {
    const gym = sanitizeGym(body.gym)
    if (!gym) return NextResponse.json({ error: 'Wybierz siłownię.' }, { status: 400 })
    Object.assign(patch, { gym_name: gym.name, gym_address: gym.address, gym_lat: gym.lat, gym_lon: gym.lon })
  }
  if (body?.note !== undefined) patch.note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : null
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nic do zmiany' }, { status: 400 })
  if (meetup.status === 'cancelled') return NextResponse.json({ error: 'Ten trening został odwołany' }, { status: 409 })

  const { error } = await supabase.from('meetups').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', params.id)
  if (error) return dbError(error)
  if (patch.starts_at || patch.gym_name) {
    // New time or place: everyone confirms again.
    await supabase.from('meetup_participants').update({ response: 'invited', responded_at: null, seen_at: null }).eq('meetup_id', params.id)
  }
  return NextResponse.json({ success: true })
}
