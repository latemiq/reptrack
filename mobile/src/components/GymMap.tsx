import { type ComponentType, type Ref, useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview'
import { API_URL } from '@/lib/api'
import { useNet } from '@/lib/net'
import { C, R } from '@/lib/theme'

interface WebViewHandle { injectJavaScript(js: string): void }
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>

export interface MapPlace { lat: number; lon: number; name?: string }

/**
 * OpenStreetMap in a WebView (public/gym-map). Interactive: tap to drop the pin, tap a search
 * result to pick it. `still`: a small fixed map for an invitation.
 */
export function GymMap({ pin, places = [], height = 220, still, onPick, onPlace, onMoved }: {
  pin?: { lat: number; lon: number } | null
  places?: MapPlace[]
  height?: number
  still?: boolean
  onPick?: (lat: number, lon: number) => void
  onPlace?: (index: number) => void
  onMoved?: (lat: number, lon: number) => void
}) {
  const web = useRef<WebViewHandle>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const offline = useNet(s => s.offline)
  // The starting URL only: later pin moves go through setPin so the map doesn't reload.
  const [src] = useState(() => {
    const q = new URLSearchParams()
    if (pin) { q.set('lat', String(pin.lat)); q.set('lon', String(pin.lon)); q.set('pin', '1') }
    if (still) q.set('static', '1')
    return `${API_URL}/gym-map/index.html?${q}`
  })

  const js = (code: string) => web.current?.injectJavaScript(`${code};true;`)
  useEffect(() => { if (ready && pin) js(`window.setPin(${pin.lat},${pin.lon})`) }, [ready, pin?.lat, pin?.lon])
  useEffect(() => { if (ready) js(`window.setPlaces(${JSON.stringify(places)})`) }, [ready, places])

  if (failed) {
    return (
      <View style={{ height, borderRadius: R.md, backgroundColor: C.field, justifyContent: 'center', padding: 16 }}>
        <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }}>Mapa się nie wczytała. Siłownię możesz wpisać ręcznie.</Text>
      </View>
    )
  }
  return (
    <View style={{ height, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.card }} pointerEvents={still ? 'none' : 'auto'}>
      <WebView
        ref={web}
        source={{ uri: src }}
        onMessage={e => {
          try {
            const m = JSON.parse(e.nativeEvent.data)
            if (m.type === 'ready') setReady(true)
            if (m.type === 'pick') onPick?.(m.lat, m.lon)
            if (m.type === 'place') onPlace?.(m.index)
            if (m.type === 'moved') onMoved?.(m.lat, m.lon)
          } catch { /* ignore */ }
        }}
        onError={() => setFailed(true)}
        style={{ backgroundColor: C.card }}
        containerStyle={{ backgroundColor: C.card }}
        scrollEnabled={false}
        overScrollMode="never"
        setBuiltInZoomControls={false}
        javaScriptEnabled
        cacheMode={offline ? 'LOAD_CACHE_ELSE_NETWORK' : 'LOAD_DEFAULT'}
        originWhitelist={['*']}
      />
    </View>
  )
}
