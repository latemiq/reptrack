// Progress of one exercise over time, from the raw logged sets.
//
// Only numbers the log really holds: the heaviest set of each session (weight × reps as typed),
// best reps, and volume. No estimated 1RM: weight may be added load only (weighted pull-ups),
// dumbbells are per hand, and `reps` may be seconds for holds, so an estimate would mislead.

export interface ProgressSet { workoutId: string; startedAt: string; setNumber: number; reps: number | null; weightKg: number | null }

export interface Session {
  workoutId: string
  startedAt: string
  sets: { weightKg: number | null; reps: number | null }[]
  /** Heaviest set (ties: more reps). Null when no set has a weight. */
  top: { weightKg: number; reps: number | null } | null
  /** Most reps (or seconds) in one set. */
  bestReps: number | null
  /** Sum of weight × reps over sets that have both. */
  volume: number
}

export interface Progress {
  /** 'weight': the chart follows the heaviest set; 'reps': no set ever had a weight. */
  mode: 'weight' | 'reps'
  /** What `reps` counts. Holds (plank, hang) are logged in seconds. */
  unit: 'powt.' | 's'
  sessions: Session[]
  records: {
    heaviest: { weightKg: number; reps: number | null; startedAt: string } | null
    /** Only for exercises without weight: with weights the most reps is usually a warm-up set. */
    mostReps: { reps: number; weightKg: number | null; startedAt: string } | null
    mostVolume: { volume: number; startedAt: string } | null
  }
}

const HOLD = /deska|plank|hold|wis(?!l)|izometr|l-?sit|hollow|wall ?sit|krzesełko/i

export const unitFor = (name: string): Progress['unit'] => (HOLD.test(name) ? 's' : 'powt.')

const num = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)

/** Sessions oldest first, with records. `sets` may come in any order. */
export function exerciseProgress(name: string, sets: ProgressSet[]): Progress {
  const byWorkout = new Map<string, ProgressSet[]>()
  for (const s of sets) {
    const list = byWorkout.get(s.workoutId) ?? []
    list.push(s)
    byWorkout.set(s.workoutId, list)
  }

  const sessions: Session[] = Array.from(byWorkout.values()).map(list => {
    list.sort((a, b) => a.setNumber - b.setNumber)
    // Empty rows (0×0, nothing typed) are sets that weren't done.
    const clean = list.map(s => ({ weightKg: num(s.weightKg) || null, reps: num(s.reps) || null })).filter(s => s.weightKg || s.reps)
    let top: Session['top'] = null
    let bestReps: number | null = null
    let volume = 0
    for (const s of clean) {
      if (s.weightKg && (!top || s.weightKg > top.weightKg || (s.weightKg === top.weightKg && (s.reps ?? 0) > (top.reps ?? 0)))) top = { weightKg: s.weightKg, reps: s.reps }
      if (s.reps && (bestReps == null || s.reps > bestReps)) bestReps = s.reps
      if (s.weightKg && s.reps) volume += s.weightKg * s.reps
    }
    return { workoutId: list[0].workoutId, startedAt: list[0].startedAt, sets: clean, top, bestReps, volume: Math.round(volume * 10) / 10 }
  }).filter(s => s.sets.length).sort((a, b) => a.startedAt.localeCompare(b.startedAt))

  const records: Progress['records'] = { heaviest: null, mostReps: null, mostVolume: null }
  for (const s of sessions) {
    if (s.top && (!records.heaviest || s.top.weightKg > records.heaviest.weightKg
      || (s.top.weightKg === records.heaviest.weightKg && (s.top.reps ?? 0) > (records.heaviest.reps ?? 0)))) {
      records.heaviest = { ...s.top, startedAt: s.startedAt }
    }
    for (const set of s.sets) {
      if (set.reps && (!records.mostReps || set.reps > records.mostReps.reps)) records.mostReps = { reps: set.reps, weightKg: set.weightKg, startedAt: s.startedAt }
    }
    if (s.volume > 0 && (!records.mostVolume || s.volume > records.mostVolume.volume)) records.mostVolume = { volume: s.volume, startedAt: s.startedAt }
  }

  const mode = sessions.some(s => s.top) ? 'weight' as const : 'reps' as const
  if (mode === 'weight') records.mostReps = null
  return { mode, unit: unitFor(name), sessions, records }
}
