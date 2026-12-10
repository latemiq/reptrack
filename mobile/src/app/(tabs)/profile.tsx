import { useClerk, useUser } from '@clerk/expo'
import Ionicons from '@expo/vector-icons/Ionicons'
import Constants from 'expo-constants'
import * as Haptics from 'expo-haptics'
import { router, useFocusEffect } from 'expo-router'
import * as Updates from 'expo-updates'
import { useCallback, useRef, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { Avatar } from '@/components/Avatar'
import { Kicker, Screen } from '@/components/ui'
import { useApi, usePeek } from '@/lib/api'
import type { FriendsData } from '@/lib/friends'
import { fmtKg, fmtTonnes, type GymOverview } from '@/lib/gym'
import type { MeetupsData } from '@/lib/meetups'
import { C, R } from '@/lib/theme'
import type { Trainer } from '../trainer'

interface ProfileData { profile: { weeklyDays?: number | null } }

/** Profile: who I am and this week at a glance, friends, trainer, trainings together, settings. */
export default function Profile() {
  const { user } = useUser()
  const { signOut } = useClerk()
  const api = useApi()
  const peek = usePeek()
  const [overview, setOverview] = useState<GymOverview | null>(null)
  const [friends, setFriends] = useState<FriendsData | null>(null)
  const [trainers, setTrainers] = useState<Trainer[] | null>(null)
  const [meetups, setMeetups] = useState<number | null>(null)
  const [goal, setGoal] = useState<number | null | undefined>(undefined)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback(() => {
    // The phone's copy first, then the fresh answer; each part on its own so one failure doesn't blank the rest.
    const get = <T,>(path: string, set: (d: T) => void) => {
      peek<T>(path).then(c => c && set(c))
      api<T>(path).then(set).catch(() => {})
    }
    get<GymOverview>('/api/gym/overview', setOverview)
    get<FriendsData>('/api/friends', setFriends)
    get<{ trainers: Trainer[] }>('/api/athlete/trainers', d => setTrainers(d.trainers))
    get<MeetupsData>('/api/meetups', d => setMeetups(d.meetups.filter(m => !m.cancelled).length))
    get<ProfileData>('/api/profile', d => setGoal(g => (saveTimer.current ? g : d.profile.weeklyDays ?? null)))
  }, [api, peek])
  useFocusEffect(useCallback(() => { load() }, [load]))

  const changeGoal = (delta: number) => {
    const next = Math.min(7, Math.max(0, (goal ?? 0) + delta)) || null
    if (next === goal) return
    Haptics.selectionAsync().catch(() => {})
    setGoal(next)
    // Save once the taps stop.
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      api('/api/profile', { method: 'PATCH', body: JSON.stringify({ weekly_days: next }) }).catch(() => {})
    }, 700)
  }

  const { currentlyRunning } = Updates.useUpdates()
  const version = `Wersja ${Constants.expoConfig?.version ?? '?'}${
    currentlyRunning.isEmbeddedLaunch || !currentlyRunning.createdAt
      ? ''
      : ` · aktualizacja ${currentlyRunning.createdAt.toLocaleString('pl-PL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}`
  }`

  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.username || 'Profil'
  const since = user?.createdAt ? `W RepTrack od ${new Date(user.createdAt).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' })}` : ''
  const week = overview?.week
  const pr = overview?.recentPrs[0]
  const requests = friends?.incoming.length ?? 0
  const trainer = trainers?.[0]

  return (
    <Screen>
      <View style={st.head}>
        <View style={st.avatarRing}><Avatar name={name} imageUrl={user?.imageUrl} size={60} /></View>
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={1}>{name}</Text>
          {!!since && <Text style={st.dim}>{since}</Text>}
        </View>
      </View>

      <View style={st.stats}>
        <Stat value={week ? `${week.done}${week.goal ? `/${week.goal}` : ''}` : '–'} label="ten tydzień" />
        <Stat value={overview ? fmtTonnes(overview.tonnage.thisWeek) : '–'} label="objętość" />
        <Stat value={pr ? `${fmtKg(pr.weight)} kg` : '–'} label={pr ? pr.name : 'ostatni rekord'} lime={!!pr} />
      </View>

      <Pressable onPress={() => router.push('/friends')} style={st.sectionHead} accessibilityRole="button">
        <Kicker>Znajomi{friends?.friends.length ? ` · ${friends.friends.length}` : ''}</Kicker>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="add" size={14} color={C.lime} /><Text style={{ color: C.lime, fontSize: 13 }}>Dodaj</Text>
        </View>
      </Pressable>
      {requests > 0 && (
        <Pressable onPress={() => router.push('/friends')} style={st.request}>
          <Ionicons name="person-add-outline" size={16} color={C.limeDark} />
          <Text style={{ color: C.limeDark, fontWeight: '700', flex: 1 }}>
            {requests === 1 ? `${friends!.incoming[0].name} chce dodać Cię do znajomych` : `${requests} zaproszenia do znajomych`}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={C.limeDark} />
        </Pressable>
      )}
      <View style={st.friends}>
        {friends?.friends.slice(0, 4).map(f => (
          <Pressable key={f.id} onPress={() => router.push('/friends')} style={st.friend}>
            <Avatar name={f.name} imageUrl={f.imageUrl} size={46} />
            <Text style={st.friendName} numberOfLines={1}>{f.name.split(' ')[0]}</Text>
          </Pressable>
        ))}
        {(friends?.friends.length ?? 0) > 4 && (
          <Pressable onPress={() => router.push('/friends')} style={st.friend}>
            <View style={st.more}><Text style={{ color: C.textDim, fontWeight: '700' }}>+{friends!.friends.length - 4}</Text></View>
            <Text style={st.friendName}>więcej</Text>
          </Pressable>
        )}
        <Pressable onPress={() => router.push({ pathname: '/friends', params: { qr: '1' } })} style={st.friend} accessibilityLabel="Mój kod znajomego">
          <View style={st.more}><Ionicons name="qr-code-outline" size={20} color={C.textDim} /></View>
          <Text style={st.friendName}>Mój kod</Text>
        </Pressable>
      </View>

      <View style={st.group}>
        <Row icon="person-outline" title={trainer ? `Trener: ${trainer.name}` : 'Trener'}
          sub={trainer ? 'widzi Twoje treningi' : 'połącz kodem albo QR'} onPress={() => router.push('/trainer')} />
        <Row icon="trending-up" title="Postęp w ćwiczeniach" onPress={() => router.push('/exercises')} first={false} />
        <Row icon="calendar-outline" title="Wspólne treningi" value={meetups ? String(meetups) : undefined} onPress={() => router.push('/meetups')} first={false} />
      </View>

      <View style={st.group}>
        <View style={st.row}>
          <Ionicons name="flag-outline" size={18} color={C.textDim} />
          <Text style={st.rowTitle}>Cel tygodniowy</Text>
          <Pressable onPress={() => changeGoal(-1)} hitSlop={8} style={st.step} accessibilityLabel="Mniej treningów"><Ionicons name="remove" size={16} color={C.text} /></Pressable>
          <Text style={st.goal}>{goal === undefined ? '–' : goal ? `${goal}×` : 'brak'}</Text>
          <Pressable onPress={() => changeGoal(1)} hitSlop={8} style={st.step} accessibilityLabel="Więcej treningów"><Ionicons name="add" size={16} color={C.text} /></Pressable>
        </View>
        <Row icon="log-out-outline" title="Wyloguj" danger first={false} onPress={() => Alert.alert('Wylogować?', undefined, [
          { text: 'Nie', style: 'cancel' },
          { text: 'Wyloguj', style: 'destructive', onPress: () => signOut() },
        ])} />
      </View>

      <Text style={{ color: C.faint, fontSize: 11, textAlign: 'center', marginTop: 20 }}>{version}</Text>
    </Screen>
  )
}

function Stat({ value, label, lime }: { value: string; label: string; lime?: boolean }) {
  return (
    <View style={st.stat}>
      <Text style={[st.statValue, lime && { color: C.lime }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={st.statLabel} numberOfLines={1}>{label}</Text>
    </View>
  )
}

function Row({ icon, title, sub, value, onPress, danger, first = true }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; sub?: string; value?: string; onPress: () => void; danger?: boolean; first?: boolean
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.row, !first && st.rowBorder, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <Ionicons name={icon} size={18} color={danger ? C.danger : C.lime} />
      <View style={{ flex: 1 }}>
        <Text style={[st.rowTitle, danger && { color: C.danger }]} numberOfLines={1}>{title}</Text>
        {!!sub && <Text style={{ color: C.muted, fontSize: 12 }}>{sub}</Text>}
      </View>
      {!!value && <Text style={{ color: C.muted, fontSize: 13 }}>{value}</Text>}
      {!danger && <Ionicons name="chevron-forward" size={16} color={C.faint} />}
    </Pressable>
  )
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8 },
  avatarRing: { borderWidth: 2, borderColor: C.lime, borderRadius: 34, padding: 2 },
  name: { color: C.text, fontSize: 24, fontWeight: '800' },
  dim: { color: C.muted, fontSize: 12, marginTop: 2 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 18 },
  stat: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: R.md, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' },
  statValue: { color: C.text, fontSize: 18, fontWeight: '700' },
  statLabel: { color: C.muted, fontSize: 11, marginTop: 2 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 10 },
  request: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.lime, borderRadius: R.md, padding: 10, marginBottom: 10 },
  friends: { flexDirection: 'row', gap: 14 },
  friend: { alignItems: 'center', width: 54 },
  friendName: { color: C.textDim, fontSize: 11, marginTop: 4 },
  more: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: C.fieldBorder, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  group: { backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: R.md, marginTop: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  rowBorder: { borderTopWidth: 1, borderTopColor: C.cardBorder },
  rowTitle: { color: C.text, fontSize: 15, flex: 1 },
  step: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: C.fieldBorder, alignItems: 'center', justifyContent: 'center' },
  goal: { color: C.text, fontSize: 14, fontWeight: '700', minWidth: 40, textAlign: 'center' },
})
