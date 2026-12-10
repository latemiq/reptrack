import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Btn, Card, ErrorBox, Loading, Screen, SubHeader } from '@/components/ui'
import { useApi, usePeek } from '@/lib/api'
import { dayTime, whenLabel, type Meetup, type MeetupsData } from '@/lib/meetups'
import { C } from '@/lib/theme'

const STATUS = { going: 'będziesz', declined: 'nie możesz', invited: 'czeka na odpowiedź' } as const

/** Profil → Wspólne treningi: every upcoming training with friends. */
export default function Meetups() {
  const api = useApi()
  const peek = usePeek()
  const [list, setList] = useState<Meetup[] | null>(null)
  const [error, setError] = useState('')

  useFocusEffect(useCallback(() => {
    peek<MeetupsData>('/api/meetups').then(c => c && setList(l => l ?? c.meetups))
    api<MeetupsData>('/api/meetups').then(d => { setList(d.meetups); setError('') })
      .catch(e => { setError(e instanceof Error ? e.message : 'Nie udało się wczytać treningów.'); setList(l => l ?? []) })
  }, [api, peek]))

  return (
    <Screen>
      <SubHeader title="Wspólne treningi" />
      <ErrorBox message={error} />
      {list === null ? <Loading /> : (
        <View style={{ gap: 8, marginBottom: 16 }}>
          {list.length === 0 && <Text style={{ color: C.textDim, fontSize: 14 }}>Nie masz zaplanowanych treningów ze znajomymi.</Text>}
          {list.map(m => (
            <Pressable key={m.id} onPress={() => router.push({ pathname: '/meetup', params: { id: m.id } })} style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: m.cancelled ? C.muted : C.text, fontSize: 15, fontWeight: '700', textDecorationLine: m.cancelled ? 'line-through' : 'none' }} numberOfLines={1}>
                    {m.plan?.name ?? 'Trening'} · {m.isOrganizer ? 'organizujesz' : m.organizer.name.split(' ')[0]}
                  </Text>
                  <Text style={{ color: C.textDim, fontSize: 12 }} numberOfLines={1}>{dayTime(m.startsAt)} ({whenLabel(m.startsAt)}) · {m.gym.name}</Text>
                  <Text style={{ color: m.cancelled ? C.danger : m.myResponse === 'going' ? C.lime : C.muted, fontSize: 12 }}>
                    {m.cancelled ? 'odwołany' : m.isOrganizer ? `${m.participants.filter(p => p.response === 'going').length} z ${m.participants.length} potwierdziło` : STATUS[m.myResponse]}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={C.faint} />
              </Card>
            </Pressable>
          ))}
        </View>
      )}
      <Btn title="Umów trening" onPress={() => router.push('/meetup-new')} />
    </Screen>
  )
}
