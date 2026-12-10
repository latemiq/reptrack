import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { appDate, appMonday } from '@/lib/app-time'
import { muscleSets } from '@/lib/muscle-sets'

/**
 * Sets per muscle group in the current week (Monday–Sunday) for the 3D muscle map.
 * `?week=-1` gives last week. A set counts fully for its main muscles and half for helping ones.
 */
export async function GET(req: Request) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const offset = Math.min(0, Math.max(-52, Math.trunc(Number(new URL(req.url).searchParams.get('week') ?? 0)) || 0))
  const now = new Date()
  const from = appMonday(now, offset)
  const to = appMonday(now, offset + 1)

  const supabase = supabaseAdmin()
  const { data: workouts, error } = await supabase.from('workouts')
    .select('id, workout_sets(exercise_id, exercise_name)')
    .eq('user_id', userId).not('finished_at', 'is', null)
    .gte('started_at', from.toISOString()).lt('started_at', to.toISOString())

  if (error) {
    console.error('Muscle map error:', error)
    return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
  }

  const sets = (workouts ?? []).flatMap(w => (w.workout_sets ?? []) as { exercise_id: string; exercise_name: string | null }[])
  const summary = await muscleSets(supabase, sets)

  return NextResponse.json({
    weekStart: appDate(from),
    workouts: workouts?.length ?? 0,
    ...summary,
  })
}
