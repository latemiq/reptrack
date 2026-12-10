import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { WORKOUT_SHARE_COLUMNS, people, publicPerson } from '@/lib/friends'
import { muscleSets, setsByGroup } from '@/lib/muscle-sets'

/** Workouts friends sent me, newest first, with the muscles each one worked. */
export async function GET() {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const supabase = supabaseAdmin()
  const { data: shares, error } = await supabase.from('workout_shares')
    .select(`id, owner_id, seen_at, created_at, workouts(${WORKOUT_SHARE_COLUMNS})`)
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) {
    console.error('Shared workouts error:', error)
    return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
  }

  const list = (shares ?? []).filter(s => s.workouts)
  const who = await people(Array.from(new Set(list.map(s => s.owner_id))))
  const out = await Promise.all(list.map(async s => {
    const w = s.workouts as unknown as { workout_sets: { exercise_id: string; exercise_name: string | null }[] }
    return {
      id: s.id,
      from: publicPerson(s.owner_id, who.get(s.owner_id)),
      sharedAt: s.created_at,
      seen: Boolean(s.seen_at),
      workout: w,
      muscles: setsByGroup(await muscleSets(supabase, w.workout_sets ?? [])),
    }
  }))
  return NextResponse.json({ shares: out, unseen: out.filter(s => !s.seen).length })
}

/** Marks everything sent to me as seen (after opening the list). */
export async function PATCH(_req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  await supabaseAdmin().from('workout_shares').update({ seen_at: new Date().toISOString() })
    .eq('recipient_id', userId).is('seen_at', null)
  return NextResponse.json({ success: true })
}
