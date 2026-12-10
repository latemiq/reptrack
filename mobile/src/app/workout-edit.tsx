import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ExercisePicker } from '@/components/ExercisePicker'
import { Btn, ErrorBox, Loading } from '@/components/ui'
import { useApi } from '@/lib/api'
import { C, R } from '@/lib/theme'

interface RawSet { exercise_id: string; exercise_name: string | null; exercise_position: number; set_number: number; reps: number | null; weight_kg: number | string | null }
interface RawWorkout { id: string; name: string; started_at: string; workout_sets: RawSet[] }

interface EditSet { key: number; weight: string; reps: string }
interface EditExercise { key: number; exerciseId: string; name: string; sets: EditSet[] }

let nextKey = 1
const k = () => nextKey++
const fmt = (n: number | string | null) => (n == null || Number(n) === 0 ? '' : String(Number(n)).replace('.', ','))
const parse = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : null)

/** Group the stored sets back into exercises, in the order they were done. */
function toEdit(w: RawWorkout): EditExercise[] {
  const byPos = new Map<number, RawSet[]>()
  for (const s of w.workout_sets) byPos.set(s.exercise_position, [...(byPos.get(s.exercise_position) ?? []), s])
  return Array.from(byPos.entries()).sort((a, b) => a[0] - b[0]).map(([, sets]) => {
    sets.sort((a, b) => a.set_number - b.set_number)
    return {
      key: k(), exerciseId: sets[0].exercise_id, name: sets[0].exercise_name ?? sets[0].exercise_id,
      sets: sets.map(s => ({ key: k(), weight: fmt(s.weight_kg), reps: fmt(s.reps) })),
    }
  })
}

