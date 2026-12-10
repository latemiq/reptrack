import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Avatar } from '@/components/Avatar'
import { dayTime, navigateTo, whenLabel, type Meetup } from '@/lib/meetups'
import { C, R } from '@/lib/theme'

const open = (id: string) => router.push({ pathname: '/meetup', params: { id } })

/** Trening screen: the next training I'm going to, open invitations, and "Umów trening". */
export function MeetupsCard({ meetups }: { meetups: Meetup[] | null }) {
  const list = meetups ?? []
  const next = list.find(m => !m.cancelled && m.myResponse === 'going')
  const others = list.filter(m => m !== next && (m.myResponse === 'invited' || (m.cancelled && m.isNew)))

  return (
    <View style={{ gap: 8, marginTop: 14 }}>
      {next && (
        <Pressable onPress={() => open(next.id)} style={({ pressed }) => [st.next, pressed && { opacity: 0.8 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={st.kicker}>WSPÓLNY · {whenLabel(next.startsAt).toUpperCase()}</Text>
            <Ionicons name="people-outline" size={16} color={C.lime} />
          </View>
          <Text style={st.title} numberOfLines={1}>{next.plan?.name ?? 'Trening'} z {names(next)}</Text>
          <Text style={st.meta} numberOfLines={1}>{dayTime(next.startsAt)} · {next.gym.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {people(next).slice(0, 4).map((p, i) => (
              <View key={p.id} style={[st.stack, i > 0 && { marginLeft: -8 }]}><Avatar name={p.name} imageUrl={p.imageUrl} size={24} /></View>
            ))}
            <Text style={[st.meta, { marginLeft: 8 }]}>
              {next.participants.filter(p => p.response === 'going').length} z {next.participants.length} potwierdziło
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => navigateTo(next.gym)} style={({ pressed }) => [st.ghost, pressed && { opacity: 0.6 }]}>
              <Ionicons name="navigate-outline" size={14} color={C.textDim} /><Text style={st.ghostText}>Nawiguj</Text>
            </Pressable>
            <Pressable onPress={() => open(next.id)} style={({ pressed }) => [st.ghost, pressed && { opacity: 0.6 }]}>
              <Ionicons name="information-circle-outline" size={14} color={C.textDim} /><Text style={st.ghostText}>Szczegóły</Text>
            </Pressable>
          </View>
        </Pressable>
      )}

      {others.map(m => (
        <Pressable key={m.id} onPress={() => open(m.id)} style={({ pressed }) => [st.invite, pressed && { opacity: 0.7 }]}>
          <Ionicons name={m.cancelled ? 'close-circle-outline' : 'notifications-outline'} size={18} color={m.cancelled ? C.danger : C.orange} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontSize: 14 }} numberOfLines={1}>
              {m.cancelled ? `Odwołany: ${m.plan?.name ?? 'trening'}` : `${m.organizer.name.split(' ')[0]} zaprasza${m.plan ? `: ${m.plan.name}` : ''}`}
            </Text>
            <Text style={st.meta} numberOfLines={1}>{dayTime(m.startsAt)} · {m.gym.name}</Text>
          </View>
          {m.isNew && <Text style={st.badge}>nowe</Text>}
        </Pressable>
      ))}

      <Pressable onPress={() => router.push('/meetup-new')} style={({ pressed }) => [st.invite, pressed && { opacity: 0.7 }]}>
        <Ionicons name="calendar-outline" size={18} color={C.lime} />
        <Text style={{ color: C.lime, fontSize: 14, flex: 1 }}>Umów trening ze znajomymi</Text>
        <Ionicons name="chevron-forward" size={16} color={C.faint} />
      </Pressable>
    </View>
  )
}

/** Everyone else who's coming (or invited), from my point of view. */
function people(m: Meetup) {
  const all = [m.organizer, ...m.participants.filter(p => p.response !== 'declined')]
  return m.isOrganizer ? all.slice(1) : all
}
function names(m: Meetup) {
  const n = people(m).map(p => p.name.split(' ')[0])
  return n.length <= 2 ? n.join(' i ') : `${n.slice(0, 2).join(', ')} i ${n.length - 2} innymi`
}

const st = StyleSheet.create({
  next: { backgroundColor: C.card, borderWidth: 1, borderColor: C.limeLine, borderRadius: R.lg, padding: 14, gap: 8 },
  kicker: { color: C.lime, fontSize: 11, letterSpacing: 1.2, fontWeight: '700' },
  title: { color: C.text, fontSize: 18, fontWeight: '700' },
  meta: { color: C.textDim, fontSize: 12 },
  stack: { borderWidth: 2, borderColor: C.card, borderRadius: 14 },
  ghost: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.fieldBorder, borderRadius: R.sm, paddingVertical: 8 },
  ghostText: { color: C.textDim, fontSize: 13 },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: R.md, padding: 12 },
  badge: { backgroundColor: 'rgba(200,245,58,0.15)', color: C.lime, fontSize: 11, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
})
