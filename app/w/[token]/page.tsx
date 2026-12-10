import Link from 'next/link'
import { notFound } from 'next/navigation'
import InstallQr from '@/components/share/InstallQr'
import { headers } from 'next/headers'
import SharedMuscleModel from '@/components/share/SharedMuscleModel'
import { WORKOUT_SHARE_COLUMNS, people, publicPerson } from '@/lib/friends'
import { fmtKg, fmtTonnes } from '@/lib/gym-stats'
import { muscleSets, setsByGroup } from '@/lib/muscle-sets'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { warmupLabel, type WarmupItem } from '@/lib/warmup'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'RepTrack — udostępniony trening',
  robots: { index: false, follow: false },
}

interface SharedSet { exercise_id: string; exercise_name: string | null; exercise_position: number; set_number: number; reps: number | null; weight_kg: number | string | null }
interface SharedWorkout { name: string; started_at: string; duration_seconds: number | null; total_tonnage: number | string | null; warmup: WarmupItem[] | null; workout_sets: SharedSet[] }

const MUSCLE_LABEL: Record<string, string> = {
  chest: 'Klatka', shoulders: 'Barki', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Przedramiona',
  abdominals: 'Brzuch', lats: 'Najszersze grzbietu', 'middle back': 'Środek pleców', traps: 'Kaptury',
  'lower back': 'Dolny grzbiet', neck: 'Szyja', glutes: 'Pośladki', quadriceps: 'Czworogłowe uda',
  hamstrings: 'Dwugłowe uda', adductors: 'Przywodziciele', abductors: 'Odwodziciele', calves: 'Łydki',
}

/** Public page behind a shared workout link: the workout, its muscles on the 3D model, and a way into the app. */
export default async function SharedWorkoutPage({ params }: { params: { token: string } }) {
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(params.token)) notFound()

  const supabase = supabaseAdmin()
  const { data: share } = await supabase.from('workout_shares')
    .select(`owner_id, workouts(${WORKOUT_SHARE_COLUMNS})`)
    .eq('token', params.token).maybeSingle()
  const w = share?.workouts as unknown as SharedWorkout | null
  if (!share || !w) notFound()

  const owner = publicPerson(share.owner_id, (await people([share.owner_id])).get(share.owner_id))
  const firstName = owner.name.split(' ')[0]
  const muscles = setsByGroup(await muscleSets(supabase, w.workout_sets ?? []))
  const topGroups = Object.entries(muscles).filter(([g]) => MUSCLE_LABEL[g]).sort((a, b) => b[1] - a[1]).slice(0, 5)

  const exercises = new Map<number, { name: string; sets: SharedSet[] }>()
  for (const s of [...(w.workout_sets ?? [])].sort((a, b) => a.exercise_position - b.exercise_position || a.set_number - b.set_number)) {
    const e = exercises.get(s.exercise_position) ?? { name: s.exercise_name ?? s.exercise_id, sets: [] }
    e.sets.push(s)
    exercises.set(s.exercise_position, e)
  }

  const h = headers()
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`
  const date = new Date(w.started_at).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Warsaw' })

  return (
    <main className="min-h-screen bg-[#080808] text-[#f0ece4] font-dm-sans">
      <header className="flex items-center justify-between px-6 py-5 border-b border-[#1e1e1e]">
        <Link href="/" className="font-syne font-extrabold text-lg tracking-tight">Rep<span className="text-[#c8f53a]">Track</span></Link>
        <Link href="/android" className="text-sm text-[#c8f53a]">Pobierz aplikację</Link>
      </header>

      <div className="mx-auto max-w-xl px-5 py-8 space-y-6">
        <section className="rounded-2xl border border-[#262626] bg-[#111] overflow-hidden">
          <div className="p-5 pb-0">
            <p className="text-[11px] font-mono uppercase tracking-[1.5px] text-[#777]">{firstName} udostępnia trening</p>
            <h1 className="mt-1 font-syne text-2xl font-extrabold">{w.name}</h1>
            <p className="mt-1 text-sm text-[#999] first-letter:uppercase">{date}</p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[
                [`${Math.round((w.duration_seconds ?? 0) / 60)} min`, 'czas'],
                [String(w.workout_sets?.length ?? 0), 'serie'],
                [fmtTonnes(Number(w.total_tonnage ?? 0)), 'tonaż'],
              ].map(([v, l]) => (
                <div key={l} className="rounded-xl bg-[#0a0a0a] border border-[#1e1e1e] py-2">
                  <p className="text-lg font-bold">{v}</p>
                  <p className="text-[11px] text-[#777]">{l}</p>
                </div>
              ))}
            </div>
          </div>
          <SharedMuscleModel sets={muscles} />
          {topGroups.length > 0 && (
            <div className="px-5 pb-5 flex flex-wrap gap-1.5">
              {topGroups.map(([g, n]) => (
                <span key={g} className="rounded-full bg-[#c8f53a]/10 border border-[#c8f53a]/30 px-3 py-1 text-[12px] text-[#c8f53a]">
                  {MUSCLE_LABEL[g]} · {String(n).replace('.', ',')}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#262626] bg-[#111] p-5 space-y-4">
          {!!w.warmup?.length && (
            <div className="rounded-xl border border-[#f5a03a]/25 p-3">
              <p className="text-[11px] font-mono uppercase tracking-[1.5px] text-[#f5a03a]">Rozgrzewka</p>
              {w.warmup.map((x, i) => <p key={i} className="text-sm text-[#bbb]">{warmupLabel(x)}</p>)}
            </div>
          )}
          {Array.from(exercises.values()).map((e, i) => (
            <div key={i}>
              <p className="text-[15px]">{e.name}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {e.sets.map(s => (
                  <span key={s.set_number} className="rounded-md border border-[#262626] bg-[#0a0a0a] px-1.5 py-0.5 font-mono text-[12px] text-[#aaa]">
                    {s.weight_kg != null ? `${fmtKg(Number(s.weight_kg))}×` : ''}{s.reps ?? '?'}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </section>

        <section className="rounded-2xl border border-[#c8f53a]/25 bg-[#c8f53a]/[0.04] p-5 flex items-center gap-5">
          <div className="shrink-0 rounded-xl bg-[#f0ece4] p-2">
            <InstallQr url={`${origin}/android`} />
          </div>
          <div className="space-y-2">
            <p className="font-syne text-lg font-bold">Trenuj razem z {firstName}</p>
            <p className="text-sm text-[#999]">Zainstaluj RepTrack, zapisz ten trening jako swój szablon i wysyłajcie sobie treningi.</p>
            <Link href="/android" className="inline-block rounded-lg bg-[#c8f53a] px-4 py-2 text-sm font-bold text-[#0a0a0a]">Pobierz aplikację</Link>
          </div>
        </section>
        <p className="text-center text-[11px] text-[#555]">Model 3D: Z-Anatomy · CC BY-SA 4.0</p>
      </div>
    </main>
  )
}
