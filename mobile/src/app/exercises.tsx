import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { Card, ErrorBox, Loading, Screen, SubHeader } from '@/components/ui'
import { useApi, usePeek } from '@/lib/api'
import { fmtKg, relativeDay } from '@/lib/gym'
import { C, R } from '@/lib/theme'

interface ExerciseRow { id: string; name: string; sessions: number; lastAt: string; topWeightKg: number | null }

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')

/** Profil → Postęp w ćwiczeniach: every exercise I've logged, most recent first. */
export default function Exercises() {
  const api = useApi()
  const peek = usePeek()
  const [list, setList] = useState<ExerciseRow[] | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')

  useFocusEffect(useCallback(() => {
    peek<{ exercises: ExerciseRow[] }>('/api/gym/exercises').then(c => c && setList(l => l ?? c.exercises))
    api<{ exercises: ExerciseRow[] }>('/api/gym/exercises').then(d => { setList(d.exercises); setError('') })
      .catch(e => { setError(e instanceof Error ? e.message : 'Nie udało się wczytać ćwiczeń.'); setList(l => l ?? []) })
  }, [api, peek]))

  const shown = useMemo(() => (list ?? []).filter(e => !q.trim() || fold(e.name).includes(fold(q.trim()))), [list, q])

  return (
    <Screen>
      <SubHeader title="Postęp w ćwiczeniach" />
      <ErrorBox message={error} />
      {list === null ? <Loading /> : list.length === 0 ? (
        <Text style={{ color: C.textDim }}>Po pierwszym zapisanym treningu zobaczysz tu swoje ćwiczenia.</Text>
      ) : (
        <View style={{ gap: 10 }}>
          {list.length > 8 && (
            <TextInput value={q} onChangeText={setQ} placeholder="Szukaj ćwiczenia" placeholderTextColor={C.faint}
              style={{ backgroundColor: C.field, borderColor: C.fieldBorder, borderWidth: 1, borderRadius: R.md, color: C.text, paddingHorizontal: 12, paddingVertical: 10 }} />
          )}
          <Card style={{ paddingVertical: 0 }}>
            {shown.map((e, i) => (
              <Pressable key={e.id} onPress={() => router.push({ pathname: '/exercise', params: { id: e.id, name: e.name } })}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.cardBorder }, pressed && { opacity: 0.6 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 15 }} numberOfLines={1}>{e.name}</Text>
                  <Text style={{ color: C.muted, fontSize: 12 }}>
                    {e.sessions} {e.sessions === 1 ? 'trening' : e.sessions % 10 >= 2 && e.sessions % 10 <= 4 && (e.sessions % 100 < 12 || e.sessions % 100 > 14) ? 'treningi' : 'treningów'} · {relativeDay(e.lastAt)}
                  </Text>
                </View>
                {e.topWeightKg != null && <Text style={{ color: C.lime, fontSize: 14, fontWeight: '700' }}>{fmtKg(e.topWeightKg)} kg</Text>}
                <Ionicons name="chevron-forward" size={16} color={C.faint} />
              </Pressable>
            ))}
          </Card>
        </View>
      )}
    </Screen>
  )
}
