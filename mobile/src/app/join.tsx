import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Body, Btn, ErrorBox, Title } from '@/components/ui'
import { useApi } from '@/lib/api'
import { C, R } from '@/lib/theme'

type Kind = 'trainer' | 'friend'

/** Pulls the code out of a trainer QR (…/join/CODE), a friend's QR (…/f/CODE) or a bare code. */
function codeFromQr(data: string, fallback: Kind): { kind: Kind; code: string } | null {
  const trainer = data.match(/\/join\/([A-Za-z0-9-]{4,16})/)
  const friend = data.match(/\/f\/([A-Za-z0-9-]{4,16})/)
  const bare = data.trim().match(/^([A-Za-z0-9]{4,12})$/)
  const [kind, m] = trainer ? ['trainer', trainer] as const : friend ? ['friend', friend] as const : ([fallback, bare] as const)
  return m ? { kind, code: m[1].replace(/-/g, '').toUpperCase() } : null
}

/** Native QR scanner: a trainer's invite, or a friend's code (`?mode=friend`). */
export default function Join() {
  const api = useApi()
  const { mode } = useLocalSearchParams<{ mode?: string }>()
  const fallback: Kind = mode === 'friend' ? 'friend' : 'trainer'
  const [done, setDone] = useState<{ title: string; body: string } | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const [status, setStatus] = useState<'scanning' | 'joining' | 'done'>('scanning')
  const [error, setError] = useState('')
  const handled = useRef(false)

  const onScan = async (data: string) => {
    if (handled.current) return
    const found = codeFromQr(data, fallback)
    if (!found) { setError('To nie jest kod RepTrack.'); return }
    handled.current = true
    setStatus('joining')
    setError('')
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    try {
      if (found.kind === 'friend') {
        const r = await api<{ status: 'pending' | 'accepted'; name: string }>('/api/friends', { method: 'POST', body: JSON.stringify({ code: found.code }) })
        setDone(r.status === 'accepted'
          ? { title: 'Jesteście znajomymi!', body: `Ty i ${r.name} możecie teraz wysyłać sobie treningi.` }
          : { title: 'Zaproszenie wysłane', body: `${r.name} zobaczy je w swoim Profilu. Po akceptacji będziecie mogli wysyłać sobie treningi.` })
      } else {
        await api('/api/athlete/trainers', { method: 'POST', body: JSON.stringify({ code: found.code }) })
        setDone({ title: 'Dołączono!', body: 'Trener widzi teraz Twoje treningi i może układać Ci plan.' })
      }
      setStatus('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się dołączyć.')
      setStatus('scanning')
      setTimeout(() => { handled.current = false }, 1500)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16 }}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Ionicons name="close" size={26} color={C.textDim} /></Pressable>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '700', marginLeft: 12 }}>{fallback === 'friend' ? 'Dodaj znajomego' : 'Dołącz do trenera'}</Text>
      </View>

      {status === 'done' ? (
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12, alignItems: 'center' }}>
          <Ionicons name="checkmark-circle" size={64} color={C.lime} />
          <Title>{done?.title}</Title>
          <Body dim style={{ textAlign: 'center' }}>{done?.body}</Body>
          <Btn title="Gotowe" onPress={() => router.back()} style={{ alignSelf: 'stretch', marginTop: 12 }} />
        </View>
      ) : !permission ? null : !permission.granted ? (
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>
          <Title>Potrzebny dostęp do aparatu</Title>
          <Body dim>Aparat jest używany tylko do zeskanowania kodu QR.</Body>
          <Btn title="Zezwól na aparat" onPress={requestPermission} />
        </View>
      ) : (
        <View style={{ flex: 1, padding: 16, gap: 12 }}>
          <View style={st.frame}>
            <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={status === 'scanning' ? r => onScan(r.data) : undefined} />
          </View>
          <ErrorBox message={error} />
          <Body dim style={{ textAlign: 'center' }}>
            {status === 'joining' ? 'Łączę…' : fallback === 'friend'
              ? 'Skieruj aparat na kod QR z Profilu znajomego (Znajomi → ikona QR).'
              : 'Skieruj aparat na kod QR, który pokazuje trener w swoim panelu.'}
          </Body>
        </View>
      )}
    </SafeAreaView>
  )
}

const st = StyleSheet.create({
  frame: { aspectRatio: 1, borderRadius: R.xl, overflow: 'hidden', borderWidth: 2, borderColor: C.lime },
})
