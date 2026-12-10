import { randomBytes } from 'crypto'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { PERSON_COLUMNS, generateInviteCode, toPersonSummary, type PersonSummary } from '@/lib/trainer'

/** A pair of users is stored once, smaller id first. */
export const friendPair = (a: string, b: string) => (a < b ? { user_a: a, user_b: b } : { user_a: b, user_b: a })

export interface FriendRow {
  user_a: string
  user_b: string
  requested_by: string
  status: 'pending' | 'accepted'
  created_at: string
  accepted_at: string | null
}

export const otherUser = (row: Pick<FriendRow, 'user_a' | 'user_b'>, me: string) => (row.user_a === me ? row.user_b : row.user_a)

/** The user's permanent friend code, created on first use. */
export async function friendCode(userId: string): Promise<string> {
  const supabase = supabaseAdmin()
  const { data } = await supabase.from('profiles').select('friend_code').eq('id', userId).maybeSingle()
  if (data?.friend_code) return data.friend_code
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateInviteCode(8)
    // `is null` keeps a code set by a parallel request; the unique index rejects a clash with another user.
    const { error } = await supabase.from('profiles').update({ friend_code: code }).eq('id', userId).is('friend_code', null)
    if (!error) break
  }
  const { data: after } = await supabase.from('profiles').select('friend_code').eq('id', userId).maybeSingle()
  if (!after?.friend_code) throw new Error('friend code not created')
  return after.friend_code
}

/** Every friendship row of the user, accepted and pending. */
export async function friendRows(userId: string): Promise<FriendRow[]> {
  const { data, error } = await supabaseAdmin()
    .from('friendships')
    .select('user_a, user_b, requested_by, status, created_at, accepted_at')
    .or(`user_a.eq.${userId},user_b.eq.${userId}`)
  if (error) throw error
  return (data ?? []) as FriendRow[]
}

export async function people(ids: string[]): Promise<Map<string, PersonSummary>> {
  const out = new Map<string, PersonSummary>()
  if (!ids.length) return out
  const { data } = await supabaseAdmin().from('profiles').select(PERSON_COLUMNS).in('id', ids)
  for (const p of data ?? []) out.set(p.id, toPersonSummary(p))
  return out
}

/** Friends see a name and a picture, never each other's email. */
export const publicPerson = (id: string, p: PersonSummary | undefined) => ({
  id,
  name: p && p.name !== p.email ? p.name : (p?.email?.split('@')[0] ?? 'Znajomy'),
  imageUrl: p?.imageUrl ?? null,
})

/** Ids of the user's accepted friends. */
export async function acceptedFriendIds(userId: string): Promise<Set<string>> {
  const rows = await friendRows(userId)
  return new Set(rows.filter(r => r.status === 'accepted').map(r => otherUser(r, userId)))
}

/** Public link token: 12 url-safe characters. */
export const shareToken = () => randomBytes(9).toString('base64url')

export const WORKOUT_SHARE_COLUMNS =
  'id, name, notes, started_at, duration_seconds, total_tonnage, warmup, workout_sets(exercise_id, exercise_name, exercise_position, set_number, reps, weight_kg)'
