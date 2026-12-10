import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getUserId, unauthorized } from '@/lib/api-auth'
import { buildSets, sanitizeEdit, tonnageOf, type StoredSet } from '@/lib/workout-edit'

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const { error } = await supabaseAdmin().from('workouts').delete().eq('id', params.id).eq('user_id', userId)
  if (error) {
    console.error('Workout delete error:', error)
    return NextResponse.json({ error: 'Usuwanie nie powiodło się' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}

const SET_COLUMNS = 'exercise_id, exercise_name, exercise_position, set_number, reps, weight_kg, rpe, completed_at'

/**
 * Fixes a finished workout: { name, exercises: [{ exerciseId, name, sets: [{ weightKg, reps }] }] }
 * replaces its name and all its sets, and recounts the tonnage. If writing the new sets fails,
 * the old ones are put back.
 */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  const edit = sanitizeEdit(await req.json().catch(() => null))
  if (typeof edit === 'string') return NextResponse.json({ error: edit }, { status: 400 })

  const supabase = supabaseAdmin()
  const { data: workout } = await supabase.from('workouts').select('id, name, total_tonnage')
    .eq('id', params.id).eq('user_id', userId).not('finished_at', 'is', null).maybeSingle()
  if (!workout) return NextResponse.json({ error: 'Nie ma takiego treningu' }, { status: 404 })

  const { data: old, error: readError } = await supabase.from('workout_sets').select(SET_COLUMNS).eq('workout_id', params.id)
  if (readError) return failed(readError)
  const oldRows = (old ?? []) as StoredSet[]
  const rows = buildSets(params.id, edit, oldRows)

  const { error: delError } = await supabase.from('workout_sets').delete().eq('workout_id', params.id)
  if (delError) return failed(delError)
  const { error: insError } = await supabase.from('workout_sets').insert(rows)
  if (insError) {
    if (oldRows.length) await supabase.from('workout_sets').insert(oldRows.map(r => ({ ...r, workout_id: params.id })))
    return failed(insError)
  }

  const { error: wError } = await supabase.from('workouts')
    .update({ name: edit.name, total_tonnage: tonnageOf(edit) }).eq('id', params.id).eq('user_id', userId)
  if (wError) return failed(wError)
  return NextResponse.json({ success: true })
}

function failed(err: unknown) {
  console.error('Workout edit error:', err)
  return NextResponse.json({ error: 'Nie udało się zapisać zmian. Spróbuj ponownie.' }, { status: 500 })
}

/** One finished workout with its sets, for the edit screen. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getUserId()
  if (!userId) return unauthorized()
  const { data, error } = await supabaseAdmin().from('workouts')
    .select(`id, name, started_at, duration_seconds, total_tonnage, workout_sets(${SET_COLUMNS})`)
    .eq('id', params.id).eq('user_id', userId).not('finished_at', 'is', null).maybeSingle()
  if (error) return failed(error)
  if (!data) return NextResponse.json({ error: 'Nie ma takiego treningu' }, { status: 404 })
  return NextResponse.json({ workout: data })
}
