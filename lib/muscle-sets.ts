import type { SupabaseClient } from '@supabase/supabase-js'
import { SECONDARY_SET_WEIGHT, exerciseMuscles, type MuscleGroup } from '@/lib/exercises/muscles'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface MuscleGroupSets {
  sets: number
  exercises: { name: string; sets: number; primary: boolean }[]
}

export interface MuscleSummary {
  totalSets: number
  groups: Partial<Record<MuscleGroup, MuscleGroupSets>>
  unknown: string[]
}

/**
 * Sets per muscle group for a list of done sets (one workout, or a whole week).
 * A set counts fully for its main muscles and half for the helping ones.
 */
export async function muscleSets(
  supabase: SupabaseClient,
  sets: { exercise_id: string; exercise_name: string | null }[],
): Promise<MuscleSummary> {
  const perExercise = new Map<string, { name: string; sets: number }>()
  for (const s of sets) {
    const cur = perExercise.get(s.exercise_id) ?? { name: s.exercise_name ?? s.exercise_id, sets: 0 }
    cur.sets++
    perExercise.set(s.exercise_id, cur)
  }

  const dbIds = Array.from(perExercise.keys()).filter(id => UUID.test(id))
  const fromDb = new Map<string, { primary_muscles: string[] | null; secondary_muscles: string[] | null }>()
  if (dbIds.length) {
    const { data } = await supabase.from('exercises').select('id, primary_muscles, secondary_muscles').in('id', dbIds)
    for (const e of data ?? []) fromDb.set(e.id, e)
  }

  const groups: Partial<Record<MuscleGroup, MuscleGroupSets>> = {}
  const add = (g: MuscleGroup, name: string, n: number, primary: boolean) => {
    const cur = groups[g] ?? (groups[g] = { sets: 0, exercises: [] })
    cur.sets += primary ? n : n * SECONDARY_SET_WEIGHT
    cur.exercises.push({ name, sets: n, primary })
  }
  const unknown: string[] = []
  for (const [id, { name, sets: n }] of Array.from(perExercise)) {
    const m = exerciseMuscles(id, name, fromDb.get(id))
    if (!m.primary.length) unknown.push(name)
    m.primary.forEach(g => add(g, name, n, true))
    m.secondary.forEach(g => add(g, name, n, false))
  }
  for (const g of Object.values(groups)) {
    g.sets = Math.round(g.sets * 2) / 2
    g.exercises.sort((a, b) => Number(b.primary) - Number(a.primary) || b.sets - a.sets)
  }

  return { totalSets: sets.length, groups, unknown }
}

/** { group: sets } — what the 3D model takes. */
export const setsByGroup = (m: MuscleSummary): Record<string, number> =>
  Object.fromEntries(Object.entries(m.groups).map(([g, v]) => [g, v!.sets]))
