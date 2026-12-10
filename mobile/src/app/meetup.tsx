import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Avatar } from '@/components/Avatar'
import { GymMap } from '@/components/GymMap'
import { Btn, Card, ErrorBox, Kicker, Loading } from '@/components/ui'
import { WhenPicker } from '@/components/WhenPicker'
import { useApi, usePeek } from '@/lib/api'
import { navigateTo, syncMeetupReminders, type Meetup, type MeetupsData } from '@/lib/meetups'
import { useStartWorkout } from '@/lib/start'
import { C, R } from '@/lib/theme'
import { useWorkout } from '@/lib/workout-store'

const ANSWER = { going: { text: 'będzie', color: C.lime }, declined: { text: 'nie może', color: C.danger }, invited: { text: 'czeka', color: C.muted } } as const

/** One training with friends: when, where (map + directions), plan, who's coming, my answer. */
export default function MeetupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const api = useApi()
  const peek = usePeek()
  const start = useStartWorkout()
  const active = useWorkout(s => s.workout)
  const [m, setM] = useState<Meetup | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [moving, setMoving] = useState<Date | null>(null)

  const load = useCallback(async () => {
    try {
      const d = await api<MeetupsData>('/api/meetups')
      const found = d.meetups.find(x => x.id === id) ?? null
      setM(found)
      syncMeetupReminders(d.meetups)
      if (found?.isNew) api('/api/meetups', { method: 'PATCH' }).catch(() => {})
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się wczytać treningu.')
      setM(x => x ?? null)
    }
  }, [api, id])

  useEffect(() => {
    peek<MeetupsData>('/api/meetups').then(c => { const f = c?.meetups.find(x => x.id === id); if (f) setM(x => x ?? f) })
    load()
  }, [load, peek, id])

  const act = async (key: string, body: object) => {
    setBusy(key)
    setError('')
    try {
      await api(`/api/meetups/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setMoving(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się zapisać.')
    } finally { setBusy(null) }
  }

  const cancel = () => Alert.alert('Odwołać trening?', 'Zaproszeni zobaczą, że trening jest odwołany.', [
    { text: 'Nie', style: 'cancel' },
    { text: 'Odwołaj', style: 'destructive', onPress: () => act('cancel', { cancel: true }) },
  ])

  const startPlan = async () => {
    if (!m?.plan) return
    if (active) { router.push('/workout'); return }
    setBusy('start')
    try { await start(m.plan.name, m.plan.exercises, undefined, m.note ?? undefined, m.plan.warmup) } finally { setBusy(null) }
  }

  const header = (
    <View style={st.header}>
      <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Wróć"><Ionicons name="chevron-back" size={26} color={C.textDim} /></Pressable>
      <Text style={st.headerTitle}>Wspólny trening</Text>
    </View>
  )

  if (m === undefined) return <SafeAreaView style={st.screen}>{header}<Loading /></SafeAreaView>
  if (m === null) {
    return (
      <SafeAreaView style={st.screen}>{header}
        <View style={{ padding: 16, gap: 12 }}>
          <ErrorBox message={error} />
          <Text style={{ color: C.textDim }}>Tego treningu już nie ma: minął albo nie masz do niego dostępu.</Text>
        </View>
      </SafeAreaView>
    )
  }

  const d = new Date(m.startsAt)
  const going = m.participants.filter(p => p.response === 'going').length
  const past = d.getTime() < Date.now()

  return (
    <SafeAreaView style={st.screen} edges={['top', 'bottom']}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }}>
        {m.cancelled && (
          <View style={st.cancelled}><Ionicons name="close-circle-outline" size={18} color={C.danger} /><Text style={{ color: C.danger, flex: 1 }}>Trening odwołany przez organizatora.</Text></View>
        )}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={m.organizer.name} imageUrl={m.organizer.imageUrl} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontWeight: '700' }}>{m.isOrganizer ? 'Organizujesz' : `${m.organizer.name} zaprasza`}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{going} z {m.participants.length} potwierdziło</Text>
          </View>
        </View>

        <Text style={st.title}>{m.plan?.name ?? 'Trening'}</Text>

        <View style={{ gap: 6 }}>
          <Row icon="calendar-outline" text={d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })} />
          <Row icon="time-outline" text={d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })} />
          <Row icon="location-outline" text={[m.gym.name, m.gym.address].filter(Boolean).join(', ')} />
        </View>

        {m.gym.lat != null && m.gym.lon != null && <GymMap pin={{ lat: m.gym.lat, lon: m.gym.lon }} still height={150} />}
        <Btn title="Nawiguj" variant="ghost" onPress={() => navigateTo(m.gym)} />

        {!!m.note && <Card><Text style={{ color: C.textDim }}>{m.note}</Text></Card>}

        {m.plan && m.plan.exercises.length > 0 && (
          <View style={{ gap: 6 }}>
            <Kicker>Plan</Kicker>
            <Card style={{ gap: 4 }}>
              {m.plan.exercises.map((e, i) => (
                <Text key={i} style={{ color: C.text, fontSize: 14 }}>{e.name} <Text style={{ color: C.muted }}>{e.targetSets}×{e.targetRepsMax && e.targetRepsMax !== e.targetReps ? `${e.targetReps}–${e.targetRepsMax}` : e.targetReps}</Text></Text>
              ))}
            </Card>
          </View>
        )}

        <View style={{ gap: 8 }}>
          <Kicker>Kto będzie</Kicker>
          <PersonRow name={m.organizer.name} imageUrl={m.organizer.imageUrl} label="organizuje" color={C.lime} />
          {m.participants.map(p => (
            <PersonRow key={p.id} name={p.name} imageUrl={p.imageUrl} label={ANSWER[p.response].text} color={ANSWER[p.response].color} />
          ))}
        </View>

        {m.isOrganizer && !m.cancelled && !past && moving && (
          <View style={{ gap: 8 }}>
            <Kicker>Nowy termin</Kicker>
            <WhenPicker value={moving} onChange={setMoving} />
            <Text style={{ color: C.muted, fontSize: 12 }}>Po zmianie wszyscy potwierdzają jeszcze raz.</Text>
          </View>
        )}
        <ErrorBox message={error} />
      </ScrollView>

      {!m.cancelled && (
        <View style={st.footer}>
          {m.plan && (past || d.getTime() - Date.now() < 3600_000) && m.myResponse === 'going' && (
            <Btn title={active ? 'Wróć do treningu' : `Zacznij: ${m.plan.name}`} onPress={startPlan} loading={busy === 'start'} />
          )}
          {!m.isOrganizer && !past && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title={m.myResponse === 'going' ? 'Będę ✓' : 'Będę'} variant={m.myResponse === 'going' ? 'ghost' : 'primary'}
                onPress={() => act('going', { response: 'going' })} loading={busy === 'going'} style={{ flex: 1 }} />
              <Btn title={m.myResponse === 'declined' ? 'Nie mogę ✓' : 'Nie mogę'} variant="ghost"
                onPress={() => act('declined', { response: 'declined' })} loading={busy === 'declined'} style={{ flex: 1 }} />
            </View>
          )}
          {m.isOrganizer && !past && (moving ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Zapisz termin" onPress={() => act('move', { startsAt: moving.toISOString() })} loading={busy === 'move'} style={{ flex: 1 }} />
              <Btn title="Anuluj" variant="ghost" onPress={() => setMoving(null)} style={{ flex: 1 }} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title="Zmień termin" variant="ghost" onPress={() => setMoving(d)} style={{ flex: 1 }} />
              <Btn title="Odwołaj" variant="ghost" onPress={cancel} loading={busy === 'cancel'} style={{ flex: 1 }} />
            </View>
          ))}
        </View>
      )}
    </SafeAreaView>
  )
}

function Row({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name={icon} size={16} color={C.lime} />
      <Text style={{ color: C.text, fontSize: 14, flex: 1 }}>{text}</Text>
    </View>
  )
}

function PersonRow({ name, imageUrl, label, color }: { name: string; imageUrl: string | null; label: string; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Avatar name={name} imageUrl={imageUrl} size={30} />
      <Text style={{ color: C.text, flex: 1 }} numberOfLines={1}>{name}</Text>
      <Text style={{ color, fontSize: 12 }}>{label}</Text>
    </View>
  )
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 12 },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: '700', marginLeft: 8 },
  title: { color: C.text, fontSize: 26, fontWeight: '800' },
  cancelled: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(248,113,113,0.35)', backgroundColor: 'rgba(248,113,113,0.08)', borderRadius: R.md, padding: 10 },
  footer: { borderTopWidth: 1, borderTopColor: C.cardBorder, padding: 16, paddingBottom: 8, gap: 8 },
})
