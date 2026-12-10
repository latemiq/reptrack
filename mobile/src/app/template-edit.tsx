import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ExercisePicker } from '@/components/ExercisePicker'
import { Btn, ErrorBox, Loading } from '@/components/ui'
import { useApi, usePeek } from '@/lib/api'
import type { TemplateExercise, WorkoutTemplate } from '@/lib/gym'
import { C, R } from '@/lib/theme'

interface Row extends TemplateExercise { key: number; weightText: string }

let nextKey = 1
const REST = [60, 90, 120, 150, 180, 240]
const restLabel = (s: number) => (s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s / 60} min`)
const toRow = (e: TemplateExercise): Row => ({ ...e, key: nextKey++, weightText: e.targetWeight ? String(e.targetWeight).replace('.', ',') : '' })
const snapshot = (name: string, rows: Row[]) =>
  JSON.stringify([name.trim(), rows.map(r => [r.exerciseId, r.targetSets, r.targetReps, r.targetRepsMax ?? null, r.weightText, r.restSeconds, !!r.superset])])

/** Edit a template (or make a new one with id=new): order, sets, reps, weight, rest, supersets. */
export default function TemplateEdit() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const isNew = id === 'new'
  const api = useApi()
  const peek = usePeek()
  const [name, setName] = useState('')
  const [rows, setRows] = useState<Row[] | null>(isNew ? [] : null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null)
  const [error, setError] = useState('')
  const original = useRef(isNew ? snapshot('', []) : '')

  useEffect(() => {
    if (isNew) return
    const fill = (list: WorkoutTemplate[]) => {
      const t = list.find(x => x.id === id)
      if (!t) { setError('Nie ma już tego szablonu.'); return }
      const r = t.exercises.map(toRow)
      setName(t.name)
      setRows(r)
      original.current = snapshot(t.name, r)
    }
    // The phone's copy opens the screen at once; the server's answer only fills an empty screen.
    let filled = false
    peek<{ templates: WorkoutTemplate[] }>('/api/gym/templates').then(c => { if (c && !filled) { filled = true; fill(c.templates) } })
    api<{ templates: WorkoutTemplate[] }>('/api/gym/templates').then(d => { if (!filled) { filled = true; fill(d.templates) } })
      .catch(e => { if (!filled) setError(e instanceof Error ? e.message : 'Nie udało się wczytać szablonu.') })
  }, [api, peek, id, isNew])

  const changed = rows != null && snapshot(name, rows) !== original.current
  const set = (key: number, patch: Partial<Row>) => setRows(list => (list ?? []).map(r => (r.key === key ? { ...r, ...patch } : r)))
  const move = (index: number, dir: -1 | 1) => setRows(list => {
    if (!list) return list
    const j = index + dir
    if (j < 0 || j >= list.length) return list
    Haptics.selectionAsync().catch(() => {})
    const next = [...list]
    ;[next[index], next[j]] = [next[j], next[index]]
    // A superset link means "with the exercise above", so it can't sit on the first row.
    if (next[0]?.superset) next[0] = { ...next[0], superset: false }
    return next
  })
  const remove = (r: Row) => setRows(list => {
    const next = (list ?? []).filter(x => x.key !== r.key)
    if (next[0]?.superset) next[0] = { ...next[0], superset: false }
    return next
  })

  const save = async () => {
    if (!rows) return
    setError('')
    if (!name.trim()) { setError('Podaj nazwę szablonu.'); return }
    if (!rows.length) { setError('Dodaj przynajmniej jedno ćwiczenie.'); return }
    const badWeight = rows.find(r => r.weightText.trim() && !(Number(r.weightText.replace(',', '.')) > 0))
    if (badWeight) { setError(`Popraw ciężar w „${badWeight.name}”: liczba w kg, np. 60 albo 62,5.`); return }
    setBusy('save')
    const exercises = rows.map(({ key: _k, weightText, ...e }) => ({
      ...e, targetWeight: weightText.trim() ? Number(weightText.replace(',', '.')) : null,
    }))
    try {
      if (isNew) await api('/api/gym/templates', { method: 'POST', body: JSON.stringify({ name: name.trim(), exercises }) })
      else await api(`/api/gym/templates/${id}`, { method: 'PATCH', body: JSON.stringify({ name: name.trim(), exercises }) })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      router.back()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się zapisać szablonu.')
      setBusy(null)
    }
  }

  const deleteTemplate = () => Alert.alert(`Usunąć szablon „${name}”?`, 'Treningi zrobione z tego szablonu zostaną w historii.', [
    { text: 'Nie', style: 'cancel' },
    { text: 'Usuń', style: 'destructive', onPress: async () => {
      setBusy('delete')
      try { await api(`/api/gym/templates/${id}`, { method: 'DELETE' }); router.back() } catch (e) {
        setError(e instanceof Error ? e.message : 'Nie udało się usunąć szablonu.')
        setBusy(null)
      }
    } },
  ])

  const close = () => {
    if (!changed) { router.back(); return }
    Alert.alert('Wyjść bez zapisywania?', 'Zmiany w szablonie przepadną.', [
      { text: 'Zostań', style: 'cancel' },
      { text: 'Wyjdź', style: 'destructive', onPress: () => router.back() },
    ])
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
      <View style={st.header}>
        <Pressable onPress={close} hitSlop={10} accessibilityLabel="Zamknij"><Ionicons name="close" size={26} color={C.textDim} /></Pressable>
        <Text style={st.headerTitle}>{isNew ? 'Nowy szablon' : 'Edytuj szablon'}</Text>
        {!isNew && (
          <Pressable onPress={deleteTemplate} hitSlop={10} disabled={!!busy} accessibilityLabel="Usuń szablon" style={{ marginLeft: 'auto' }}>
            <Ionicons name="trash-outline" size={22} color={C.danger} />
          </Pressable>
        )}
      </View>

      {rows === null ? (error ? <View style={{ padding: 16 }}><ErrorBox message={error} /></View> : <Loading />) : picking ? (
        <View style={{ flex: 1, paddingHorizontal: 16 }}>
          <ExercisePicker partner={rows[rows.length - 1]?.name ?? null} onCancel={() => setPicking(false)} onPick={(exerciseId, exName, superset) => {
            setRows(list => [...(list ?? []), toRow({ exerciseId, name: exName, targetSets: 3, targetReps: 8, targetRepsMax: null, targetWeight: null, restSeconds: 120, superset: superset && !!list?.length })])
            setPicking(false)
          }} />
        </View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 24 }}>
            <TextInput value={name} onChangeText={setName} maxLength={80} style={st.name} placeholder="Nazwa, np. Push" placeholderTextColor={C.faint} />

            {rows.map((r, i) => (
              <View key={r.key} style={[st.card, r.superset && st.linked]}>
                {r.superset && <Text style={st.linkText}>superseria z ćwiczeniem wyżej</Text>}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={st.exName} numberOfLines={2}>{r.name}</Text>
                  <Pressable onPress={() => move(i, -1)} disabled={i === 0} hitSlop={6} style={[st.icon, i === 0 && { opacity: 0.25 }]} accessibilityLabel="Przesuń wyżej">
                    <Ionicons name="chevron-up" size={18} color={C.textDim} />
                  </Pressable>
                  <Pressable onPress={() => move(i, 1)} disabled={i === rows.length - 1} hitSlop={6} style={[st.icon, i === rows.length - 1 && { opacity: 0.25 }]} accessibilityLabel="Przesuń niżej">
                    <Ionicons name="chevron-down" size={18} color={C.textDim} />
                  </Pressable>
                  <Pressable onPress={() => remove(r)} hitSlop={6} style={st.icon} accessibilityLabel={`Usuń ${r.name}`}>
                    <Ionicons name="trash-outline" size={17} color={C.faint} />
                  </Pressable>
                </View>

                <View style={st.fields}>
                  <Stepper label="serie" value={r.targetSets} min={1} max={20} onChange={v => set(r.key, { targetSets: v })} />
                  <Stepper label="powt." value={r.targetReps} min={1} max={100}
                    onChange={v => set(r.key, { targetReps: v, targetRepsMax: r.targetRepsMax != null ? Math.max(r.targetRepsMax, v) : null })} />
                  {r.targetRepsMax != null ? (
                    <Stepper label="do" value={r.targetRepsMax} min={r.targetReps} max={100} onChange={v => set(r.key, { targetRepsMax: v })} />
                  ) : (
                    <Pressable onPress={() => set(r.key, { targetRepsMax: r.targetReps + 2 })} style={st.range}>
                      <Text style={{ color: C.textDim, fontSize: 12 }}>+ zakres</Text>
                    </Pressable>
                  )}
                </View>
                {r.targetRepsMax != null && (
                  <Text onPress={() => set(r.key, { targetRepsMax: null })} style={{ color: C.faint, fontSize: 11 }}>
                    {r.targetReps}–{r.targetRepsMax} powt. · stuknij, żeby zostawić jedną liczbę
                  </Text>
                )}

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={st.label}>ciężar</Text>
                  <TextInput value={r.weightText} onChangeText={v => set(r.key, { weightText: v.replace(/[^0-9.,]/g, '') })} keyboardType="decimal-pad"
                    placeholder="dowolny" placeholderTextColor={C.faint} style={st.weight} accessibilityLabel={`Ciężar, ${r.name}`} />
                  <Text style={st.label}>kg</Text>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
                  <Text style={st.label}>przerwa</Text>
                  {(REST.includes(r.restSeconds) ? REST : [...REST, r.restSeconds].sort((a, b) => a - b)).map(s => (
                    <Pressable key={s} onPress={() => set(r.key, { restSeconds: s })} style={[st.chip, r.restSeconds === s && st.chipOn]}>
                      <Text style={[st.chipText, r.restSeconds === s && { color: C.limeDark }]}>{restLabel(s)}</Text>
                    </Pressable>
                  ))}
                </ScrollView>

                {i > 0 && (
                  <Pressable onPress={() => set(r.key, { superset: !r.superset })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 }}>
                    <Ionicons name={r.superset ? 'link' : 'link-outline'} size={15} color={r.superset ? C.orange : C.faint} />
                    <Text style={{ color: r.superset ? C.orange : C.faint, fontSize: 12 }}>{r.superset ? 'Rozłącz superserię' : 'Superseria z ćwiczeniem wyżej'}</Text>
                  </Pressable>
                )}
              </View>
            ))}

            <Pressable onPress={() => setPicking(true)} style={st.add}>
              <Ionicons name="add" size={18} color={C.lime} />
              <Text style={{ color: C.lime, fontSize: 14 }}>Dodaj ćwiczenie</Text>
            </Pressable>
            <ErrorBox message={error} />
          </ScrollView>
          <View style={st.footer}>
            <Btn title={isNew ? 'Zapisz szablon' : changed ? 'Zapisz zmiany' : 'Bez zmian'} onPress={isNew || changed ? save : () => router.back()}
              loading={busy === 'save'} variant={isNew || changed ? 'primary' : 'ghost'} />
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  )
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <View style={st.stepper}>
      <Pressable onPress={() => onChange(Math.max(min, value - 1))} hitSlop={6} style={st.stepBtn} accessibilityLabel={`${label}: mniej`}>
        <Ionicons name="remove" size={14} color={C.text} />
      </Pressable>
      <View style={{ alignItems: 'center', minWidth: 30 }}>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>{value}</Text>
        <Text style={{ color: C.muted, fontSize: 10 }}>{label}</Text>
      </View>
      <Pressable onPress={() => onChange(Math.min(max, value + 1))} hitSlop={6} style={st.stepBtn} accessibilityLabel={`${label}: więcej`}>
        <Ionicons name="add" size={14} color={C.text} />
      </Pressable>
    </View>
  )
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: '700', marginLeft: 12 },
  name: { color: C.text, fontSize: 22, fontWeight: '800', padding: 0, marginBottom: 4 },
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: R.md, padding: 12, gap: 10 },
  linked: { borderColor: 'rgba(245,160,58,0.35)' },
  linkText: { color: C.orange, fontSize: 11 },
  exName: { color: C.text, fontSize: 15, fontWeight: '700', flex: 1 },
  icon: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  fields: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.field, borderWidth: 1, borderColor: C.fieldBorder, borderRadius: R.sm, paddingHorizontal: 6, paddingVertical: 4 },
  stepBtn: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: C.fieldBorder, alignItems: 'center', justifyContent: 'center' },
  range: { borderWidth: 1, borderColor: C.fieldBorder, borderStyle: 'dashed', borderRadius: R.sm, paddingHorizontal: 10, paddingVertical: 12 },
  label: { color: C.muted, fontSize: 12 },
  weight: { width: 90, backgroundColor: C.field, borderWidth: 1, borderColor: C.fieldBorder, borderRadius: R.sm, color: C.text, fontSize: 15, textAlign: 'center', paddingVertical: 6 },
  chip: { borderWidth: 1, borderColor: C.fieldBorder, backgroundColor: C.field, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipOn: { backgroundColor: C.lime, borderColor: C.lime },
  chipText: { color: C.text, fontSize: 12 },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: C.limeLine, borderStyle: 'dashed', borderRadius: R.md, paddingVertical: 12 },
  footer: { borderTopWidth: 1, borderTopColor: C.cardBorder, padding: 16, paddingBottom: 8 },
})
