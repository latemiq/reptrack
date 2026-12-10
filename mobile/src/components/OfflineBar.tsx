import { useAuth } from '@clerk/expo'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Text, View } from 'react-native'
import { useNet } from '@/lib/net'
import { useOutbox } from '@/lib/outbox'
import { C, R } from '@/lib/theme'

const workoutsWord = (n: number) => (n === 1 ? 'trening czeka' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'treningi czekają' : 'treningów czeka')

function since(t: number) {
  const d = new Date(t)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })
}

/** "Bez internetu" and workouts still waiting to be sent. Renders nothing when all is well. */
export function OfflineBar() {
  const { userId } = useAuth()
  const offline = useNet(s => s.offline)
  const shownFrom = useNet(s => s.shownFrom)
  const items = useOutbox(s => s.items)
  const mine = items.filter(i => i.userId === userId)
  const waiting = mine.filter(i => !i.error).length
  const refused = mine.length - waiting
  if (!offline && !mine.length) return null

  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: C.field, borderColor: refused ? 'rgba(248,113,113,0.4)' : C.fieldBorder, borderWidth: 1, borderRadius: R.md, paddingHorizontal: 12, paddingVertical: 9 }}>
      <Ionicons name={offline ? 'cloud-offline-outline' : 'cloud-upload-outline'} size={18} color={refused ? C.danger : C.textDim} />
      <View style={{ flex: 1 }}>
        {offline && (
          <Text style={{ color: C.text, fontSize: 13 }}>
            Bez internetu{shownFrom ? <Text style={{ color: C.muted }}> · dane z {since(shownFrom)}</Text> : null}
          </Text>
        )}
        {waiting > 0 && <Text style={{ color: C.textDim, fontSize: 12 }}>{waiting} {workoutsWord(waiting)} na wysłanie — pójdzie samo po połączeniu</Text>}
        {refused > 0 && <Text style={{ color: C.danger, fontSize: 12 }}>Serwer nie przyjął {refused === 1 ? 'treningu' : `${refused} treningów`} — zobacz w Historii</Text>}
      </View>
    </View>
  )
}