/** Fix a finished workout: name, weights and reps, add or remove sets and exercises, or delete it. */
export default function WorkoutEdit() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const api = useApi()
  const [name, setName] = useState('')
  const [startedAt, setStartedAt] = useState('')
  const [exercises, setExercises] = useState<EditExercise[] | null>(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null)
  const [error, setError] = useState('')
  const original = useRef('')

  useEffect(() => {
    api<{ workout: RawWorkout }>(`/api/gym/workouts/${id}`).then(d => {
      const ex = toEdit(d.workout)
      setName(d.workout.name)
      setStartedAt(d.workout.started_at)
      setExercises(ex)
      original.current = JSON.stringify([d.workout.name, ex.map(e => [e.exerciseId, e.sets.map(s => [s.weight, s.reps])])])
    }).catch(e => setError(e instanceof Error ? e.message : 'Nie udało się wczytać treningu.'))
  }, [api, id])

  const changed = exercises != null && JSON.stringify([name, exercises.map(e => [e.exerciseId, e.sets.map(s => [s.weight, s.reps])])]) !== original.current

  const update = (exKey: number, fn: (e: EditExercise) => EditExercise | null) =>
    setExercises(list => (list ?? []).flatMap(e => (e.key === exKey ? (fn(e) ?? []) : [e])))
  const setField = (exKey: number, setKey: number, field: 'weight' | 'reps', value: string) =>
    update(exKey, e => ({ ...e, sets: e.sets.map(s => (s.key === setKey ? { ...s, [field]: value.replace(/[^0-9.,]/g, '') } : s)) }))
  const addSet = (exKey: number) =>
    update(exKey, e => ({ ...e, sets: [...e.sets, { key: k(), weight: e.sets[e.sets.length - 1]?.weight ?? '', reps: e.sets[e.sets.length - 1]?.reps ?? '' }] }))
  const removeSet = (exKey: number, setKey: number) => update(exKey, e => ({ ...e, sets: e.sets.filter(s => s.key !== setKey) }))
  const removeExercise = (e: EditExercise) => Alert.alert(`Usunąć ${e.name}?`, 'Wszystkie serie tego ćwiczenia znikną z treningu.', [
    { text: 'Nie', style: 'cancel' },
    { text: 'Usuń', style: 'destructive', onPress: () => update(e.key, () => null) },
  ])

  const save = async () => {
    if (!exercises) return
    setError('')
    const bad = exercises.some(e => e.sets.some(s => (s.weight && !Number.isFinite(parse(s.weight))) || (s.reps && !Number.isFinite(parse(s.reps)))))
    if (bad) { setError('Popraw liczby: ciężar i powtórzenia to same cyfry, np. 82,5 i 8.'); return }
    setBusy('save')
    try {
      await api(`/api/gym/workouts/${id}`, { method: 'PUT', body: JSON.stringify({
        name: name.trim(),
        exercises: exercises.map(e => ({ exerciseId: e.exerciseId, name: e.name, sets: e.sets.map(s => ({ weightKg: parse(s.weight), reps: parse(s.reps) })) })),
      }) })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      router.back()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się zapisać zmian.')
      setBusy(null)
    }
  }

  const remove = () => Alert.alert('Usunąć cały trening?', 'Znika z historii, statystyk i rekordów. Tego nie da się cofnąć.', [
    { text: 'Nie', style: 'cancel' },
    { text: 'Usuń trening', style: 'destructive', onPress: async () => {
      setBusy('delete')
      try {
        await api(`/api/gym/workouts/${id}`, { method: 'DELETE' })
        router.back()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Nie udało się usunąć treningu.')
        setBusy(null)
      }
    } },
  ])

  const close = () => {
    if (!changed) { router.back(); return }
    Alert.alert('Wyjść bez zapisywania?', 'Zmiany w tym treningu przepadną.', [
      { text: 'Zostań', style: 'cancel' },
      { text: 'Wyjdź', style: 'destructive', onPress: () => router.back() },
    ])
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
      <View style={st.header}>
        <Pressable onPress={close} hitSlop={10} accessibilityLabel="Zamknij"><Ionicons name="close" size={26} color={C.textDim} /></Pressable>
        <Text style={st.headerTitle}>Popraw trening</Text>
        <Pressable onPress={remove} hitSlop={10} disabled={!!busy} accessibilityLabel="Usuń trening" style={{ marginLeft: 'auto' }}>
          <Ionicons name="trash-outline" size={22} color={C.danger} />
        </Pressable>
      </View>

      {exercises === null ? (error ? <View style={{ padding: 16 }}><ErrorBox message={error} /></View> : <Loading />) : picking ? (
        <View style={{ flex: 1, paddingHorizontal: 16 }}>
          <ExercisePicker partner={null} onCancel={() => setPicking(false)} onPick={(exerciseId, exName) => {
            setExercises(list => [...(list ?? []), { key: k(), exerciseId, name: exName, sets: [{ key: k(), weight: '', reps: '' }] }])
            setPicking(false)
          }} />
        </View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }}>
            <View style={{ gap: 4 }}>
              <TextInput value={name} onChangeText={setName} maxLength={120} style={st.name} placeholder="Nazwa treningu" placeholderTextColor={C.faint} />
              {!!startedAt && <Text style={{ color: C.muted, fontSize: 12 }}>{new Date(startedAt).toLocaleString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</Text>}
            </View>

            {exercises.map(e => (
              <View key={e.key} style={st.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={st.exName} numberOfLines={2}>{e.name}</Text>
                  <Pressable onPress={() => removeExercise(e)} hitSlop={10} accessibilityLabel={`Usuń ćwiczenie ${e.name}`}>
                    <Ionicons name="trash-outline" size={18} color={C.faint} />
                  </Pressable>
                </View>
                <View style={st.colHead}>
                  <Text style={[st.colText, { width: 28 }]}>#</Text>
                  <Text style={[st.colText, { flex: 1 }]}>kg</Text>
                  <Text style={[st.colText, { flex: 1 }]}>powt.</Text>
                  <View style={{ width: 28 }} />
                </View>
                {e.sets.map((s, i) => (
                  <View key={s.key} style={st.setRow}>
                    <Text style={[st.colText, { width: 28 }]}>{i + 1}</Text>
                    <TextInput value={s.weight} onChangeText={v => setField(e.key, s.key, 'weight', v)} keyboardType="decimal-pad"
                      placeholder="–" placeholderTextColor={C.faint} style={st.input} accessibilityLabel={`Seria ${i + 1}, ciężar`} />
                    <TextInput value={s.reps} onChangeText={v => setField(e.key, s.key, 'reps', v)} keyboardType="number-pad"
                      placeholder="–" placeholderTextColor={C.faint} style={st.input} accessibilityLabel={`Seria ${i + 1}, powtórzenia`} />
                    <Pressable onPress={() => removeSet(e.key, s.key)} hitSlop={8} style={{ width: 28, alignItems: 'center' }} accessibilityLabel={`Usuń serię ${i + 1}`}>
                      <Ionicons name="close" size={18} color={C.faint} />
                    </Pressable>
                  </View>
                ))}
                <Pressable onPress={() => addSet(e.key)} style={{ paddingVertical: 8 }}>
                  <Text style={{ color: C.lime, fontSize: 13 }}>+ Dodaj serię</Text>
                </Pressable>
              </View>
            ))}

            <Pressable onPress={() => setPicking(true)} style={st.addExercise}>
              <Ionicons name="add" size={18} color={C.lime} />
              <Text style={{ color: C.lime, fontSize: 14 }}>Dodaj ćwiczenie</Text>
            </Pressable>
            <Text style={{ color: C.faint, fontSize: 11 }}>Pusta seria (bez ciężaru i powtórzeń) nie zostanie zapisana.</Text>
            <ErrorBox message={error} />
          </ScrollView>
          <View style={st.footer}>
            <Btn title={changed ? 'Zapisz zmiany' : 'Bez zmian'} onPress={changed ? save : () => router.back()} loading={busy === 'save'} variant={changed ? 'primary' : 'ghost'} />
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  )
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: '700', marginLeft: 12 },
  name: { color: C.text, fontSize: 22, fontWeight: '800', padding: 0 },
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: R.md, padding: 12, gap: 6 },
  exName: { color: C.text, fontSize: 15, fontWeight: '700', flex: 1 },
  colHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  colText: { color: C.muted, fontSize: 12, textAlign: 'center' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, backgroundColor: C.field, borderWidth: 1, borderColor: C.fieldBorder, borderRadius: R.sm, color: C.text, fontSize: 16, textAlign: 'center', paddingVertical: 8 },
  addExercise: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: C.limeLine, borderStyle: 'dashed', borderRadius: R.md, paddingVertical: 12 },
  footer: { borderTopWidth: 1, borderTopColor: C.cardBorder, padding: 16, paddingBottom: 8 },
})
