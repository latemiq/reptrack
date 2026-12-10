// Fixing a finished workout: the phone sends the whole corrected list, the server replaces the sets.

export interface EditedSet { weightKg: number | null; reps: number | null }
export interface EditedExercise { exerciseId: string; name: string | null; sets: EditedSet[] }
export interface WorkoutEdit { name: string; exercises: EditedExercise[] }

export interface StoredSet {
  exercise_id: string
  exercise_name: string | null
  exercise_position: number
  set_number: number
  reps: number | null
  weight_kg: number | string | null
  rpe: number | string | null
  completed_at: string | null
}

const MAX_KG = 1000
const MAX_REPS = 3600 // holds are logged in seconds

function number(v: unknown, max: number, integer: boolean): number | null | undefined {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
  if (!Number.isFinite(n) || n < 0 || n > max) return undefined
  if (n === 0) return null
  return integer ? Math.round(n) : Math.round(n * 100) / 100
}

/** The phone's edit, checked. Returns an error message (Polish) instead when something is off. */
export function sanitizeEdit(raw: unknown): WorkoutEdit | string {
  if (!raw || typeof raw !== 'object') return 'Nieprawidłowe dane treningu'
  const body = raw as Record<string, unknown>
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
  if (!name) return 'Podaj nazwę treningu'
  if (!Array.isArray(body.exercises) || body.exercises.length > 60) return 'Nieprawidłowa lista ćwiczeń'

  const exercises: EditedExercise[] = []
  for (const e of body.exercises as Record<string, unknown>[]) {
    if (!e || typeof e.exerciseId !== 'string' || !e.exerciseId || e.exerciseId.length > 200 || !Array.isArray(e.sets)) return 'Nieprawidłowa lista ćwiczeń'
    const sets: EditedSet[] = []
    for (const s of (e.sets as Record<string, unknown>[]).slice(0, 50)) {
      const weightKg = number(s?.weightKg, MAX_KG, false)
      const reps = number(s?.reps, MAX_REPS, true)
      if (weightKg === undefined) return 'Ciężar musi być liczbą od 0 do 1000 kg'
      if (reps === undefined) return 'Powtórzenia muszą być liczbą od 0 do 3600'
      // An empty row is a set that wasn't done.
      if (weightKg != null || reps != null) sets.push({ weightKg, reps })
    }
    if (sets.length) exercises.push({ exerciseId: e.exerciseId, name: typeof e.name === 'string' ? e.name.slice(0, 200) : null, sets })
  }
  if (!exercises.length) return 'Trening musi mieć przynajmniej jedną serię. Żeby go usunąć, użyj „Usuń trening”.'
  return { name, exercises }
}

/**
 * New rows for workout_sets. A set still at the same exercise and number keeps its RPE and the time
 * it was ticked off; everything else comes from the edit.
 */
export function buildSets(workoutId: string, edit: WorkoutEdit, old: StoredSet[]) {
  const before = new Map(old.map(s => [`${s.exercise_id}|${s.exercise_position}|${s.set_number}`, s]))
  return edit.exercises.flatMap((ex, position) => ex.sets.map((s, i) => {
    const prev = before.get(`${ex.exerciseId}|${position}|${i + 1}`)
    return {
      workout_id: workoutId,
      exercise_id: ex.exerciseId,
      exercise_name: ex.name ?? prev?.exercise_name ?? null,
      exercise_position: position,
      set_number: i + 1,
      weight_kg: s.weightKg,
      reps: s.reps,
      rpe: prev?.rpe ?? null,
      completed_at: prev?.completed_at ?? null,
    }
  }))
}

export const tonnageOf = (edit: WorkoutEdit) =>
  Math.round(edit.exercises.reduce((t, e) => t + e.sets.reduce((u, s) => u + (s.weightKg && s.reps ? s.weightKg * s.reps : 0), 0), 0) * 100) / 100
