import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { ensureProfile, getUserId, unauthorized } from '@/lib/api-auth'
import { normalizeInviteCode } from '@/lib/trainer'
import { friendCode, friendPair, friendRows, otherUser, people, publicPerson } from '@/lib/friends'

const dbError = (err: unknown) => {
  console.error('Friends error:', err)
  return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
}

/** My friend code, friends, requests waiting for me and requests I sent. */
export async function GET() {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  await ensureProfile(userId)

  try {
    const [code, rows] = await Promise.all([friendCode(userId), friendRows(userId)])
    const who = await people(rows.map(r => otherUser(r, userId)))
    const person = (r: (typeof rows)[number]) => {
      const id = otherUser(r, userId)
      return { ...publicPerson(id, who.get(id)), since: r.accepted_at ?? r.created_at }
    }
    return NextResponse.json({
      code,
      friends: rows.filter(r => r.status === 'accepted').map(person).sort((a, b) => a.name.localeCompare(b.name, 'pl')),
      incoming: rows.filter(r => r.status === 'pending' && r.requested_by !== userId).map(person),
      outgoing: rows.filter(r => r.status === 'pending' && r.requested_by === userId).map(person),
    })
  } catch (err) {
    return dbError(err)
  }
}

/**
 * Adds a friend by their code: { code }. Sends a request they accept; if they had already
 * asked me, it becomes a friendship right away.
 */
export async function POST(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const body = await req.json().catch(() => null)
  const code = normalizeInviteCode(body?.code)
  if (!code) return NextResponse.json({ error: 'Nieprawidłowy kod' }, { status: 400 })

  await ensureProfile(userId)
  const supabase = supabaseAdmin()
  const { data: target } = await supabase.from('profiles').select('id').eq('friend_code', code).maybeSingle()
  if (!target) return NextResponse.json({ error: 'Nie ma nikogo z takim kodem' }, { status: 404 })
  if (target.id === userId) return NextResponse.json({ error: 'To Twój własny kod' }, { status: 400 })

  const pair = friendPair(userId, target.id)
  const { data: existing } = await supabase.from('friendships').select('status, requested_by')
    .eq('user_a', pair.user_a).eq('user_b', pair.user_b).maybeSingle()
  const name = publicPerson(target.id, (await people([target.id])).get(target.id)).name

  if (existing?.status === 'accepted') return NextResponse.json({ error: `Ty i ${name} już jesteście znajomymi` }, { status: 409 })
  if (existing?.requested_by === userId) return NextResponse.json({ status: 'pending', name })
  if (existing) {
    const { error } = await supabase.from('friendships')
      .update({ status: 'accepted', accepted_at: new Date().toISOString() })
      .eq('user_a', pair.user_a).eq('user_b', pair.user_b).eq('status', 'pending')
    if (error) return dbError(error)
    return NextResponse.json({ status: 'accepted', name })
  }

  const { error } = await supabase.from('friendships').insert({ ...pair, requested_by: userId, status: 'pending' })
  // 23505: the other person sent theirs at the same moment; the row exists, nothing to add.
  if (error && error.code !== '23505') return dbError(error)
  return NextResponse.json({ status: 'pending', name })
}
