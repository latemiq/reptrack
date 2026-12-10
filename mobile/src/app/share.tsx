import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Avatar } from '@/components/Avatar'
import { MUSCLE_LABEL, MuscleModel } from '@/components/MuscleMap'
import { Qr } from '@/components/Qr'
import { Btn, ErrorBox, Kicker } from '@/components/ui'
import { useApi } from '@/lib/api'
import { copyText, type FriendsData } from '@/lib/friends'
import { fmtTonnes } from '@/lib/gym'
import { C, R } from '@/lib/theme'

interface Preview { muscles: Record<string, number>; link: string | null; sentTo: string[] }

const chosenWord = (n: number) => (n === 1 ? 'wybrany' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'wybrane' : 'wybranych')
const friendsWord = (n: number) => (n === 1 ? 'znajomego' : 'znajomych')

/**
 * Share a finished workout: the card with the 3D model, one row of friends to pick, and
 * "Wyślij do N znajomych". With nobody picked it becomes "Udostępnij": a public link with a QR code.
 */
export default function ShareWorkout() {
  const api = useApi()
  const p = useLocalSearchParams<{ id: string; name: string; date: string; minutes: string; sets: string; tonnage: string }>()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [friends, setFriends] = useState<FriendsData | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  useEffect(() => {
    api<Preview>(`/api/gym/workouts/${p.id}/share`).then(setPreview).catch(e => setError(e instanceof Error ? e.message : 'Nie udało się wczytać treningu.'))
    api<FriendsData>('/api/friends').then(setFriends).catch(() => setFriends({ code: '', friends: [], incoming: [], outgoing: [] }))
  }, [api, p.id])

  const top = useMemo(
    () => Object.entries(preview?.muscles ?? {}).filter(([g]) => MUSCLE_LABEL[g]).sort((a, b) => b[1] - a[1]).slice(0, 4),
    [preview],
  )
  const sent = new Set(preview?.sentTo ?? [])
  const toggle = (id: string) => {
    Haptics.selectionAsync().catch(() => {})
    setDone('')
    setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  const send = async () => {
    setBusy(true)
    setError('')
    try {
      const ids = Array.from(picked)
      await api(`/api/gym/workouts/${p.id}/share`, { method: 'POST', body: JSON.stringify({ recipients: ids }) })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setPreview(v => v && { ...v, sentTo: Array.from(new Set([...v.sentTo, ...ids])) })
      setPicked(new Set())
      setDone(`Wysłano do ${ids.length} ${friendsWord(ids.length)}. Zobaczą go w Historii.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się wysłać.')
    } finally { setBusy(false) }
  }

  const makeLink = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await api<{ url: string }>(`/api/gym/workouts/${p.id}/share`, { method: 'POST', body: JSON.stringify({ link: true }) })
      setLink(r.url)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się utworzyć linku.')
    } finally { setBusy(false) }
  }

  const copy = async () => {
    if (!link) return
    if (await copyText(link) === 'copied') setDone('Skopiowano link.')
  }

  const date = p.date ? new Date(p.date).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }) : ''
  const list = friends?.friends ?? []

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
      <View style={st.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Zamknij"><Ionicons name="close" size={26} color={C.textDim} /></Pressable>
        <Text style={st.headerTitle}>Udostępnij trening</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }}>
        <View style={st.card}>
          <View style={{ padding: 16, paddingBottom: 0 }}>
            <Text style={st.name} numberOfLines={2}>{p.name}</Text>
            <Text style={st.date}>{date}</Text>
            <View style={st.stats}>
              {[[`${p.minutes} min`, 'czas'], [p.sets, 'serie'], [fmtTonnes(Number(p.tonnage ?? 0)), 'tonaż']].map(([v, l]) => (
                <View key={l} style={st.stat}>
                  <Text style={st.statValue}>{v}</Text>
                  <Text style={st.statLabel}>{l}</Text>
                </View>
              ))}
            </View>
          </View>
          {preview ? <MuscleModel sets={preview.muscles} height={280} /> : <View style={{ height: 280 }} />}
          {top.length > 0 && (
            <View style={st.groups}>
              {top.map(([g, n]) => <Text key={g} style={st.group}>{MUSCLE_LABEL[g]} · {String(n).replace('.', ',')}</Text>)}
            </View>
          )}
        </View>

        <ErrorBox message={error} />

        {link ? (
          <View style={st.linkBox}>
            <View style={{ borderRadius: R.md, overflow: 'hidden' }}><Qr value={link} size={180} /></View>
            <Text style={{ color: C.textDim, fontSize: 13, textAlign: 'center' }}>
              Zeskanuj albo wyślij link. Bez aplikacji zobaczy trening i link do instalacji.
            </Text>
            <Text selectable style={st.linkText} numberOfLines={1}>{link.replace(/^https?:\/\//, '')}</Text>
            <Btn title="Kopiuj link" onPress={copy} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : null}
        {!!done && <Text style={{ color: C.lime, fontSize: 13, textAlign: 'center' }}>{done}</Text>}
      </ScrollView>

      <View style={st.footer}>
        {list.length > 0 ? (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Kicker>Znajomi</Kicker>
              <Text style={{ color: picked.size ? C.lime : C.muted, fontSize: 12 }}>{picked.size ? `${picked.size} ${chosenWord(picked.size)}` : 'dotknij, żeby wybrać'}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 4 }}>
              {list.map(f => {
                const on = picked.has(f.id)
                return (
                  <Pressable key={f.id} onPress={() => toggle(f.id)} style={st.friend}
                    accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={f.name}>
                    <View style={[st.ring, on && { borderColor: C.lime }]}>
                      <Avatar name={f.name} imageUrl={f.imageUrl} size={50} />
                      {on && <View style={st.tick}><Ionicons name="checkmark" size={12} color={C.limeDark} /></View>}
                    </View>
                    <Text style={[st.friendName, on && { color: C.text }]} numberOfLines={1}>{f.name.split(' ')[0]}</Text>
                    {sent.has(f.id) && <Text style={st.sent}>wysłano</Text>}
                  </Pressable>
                )
              })}
            </ScrollView>
          </>
        ) : friends ? (
          <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }}>Dodaj znajomych w Profilu, żeby wysyłać im treningi w aplikacji.</Text>
        ) : null}

        {picked.size > 0
          ? <Btn title={`Wyślij do ${picked.size} ${friendsWord(picked.size)}`} onPress={send} loading={busy} />
          : <Btn title={link ? 'Link gotowy' : 'Udostępnij'} onPress={makeLink} loading={busy} disabled={!!link || !preview} variant={link ? 'ghost' : 'primary'} />}
      </View>
    </SafeAreaView>
  )
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: '700', marginLeft: 12 },
  card: { backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1, borderRadius: R.lg, overflow: 'hidden' },
  name: { color: C.text, fontSize: 22, fontWeight: '800' },
  date: { color: C.textDim, fontSize: 13, marginTop: 2 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 12 },
  stat: { flex: 1, alignItems: 'center', backgroundColor: C.field, borderColor: C.cardBorder, borderWidth: 1, borderRadius: R.md, paddingVertical: 8 },
  statValue: { color: C.text, fontSize: 16, fontWeight: '700' },
  statLabel: { color: C.muted, fontSize: 11 },
  groups: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 14, paddingTop: 0 },
  group: { color: C.lime, fontSize: 12, backgroundColor: C.limeTint, borderColor: C.limeLine, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  linkBox: { alignItems: 'center', gap: 10, backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1, borderRadius: R.lg, padding: 16 },
  linkText: { color: C.lime, fontSize: 13, fontFamily: 'monospace' },
  footer: { borderTopWidth: 1, borderTopColor: C.cardBorder, backgroundColor: C.bg, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 10 },
  friend: { alignItems: 'center', width: 62 },
  ring: { borderWidth: 2, borderColor: 'transparent', borderRadius: 30, padding: 2 },
  tick: { position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: C.lime, borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  friendName: { color: C.textDim, fontSize: 12, marginTop: 4 },
  sent: { color: C.faint, fontSize: 10 },
})
