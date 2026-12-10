import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { sanitizeWarmup } from '@/lib/warmup'

interface IncomingSet {
  weightKg: number | null
  reps: number | null
  rpe: number | null
  done: boolean
  completedAt?: number
}

interface IncomingExercise {
  exerciseId: string
  name?: string
  sets: IncomingSet[]
}

interface IncomingWorkout {
  templateId?: string | null
  name: string
  notes?: string
  startedAt: number
  /** When the athlete tapped "Zakończ". A workout saved offline is sent later, so the server's clock is wrong for it. */
  finishedAt?: number
  exercises: IncomingExercise[]
  warmup?: unknown
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const { searchParams } = new URL(req.url)
  const requestedLimit = Number(searchParams.get('limit') ?? '30')
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.floor(requestedLimit), 1), 100) : 30

  const { data, error } = await supabaseAdmin()
    .from('workouts')
    .select('id, template_id, name, notes, started_at, finished_at, duration_seconds, total_tonnage, warmup, workout_sets(exercise_id, exercise_name, exercise_position, set_number, reps, weight_kg, rpe)')
    .eq('user_id', userId)
    .not('finished_at', 'is', null)
    .order('started_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error('Workouts fetch error:', error)
    return NextResponse.json({ error: 'Błąd bazy danych. Spróbuj ponownie.' }, { status: 500 })
  }

  return NextResponse.json({ workouts: data ?? [] })
}

export async function POST(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const workout = await req.json().catch(() => null) as IncomingWorkout | null

  if (!workout?.name || !Array.isArray(workout.exercises)) {
    return NextResponse.json({ error: 'Nieprawidłowe dane treningu' }, { status: 400 })
  }

  const now = Date.now()
  if (!Number.isFinite(workout.startedAt) || workout.startedAt > now) {
    return NextResponse.json({ error: 'Nieprawidłowy czas rozpoczęcia treningu' }, { status: 400 })
  }
  // The phone's finish time when it makes sense (after the start, not in the future), else now.
  const finishedAt = Number.isFinite(workout.finishedAt) && workout.finishedAt! >= workout.startedAt && workout.finishedAt! <= now + 5 * 60_000
    ? Math.min(workout.finishedAt!, now)
    : now
  if (workout.exercises.some(ex => !ex.exerciseId || !Array.isArray(ex.sets))) {
    return NextResponse.json({ error: 'Nieprawidłowa lista ćwiczeń' }, { status: 400 })
  }

  // A workout with no completed set isn't a workout — it would only inflate the weekly count.
  if (!workout.exercises.some(ex => ex.sets.some(s => s.done))) {
    return NextResponse.json({ error: 'Pusty trening — zalicz przynajmniej jedną serię, żeby go zapisać' }, { status: 400 })
  }

  const warmup = sanitizeWarmup(workout.warmup)
  const durationSeconds = Math.floor((finishedAt - workout.startedAt) / 1000)

  const tonnage = workout.exercises.reduce((sum, ex) =>
    sum + ex.sets.reduce((s, set) => {
      if (!set.done || !set.weightKg || !set.reps) return s
      return s + set.weightKg * set.reps
    }, 0), 0)

  const supabase = supabaseAdmin()

  // A workout saved offline may be sent twice (the answer got lost on a bad connection).
  // The same start time means the same workout: keep the first copy.
  const startedIso = new Date(workout.startedAt).toISOString()
  const { data: already } = await supabase.from('workouts').select('id')
    .eq('user_id', userId).eq('started_at', startedIso).not('finished_at', 'is', null).limit(1).maybeSingle()
  if (already) return NextResponse.json({ id: already.id, success: true, duplicate: true })

  const { data: workoutRow, error: workoutErr } = await supabase
    .from('workouts')
    .insert({
      user_id: userId,
      template_id: workout.templateId,
      name: workout.name,
      notes: workout.notes,
      started_at: startedIso,
      finished_at: new Date(finishedAt).toISOString(),
      duration_seconds: durationSeconds,
      total_tonnage: tonnage,
      // Only when there is one, so saving keeps working on a database without the column.
      ...(warmup.length ? { warmup } : {}),
    })
    .select('id')
    .single()

  if (workoutErr || !workoutRow) {
    console.error('Insert workout error:', workoutErr)
    return NextResponse.json({ error: 'Zapis treningu nie powiódł się' }, { status: 500 })
  }

  const setsToInsert = workout.exercises.flatMap((ex, exPos) =>
    ex.sets
      .filter(s => s.done)
      .map((s, idx) => ({
        workout_id: workoutRow.id,
        exercise_id: ex.exerciseId,
        exercise_name: typeof ex.name === 'string' ? ex.name : null,
        exercise_position: exPos,
        set_number: idx + 1,
        weight_kg: s.weightKg,
        reps: s.reps,
        rpe: s.rpe,
        completed_at: s.completedAt ? new Date(s.completedAt).toISOString() : null,
      }))
  )

  if (setsToInsert.length > 0) {
    const { error: setsErr } = await supabase.from('workout_sets').insert(setsToInsert)
    if (setsErr) {
      console.error('Insert sets error:', setsErr)
      await supabase.from('workouts').delete().eq('id', workoutRow.id)
      return NextResponse.json({ error: 'Zapis serii nie powiódł się' }, { status: 500 })
    }
  }

  if (workout.templateId && UUID_RE.test(workout.templateId)) {
    await supabase
      .from('workout_templates')
      .update({ last_used_at: new Date(finishedAt).toISOString() })
      .eq('id', workout.templateId)
      .eq('user_id', userId)
  }

  return NextResponse.json({ id: workoutRow.id, success: true })
}
