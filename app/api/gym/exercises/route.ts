import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'

/** Exercises I've done, most recent first: { exercises: [{ id, name, sessions, lastAt, topWeightKg }] }. */
export async function GET() {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const { data, error } = await supabaseAdmin()
    .from('workouts')
    .select('id, started_at, workout_sets(exercise_id, exercise_name, weight_kg)')
    .eq('user_id', userId).not('finished_at', 'is', null)
    .order('started_at', { ascending: false })
    .limit(500)
  if (error) {
    console.error('Exercise list error:', error)
    return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
  }

  const list = new Map<string, { id: string; name: string; sessions: number; lastAt: string; topWeightKg: number | null }>()
  for (const w of data ?? []) {
    const seen = new Set<string>()
    for (const s of (w.workout_sets ?? []) as { exercise_id: string; exercise_name: string | null; weight_kg: number | string | null }[]) {
      const e = list.get(s.exercise_id) ?? { id: s.exercise_id, name: s.exercise_name ?? s.exercise_id, sessions: 0, lastAt: w.started_at, topWeightKg: null }
      if (!seen.has(s.exercise_id)) { e.sessions++; seen.add(s.exercise_id) }
      const kg = Number(s.weight_kg ?? 0)
      if (kg > 0 && (e.topWeightKg == null || kg > e.topWeightKg)) e.topWeightKg = kg
      list.set(s.exercise_id, e)
    }
  }
  return NextResponse.json({ exercises: Array.from(list.values()) })
}
