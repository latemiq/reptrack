import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Avatar } from '@/components/Avatar'
import { GymMap } from '@/components/GymMap'
import { Btn, ErrorBox, Kicker } from '@/components/ui'
import { WhenPicker } from '@/components/WhenPicker'
import { useApi, usePeek } from '@/lib/api'
import type { FriendsData } from '@/lib/friends'
import type { WorkoutTemplate } from '@/lib/gym'
import type { Gym, MeetupsData } from '@/lib/meetups'
import { C, R } from '@/lib/theme'

const chosenWord = (n: number) => (n === 1 ? 'wybrany' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'wybrane' : 'wybranych')
const friendsWord = (n: number) => (n === 1 ? 'znajomego' : 'znajomych')

function tomorrowAt18() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 18, 0)
}

/** "Umów trening": friends, day and hour, the gym (search or tap on the map), optionally a plan. */
export default function NewMeetup() {
  const api = useApi()
  const peek = usePeek()
  const [friends, setFriends] = useState<FriendsData | null>(null)
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([])
  const [recent, setRecent] = useState<Gym[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [when, setWhen] = useState(tomorrowAt18)
  const [gym, setGym] = useState<Gym | null>(null)
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Gym[]>([])
  const [searching, setSearching] = useState(false)
  const [center, setCenter] = useState<{ lat: number; lon: number } | null>(null)
  const [mapTouch, setMapTouch] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    peek<FriendsData>('/api/friends').then(c => c && setFriends(f => f ?? c))
    api<FriendsData>('/api/friends').then(setFriends).catch(() => setFriends(f => f ?? { code: '', friends: [], incoming: [], outgoing: [] }))
    api<{ templates: WorkoutTemplate[] }>('/api/gym/templates').then(d => setTemplates(d.templates)).catch(() => {})
    api<MeetupsData>('/api/meetups').then(d => {
      setRecent(d.gyms)
      // Start the map at the last gym, it's most likely near.
      const g = d.gyms.find(x => x.lat != null)
      if (g) setCenter(c => c ?? { lat: g.lat!, lon: g.lon! })
    }).catch(() => {})
  }, [api, peek])

  const places = useMemo(() => results.filter(r => r.lat != null).map(r => ({ lat: r.lat!, lon: r.lon!, name: r.name })), [results])
  const pin = gym?.lat != null ? { lat: gym.lat, lon: gym.lon! } : null

  const toggle = (id: string) => {
    Haptics.selectionAsync().catch(() => {})
    setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  const search = async () => {
    if (query.trim().length < 3) { setError('Wpisz co najmniej 3 litery nazwy albo adresu.'); return }
    setSearching(true)
    setError('')
    try {
      const near = center ? `&lat=${center.lat}&lon=${center.lon}` : ''
      const d = await api<{ places: Gym[] }>(`/api/places?q=${encodeURIComponent(query.trim())}${near}`)
      setResults(d.places)
      if (!d.places.length) setError('Nic nie znaleziono. Spróbuj z miastem („Atlas Kraków”) albo dotknij mapy.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Wyszukiwanie nie działa.')
    } finally { setSearching(false) }
  }

  const pickOnMap = async (lat: number, lon: number) => {
    setGym({ name: gym?.name && !gym.lat ? gym.name : 'Siłownia', address: null, lat, lon })
    try {
      const d = await api<{ places: Gym[] }>(`/api/places?lat=${lat}&lon=${lon}`)
      const p = d.places[0]
      if (p) setGym(g => (g && g.lat === lat ? { ...g, name: g.name === 'Siłownia' ? p.name : g.name, address: p.address } : g))
    } catch { /* the pin and a typed name are enough */ }
  }

  const send = async () => {
    setError('')
    if (!picked.size) { setError('Wybierz przynajmniej jednego znajomego.'); return }
    if (!gym?.name.trim()) { setError('Wybierz siłownię: wyszukaj ją, dotknij mapy albo wpisz nazwę.'); return }
    if (when.getTime() < Date.now()) { setError('Ten termin już minął. Wybierz późniejszy.'); return }
    setBusy(true)
    try {
      const r = await api<{ id: string }>('/api/meetups', { method: 'POST', body: JSON.stringify({
        friends: Array.from(picked), startsAt: when.toISOString(), gym: { ...gym, name: gym.name.trim() }, templateId, note,
      }) })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      router.replace({ pathname: '/meetup', params: { id: r.id } })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się umówić treningu.')
      setBusy(false)
    }
  }

  const list = friends?.friends ?? []

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
      <View style={st.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Zamknij"><Ionicons name="close" size={26} color={C.textDim} /></Pressable>
        <Text style={st.headerTitle}>Umów trening</Text>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView scrollEnabled={!mapTouch} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 24 }}>
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Kicker>Z kim</Kicker>
              {picked.size > 0 && <Text style={{ color: C.lime, fontSize: 12 }}>{picked.size} {chosenWord(picked.size)}</Text>}
            </View>
            {friends && !list.length ? (
              <Text style={{ color: C.muted, fontSize: 13 }}>Nie masz jeszcze znajomych. Dodasz ich w Profilu → Znajomi.</Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
                {list.map(f => {
                  const on = picked.has(f.id)
                  return (
                    <Pressable key={f.id} onPress={() => toggle(f.id)} style={{ alignItems: 'center', width: 60 }}
                      accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={f.name}>
                      <View style={[st.ring, on && { borderColor: C.lime }]}>
                        <Avatar name={f.name} imageUrl={f.imageUrl} size={46} />
                        {on && <View style={st.tick}><Ionicons name="checkmark" size={12} color={C.limeDark} /></View>}
                      </View>
                      <Text style={{ color: on ? C.text : C.textDim, fontSize: 12, marginTop: 4 }} numberOfLines={1}>{f.name.split(' ')[0]}</Text>
                    </Pressable>
                  )
                })}
              </ScrollView>
            )}
          </View>

          <View style={{ gap: 8 }}>
            <Kicker>Kiedy</Kicker>
            <WhenPicker value={when} onChange={setWhen} />
            <Text style={{ color: C.textDim, fontSize: 13 }}>
              {when.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}, {when.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>

          <View style={{ gap: 8 }}>
            <Kicker>Gdzie</Kicker>
            {recent.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {recent.map((g, i) => (
                  <Pressable key={i} onPress={() => { setGym(g); setResults([]) }} style={[st.chip, gym?.name === g.name && gym?.address === g.address && st.chipOn]}>
                    <Ionicons name="star-outline" size={12} color={C.lime} />
                    <Text style={st.chipText} numberOfLines={1}>{g.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput value={query} onChangeText={setQuery} placeholder="Nazwa siłowni albo adres, np. Atlas Warszawa"
                placeholderTextColor={C.faint} returnKeyType="search" onSubmitEditing={search} style={[st.input, { flex: 1 }]} />
              <Pressable onPress={search} disabled={searching} style={[st.searchBtn, searching && { opacity: 0.5 }]} accessibilityLabel="Szukaj">
                <Ionicons name="search" size={18} color={C.limeDark} />
              </Pressable>
            </View>
            <View onTouchStart={() => setMapTouch(true)} onTouchEnd={() => setMapTouch(false)} onTouchCancel={() => setMapTouch(false)}>
              <GymMap pin={pin ?? center} places={places} onPick={pickOnMap}
                onPlace={i => { const g = results.filter(r => r.lat != null)[i]; if (g) setGym(g) }}
                onMoved={(lat, lon) => setCenter({ lat, lon })} />
            </View>
            {results.length > 0 && (
              <View style={st.results}>
                {results.map((g, i) => (
                  <Pressable key={i} onPress={() => setGym(g)} style={[st.result, i > 0 && { borderTopWidth: 1, borderTopColor: C.cardBorder }]}>
                    <Ionicons name={gym === g ? 'radio-button-on' : 'location-outline'} size={16} color={gym === g ? C.lime : C.muted} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.text, fontSize: 14 }} numberOfLines={1}>{g.name}</Text>
                      {!!g.address && <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{g.address}</Text>}
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
            <Text style={{ color: C.faint, fontSize: 11 }}>Nie ma jej w wynikach? Dotknij jej miejsca na mapie i wpisz nazwę poniżej.</Text>
            {gym && (
              <View style={st.chosen}>
                <Text style={{ color: C.muted, fontSize: 11 }}>Wybrana siłownia</Text>
                <TextInput value={gym.name} onChangeText={t => setGym({ ...gym, name: t })} maxLength={120} style={st.chosenName} />
                {!!gym.address && <Text style={{ color: C.textDim, fontSize: 12 }}>{gym.address}</Text>}
              </View>
            )}
          </View>

          {templates.length > 0 && (
            <View style={{ gap: 8 }}>
              <Kicker>Plan (opcjonalnie)</Kicker>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {templates.map(t => (
                  <Pressable key={t.id} onPress={() => setTemplateId(id => (id === t.id ? null : t.id))} style={[st.chip, templateId === t.id && st.chipOn]}>
                    <Text style={[st.chipText, templateId === t.id && { color: C.lime }]}>{t.name}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          <View style={{ gap: 8 }}>
            <Kicker>Notatka (opcjonalnie)</Kicker>
            <TextInput value={note} onChangeText={setNote} placeholder="Np. bierzcie pasy, robimy ciężko" placeholderTextColor={C.faint}
              multiline maxLength={500} style={[st.input, { minHeight: 60 }]} />
          </View>
          <ErrorBox message={error} />
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={st.footer}>
        <Btn title={picked.size ? `Zaproś ${picked.size} ${friendsWord(picked.size)}` : 'Zaproś znajomych'} onPress={send} loading={busy} />
      </View>
    </SafeAreaView>
  )
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: '700', marginLeft: 12 },
  ring: { borderWidth: 2, borderColor: 'transparent', borderRadius: 28, padding: 2 },
  tick: { position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: C.lime, borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: C.fieldBorder, backgroundColor: C.field, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, maxWidth: 220 },
  chipOn: { borderColor: C.lime },
  chipText: { color: C.text, fontSize: 13 },
  input: { backgroundColor: C.field, borderColor: C.fieldBorder, borderWidth: 1, borderRadius: R.md, color: C.text, fontSize: 14, paddingHorizontal: 12, paddingVertical: 10 },
  searchBtn: { width: 46, borderRadius: R.md, backgroundColor: C.lime, alignItems: 'center', justifyContent: 'center' },
  results: { backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1, borderRadius: R.md },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  chosen: { backgroundColor: C.limeTint, borderColor: C.limeLine, borderWidth: 1, borderRadius: R.md, padding: 10, gap: 2 },
  chosenName: { color: C.text, fontSize: 16, fontWeight: '700', padding: 0 },
  footer: { borderTopWidth: 1, borderTopColor: C.cardBorder, padding: 16, paddingBottom: 8 },
})
