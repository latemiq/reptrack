import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { exerciseProgress, type ProgressSet } from '@/lib/exercise-progress'

/** One exercise over time: every session's sets, the heaviest set per session, and records. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  const id = decodeURIComponent(params.id).slice(0, 200)

  const { data, error } = await supabaseAdmin()
    .from('workouts')
    .select('id, started_at, workout_sets!inner(exercise_id, exercise_name, set_number, reps, weight_kg)')
    .eq('user_id', userId).not('finished_at', 'is', null)
    .eq('workout_sets.exercise_id', id)
    .order('started_at', { ascending: false })
    .limit(200)
  if (error) {
    console.error('Exercise progress error:', error)
    return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
  }

  let name = id
  const sets: ProgressSet[] = []
  for (const w of data ?? []) {
    for (const s of (w.workout_sets ?? []) as { exercise_id: string; exercise_name: string | null; set_number: number; reps: number | null; weight_kg: number | string | null }[]) {
      if (s.exercise_id !== id) continue
      if (s.exercise_name && name === id) name = s.exercise_name
      sets.push({ workoutId: w.id, startedAt: w.started_at, setNumber: s.set_number, reps: s.reps, weightKg: s.weight_kg == null ? null : Number(s.weight_kg) })
    }
  }
  return NextResponse.json({ id, name, ...exerciseProgress(name, sets) })
}
