import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { Avatar } from '@/components/Avatar'
import { Qr } from '@/components/Qr'
import { Btn, Card, ErrorBox, Field, Kicker } from '@/components/ui'
import { API_URL, useApi, usePeek } from '@/lib/api'
import { copyText, type Friend, type FriendsData } from '@/lib/friends'
import { C, R } from '@/lib/theme'

/** Profile → Znajomi: my code (and QR), add by code or scan, requests to accept, the friend list. */
export function FriendsCard({ startWithQr = false }: { startWithQr?: boolean } = {}) {
  const api = useApi()
  const [data, setData] = useState<FriendsData | null>(null)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [showQr, setShowQr] = useState(startWithQr)

  const peek = usePeek()
  const load = useCallback(() => {
    peek<FriendsData>('/api/friends').then(c => c && setData(d => d ?? c))
    api<FriendsData>('/api/friends')
      .then(d => { setData(d); setError('') })
      .catch(e => setError(e instanceof Error ? e.message : 'Nie udało się wczytać znajomych.'))
  }, [api, peek])
  useFocusEffect(useCallback(() => { load() }, [load]))

  const add = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const r = await api<{ status: 'pending' | 'accepted'; name: string }>('/api/friends', { method: 'POST', body: JSON.stringify({ code }) })
      setCode('')
      setMessage({ ok: true, text: r.status === 'accepted' ? `Ty i ${r.name} jesteście znajomymi.` : `Wysłano zaproszenie do ${r.name}. Znajomy pojawi się tu po akceptacji.` })
      load()
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Nie udało się dodać znajomego.' })
    } finally { setBusy(false) }
  }

  const accept = async (f: Friend) => {
    await api(`/api/friends/${encodeURIComponent(f.id)}`, { method: 'PATCH', body: JSON.stringify({ action: 'accept' }) }).catch(() => {})
    load()
  }
  const remove = (f: Friend, title: string, body?: string) => Alert.alert(title, body, [
    { text: 'Nie', style: 'cancel' },
    { text: 'Tak', style: 'destructive', onPress: async () => { await api(`/api/friends/${encodeURIComponent(f.id)}`, { method: 'DELETE' }).catch(() => {}); load() } },
  ])

  const link = data ? `${API_URL}/f/${data.code}` : ''

  return (
    <Card style={{ gap: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Kicker>Znajomi</Kicker>
        {!!data?.friends.length && <Text style={{ color: C.muted, fontSize: 12 }}>{data.friends.length}</Text>}
      </View>
      <ErrorBox message={error} />

      {data?.incoming.map(f => (
        <View key={f.id} style={st.request}>
          <Avatar name={f.name} imageUrl={f.imageUrl} size={36} />
          <Text style={st.requestText} numberOfLines={2}><Text style={{ fontWeight: '700' }}>{f.name}</Text> chce dodać Cię do znajomych</Text>
          <Pressable onPress={() => accept(f)} style={st.accept}><Text style={{ color: C.limeDark, fontWeight: '700', fontSize: 13 }}>Akceptuj</Text></Pressable>
          <Pressable onPress={() => remove(f, `Odrzucić zaproszenie od ${f.name}?`)} hitSlop={8}>
            <Ionicons name="close" size={20} color={C.faint} />
          </Pressable>
        </View>
      ))}

      {data?.friends.map(f => (
        <Pressable key={f.id} onLongPress={() => remove(f, `Usunąć ${f.name} ze znajomych?`, 'Treningi, które sobie wysłaliście, znikną.')} style={st.row}>
          <Avatar name={f.name} imageUrl={f.imageUrl} size={36} />
          <Text style={{ color: C.text, fontSize: 15, flex: 1 }} numberOfLines={1}>{f.name}</Text>
        </Pressable>
      ))}
      {data?.outgoing.map(f => (
        <Pressable key={f.id} onLongPress={() => remove(f, `Wycofać zaproszenie do ${f.name}?`)} style={st.row}>
          <Avatar name={f.name} imageUrl={f.imageUrl} size={36} />
          <Text style={{ color: C.textDim, fontSize: 15, flex: 1 }} numberOfLines={1}>{f.name}</Text>
          <Text style={{ color: C.muted, fontSize: 12 }}>czeka na akceptację</Text>
        </Pressable>
      ))}
      {data && !data.friends.length && !data.incoming.length && !data.outgoing.length && (
        <Text style={{ color: C.muted, fontSize: 13 }}>Dodaj znajomych, żeby wysyłać im swoje treningi. Pokaż im swój kod albo wpisz ich kod.</Text>
      )}
      {!!data?.friends.length && <Text style={{ color: C.faint, fontSize: 11 }}>Przytrzymaj znajomego, żeby go usunąć.</Text>}

      {data && (
        <View style={st.mine}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.muted, fontSize: 12 }}>Twój kod</Text>
            <Text selectable style={st.code}>{data.code}</Text>
          </View>
          <Pressable onPress={() => setShowQr(v => !v)} style={st.iconBtn} accessibilityLabel={showQr ? 'Ukryj kod QR' : 'Pokaż kod QR'}>
            <Ionicons name="qr-code-outline" size={20} color={C.lime} />
          </Pressable>
          <Pressable onPress={async () => { const how = await copyText(link); if (how === 'copied') setMessage({ ok: true, text: 'Skopiowano link z zaproszeniem.' }) }}
            style={st.iconBtn} accessibilityLabel="Kopiuj link z zaproszeniem">
            <Ionicons name="copy-outline" size={20} color={C.lime} />
          </Pressable>
        </View>
      )}
      {showQr && data && (
        <View style={{ alignItems: 'center', gap: 6 }}>
          <View style={{ borderRadius: R.md, overflow: 'hidden' }}><Qr value={link} size={200} /></View>
          <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }}>Znajomy skanuje go w swoim Profilu → Znajomi. Bez aplikacji trafi na stronę do pobrania.</Text>
        </View>
      )}

      <Btn title="Zeskanuj kod znajomego" variant="ghost" onPress={() => router.push({ pathname: '/join', params: { mode: 'friend' } })} />
      <Field label="albo wpisz kod znajomego" value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" placeholder="np. K7PX2QMA" maxLength={12} />
      <Btn title="Dodaj znajomego" onPress={add} loading={busy} disabled={code.trim().length < 4} />
      {message && (message.ok ? <Text style={{ color: C.lime, fontSize: 13 }}>{message.text}</Text> : <ErrorBox message={message.text} />)}
    </Card>
  )
}

const st = StyleSheet.create({
  request: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.limeTint, borderColor: C.limeLine, borderWidth: 1, borderRadius: R.md, padding: 10 },
  requestText: { color: C.text, fontSize: 13, flex: 1 },
  accept: { backgroundColor: C.lime, borderRadius: R.sm, paddingHorizontal: 12, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.field, borderColor: C.fieldBorder, borderWidth: 1, borderRadius: R.md, padding: 12 },
  code: { color: C.lime, fontSize: 22, fontWeight: '700', letterSpacing: 4, fontFamily: 'monospace' },
  iconBtn: { width: 40, height: 40, borderRadius: R.sm, borderWidth: 1, borderColor: C.limeLine, alignItems: 'center', justifyContent: 'center' },
})
