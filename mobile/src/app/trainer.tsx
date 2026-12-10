import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { Btn, Card, ErrorBox, Field, Kicker, Screen, SubHeader } from '@/components/ui'
import { useApi, usePeek } from '@/lib/api'
import { C } from '@/lib/theme'

export interface Trainer { relationId: string; name: string; since: string | null }

/** Profil → Trener: who sees my workouts, leaving, joining by QR or code. */
export default function TrainerScreen() {
  const api = useApi()
  const peek = usePeek()
  const [trainers, setTrainers] = useState<Trainer[] | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(() => {
    peek<{ trainers: Trainer[] }>('/api/athlete/trainers').then(c => c && setTrainers(t => t ?? c.trainers))
    api<{ trainers: Trainer[] }>('/api/athlete/trainers').then(d => setTrainers(d.trainers)).catch(() => setTrainers(t => t ?? []))
  }, [api, peek])
  useFocusEffect(useCallback(() => { load() }, [load]))

  const join = async () => {
    setBusy(true)
    setMessage(null)
    try {
      await api('/api/athlete/trainers', { method: 'POST', body: JSON.stringify({ code }) })
      setCode('')
      setMessage({ ok: true, text: 'Połączono z trenerem. Widzi teraz Twoje treningi.' })
      load()
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Nie udało się użyć kodu.' })
    } finally { setBusy(false) }
  }

  const leave = (t: Trainer) => Alert.alert(`Odłączyć ${t.name}?`, 'Trener straci podgląd Twoich treningów.', [
    { text: 'Nie', style: 'cancel' },
    { text: 'Odłącz', style: 'destructive', onPress: async () => { await api(`/api/athlete/trainers/${t.relationId}`, { method: 'DELETE' }).catch(() => {}); load() } },
  ])

  return (
    <Screen>
      <SubHeader title="Trener" />
      {!!trainers?.length && (
        <Card style={{ gap: 12, marginBottom: 16 }}>
          {trainers.map(t => (
            <View key={t.relationId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="person-circle-outline" size={34} color={C.lime} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontSize: 15 }}>{t.name}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }}>{t.since ? `od ${new Date(t.since).toLocaleDateString('pl-PL')}` : 'aktywny'} · widzi Twoje treningi</Text>
              </View>
              <Text onPress={() => leave(t)} style={{ color: C.danger, fontSize: 13 }}>Odłącz</Text>
            </View>
          ))}
        </Card>
      )}
      {trainers?.length === 0 && (
        <Text style={{ color: C.textDim, fontSize: 14, marginBottom: 16 }}>Nie masz jeszcze trenera. Po połączeniu trener widzi Twoje treningi i może układać Ci plan.</Text>
      )}
      <Card style={{ gap: 10 }}>
        <Kicker>{trainers?.length ? 'Dodaj kolejnego' : 'Połącz z trenerem'}</Kicker>
        <Btn title="Zeskanuj kod QR trenera" onPress={() => router.push('/join')} />
        <Field label="albo wpisz kod" value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" placeholder="np. K7PX2Q" maxLength={12} />
        <Btn title="Połącz" variant="ghost" onPress={join} loading={busy} disabled={code.trim().length < 4} />
        {message && (message.ok ? <Text style={{ color: C.lime, fontSize: 13 }}>{message.text}</Text> : <ErrorBox message={message.text} />)}
      </Card>
    </Screen>
  )
}
