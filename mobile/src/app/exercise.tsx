import { useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { ProgressChart } from '@/components/ProgressChart'
import { Card, ErrorBox, Kicker, Loading, Screen, SubHeader } from '@/components/ui'
import { useApi, usePeek } from '@/lib/api'
import { fmtKg } from '@/lib/gym'
import { C, R } from '@/lib/theme'

interface Session {
  workoutId: string
  startedAt: string
  sets: { weightKg: number | null; reps: number | null }[]
  top: { weightKg: number; reps: number | null } | null
  bestReps: number | null
  volume: number
}
interface ProgressData {
  id: string
  name: string
  mode: 'weight' | 'reps'
  unit: 'powt.' | 's'
  sessions: Session[]
  records: {
    heaviest: { weightKg: number; reps: number | null; startedAt: string } | null
    mostReps: { reps: number; weightKg: number | null; startedAt: string } | null
    mostVolume: { volume: number; startedAt: string } | null
  }
}

const short = (iso: string) => new Date(iso).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })
const long = (iso: string) => new Date(iso).toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })

/** One exercise over time: the heaviest set of each session on a chart, records and every session's sets. */
export default function ExerciseProgress() {
  const { id, name: givenName } = useLocalSearchParams<{ id: string; name?: string }>()
  const api = useApi()
  const peek = usePeek()
  const [data, setData] = useState<ProgressData | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const path = `/api/gym/exercises/${encodeURIComponent(id)}`

  useEffect(() => {
    peek<ProgressData>(path).then(c => c && setData(d => d ?? c))
    api<ProgressData>(path).then(d => { setData(d); setError('') })
      .catch(e => setError(e instanceof Error ? e.message : 'Nie udało się wczytać postępu.'))
  }, [api, peek, path])

  const unit = data?.unit ?? 'powt.'
  const repsText = (r: number | null) => (r == null ? '?' : unit === 's' ? `${r} s` : String(r))
  const setText = (s: { weightKg: number | null; reps: number | null }) =>
    s.weightKg ? `${fmtKg(s.weightKg)}×${s.reps ?? '?'}` : repsText(s.reps)

  // Chart: heaviest weight per session, or best reps when the exercise never had a weight.
  const chart = useMemo(() => {
    if (!data) return []
    return data.sessions
      .map(s => ({ s, value: data.mode === 'weight' ? s.top?.weightKg : s.bestReps }))
      .filter((p): p is { s: Session; value: number } => p.value != null)
  }, [data])
  const format = (v: number) => (data?.mode === 'weight' ? `${fmtKg(Math.round(v * 2) / 2)} kg` : unit === 's' ? `${Math.round(v)} s` : `${Math.round(v)}`)

  const sel = selected ?? chart.length - 1
  const first = chart[0], last = chart[chart.length - 1]
  const change = first && last && chart.length > 1 ? last.value - first.value : null

  return (
    <Screen>
      <SubHeader title={data?.name ?? givenName ?? 'Postęp'} />
      <ErrorBox message={error} />
      {!data ? (error ? null : <Loading />) : data.sessions.length === 0 ? (
        <Text style={{ color: C.textDim }}>Nie masz jeszcze zapisanych serii tego ćwiczenia.</Text>
      ) : (
        <View style={{ gap: 16 }}>
          <View>
            <Kicker>{data.mode === 'weight' ? 'Najcięższa seria w treningu' : unit === 's' ? 'Najdłuższa seria w treningu' : 'Najwięcej powtórzeń w serii'}</Kicker>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
              <Text style={st.big}>{last ? format(last.value) : '–'}</Text>
              {change != null && change !== 0 && (
                <Text style={{ color: change > 0 ? C.lime : C.danger, fontSize: 14, fontWeight: '700' }}>
                  {change > 0 ? '+' : '−'}{format(Math.abs(change))} od {short(first.s.startedAt)}
                </Text>
              )}
              {change === 0 && <Text style={{ color: C.muted, fontSize: 13 }}>bez zmian od {short(first.s.startedAt)}</Text>}
            </View>
          </View>

          {chart.length > 1 ? (
            <Card style={{ paddingTop: 12 }}>
              <ProgressChart points={chart.map(p => ({ value: p.value, label: short(p.s.startedAt) }))} format={format} selected={sel} onSelect={setSelected} />
              {chart[sel] && (
                <Text style={{ color: C.textDim, fontSize: 12, marginTop: 10 }}>
                  {long(chart[sel].s.startedAt)}: {chart[sel].s.sets.map(setText).join(', ')}
                </Text>
              )}
            </Card>
          ) : (
            <Text style={{ color: C.muted, fontSize: 13 }}>Wykres pojawi się po drugim treningu z tym ćwiczeniem.</Text>
          )}

          <View style={{ flexDirection: 'row', gap: 8 }}>
            {data.records.heaviest && (
              <Record label="najcięższa seria" value={`${fmtKg(data.records.heaviest.weightKg)}×${data.records.heaviest.reps ?? '?'}`} date={data.records.heaviest.startedAt} />
            )}
            {data.records.mostReps && (
              <Record label={unit === 's' ? 'najdłużej' : 'najwięcej powt.'}
                value={data.records.mostReps.weightKg ? `${fmtKg(data.records.mostReps.weightKg)}×${data.records.mostReps.reps}` : repsText(data.records.mostReps.reps)}
                date={data.records.mostReps.startedAt} />
            )}
            {data.records.mostVolume && (
              <Record label="objętość w treningu" value={`${fmtKg(Math.round(data.records.mostVolume.volume))} kg`} date={data.records.mostVolume.startedAt} />
            )}
          </View>

          <View style={{ gap: 8 }}>
            <Kicker>Treningi · {data.sessions.length}</Kicker>
            <Card style={{ paddingVertical: 0 }}>
              {[...data.sessions].reverse().map((s, i) => (
                <View key={s.workoutId} style={[st.session, i > 0 && st.border]}>
                  <Text style={st.sessionDate}>{short(s.startedAt)}</Text>
                  <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                    {s.sets.map((set, j) => {
                      const isTop = !!s.top && set.weightKg === s.top.weightKg && set.reps === s.top.reps
                      return <Text key={j} style={[st.chip, isTop && st.chipTop]}>{setText(set)}</Text>
                    })}
                  </View>
                </View>
              ))}
            </Card>
          </View>

          <Text style={{ color: C.faint, fontSize: 11 }}>
            Liczby jak w zapisie: przy ćwiczeniach z masą ciała to dodatkowe obciążenie, przy hantlach ciężar jednej.
          </Text>
        </View>
      )}
    </Screen>
  )
}

function Record({ label, value, date }: { label: string; value: string; date: string }) {
  return (
    <View style={st.record}>
      <Text style={st.recordValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={st.recordLabel} numberOfLines={1}>{label}</Text>
      <Text style={st.recordDate}>{short(date)}</Text>
    </View>
  )
}

const st = StyleSheet.create({
  big: { color: C.text, fontSize: 34, fontWeight: '800' },
  record: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: R.md, padding: 10, alignItems: 'center' },
  recordValue: { color: C.lime, fontSize: 17, fontWeight: '700' },
  recordLabel: { color: C.muted, fontSize: 11, marginTop: 2 },
  recordDate: { color: C.faint, fontSize: 10, marginTop: 2 },
  session: { flexDirection: 'row', gap: 10, paddingVertical: 10, alignItems: 'flex-start' },
  border: { borderTopWidth: 1, borderTopColor: C.cardBorder },
  sessionDate: { color: C.textDim, fontSize: 12, width: 52, paddingTop: 3 },
  chip: { color: C.textDim, fontSize: 12, backgroundColor: C.field, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, overflow: 'hidden' },
  chipTop: { color: C.limeDark, backgroundColor: C.lime, fontWeight: '700' },
})
