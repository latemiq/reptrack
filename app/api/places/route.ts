import { NextRequest, NextResponse } from 'next/server'
import { getUserId, unauthorized } from '@/lib/api-auth'

// Gym search for "Umów trening", through OpenStreetMap's Nominatim. It asks apps to identify
// themselves, to send at most one request a second and to cache answers, so the phone talks to
// this route instead of Nominatim directly.
const NOMINATIM = 'https://nominatim.openstreetmap.org'
const USER_AGENT = 'RepTrack/1.0 (https://reptrack-five-tau.vercel.app)'

interface Place { name: string; address: string | null; lat: number; lon: number }
interface NominatimHit { lat: string; lon: string; name?: string; display_name: string; address?: Record<string, string> }

const cache = new Map<string, { at: number; places: Place[] }>()
const CACHE_MS = 24 * 3600_000
let nextSlot = 0

/** Waits for this instance's turn: one request a second. */
async function turn() {
  const now = Date.now()
  const wait = Math.max(0, nextSlot - now)
  nextSlot = Math.max(now, nextSlot) + 1000
  if (wait) await new Promise(r => setTimeout(r, wait))
}

function toPlace(h: NominatimHit): Place {
  const a = h.address ?? {}
  const street = [a.road ?? a.pedestrian, a.house_number].filter(Boolean).join(' ')
  const city = a.city ?? a.town ?? a.village ?? a.suburb ?? ''
  const name = h.name?.trim() || h.display_name.split(',')[0].trim()
  const address = [street, city].filter(Boolean).join(', ') || h.display_name.split(',').slice(1, 3).join(',').trim() || null
  return { name, address: address && address !== name ? address : null, lat: Number(h.lat), lon: Number(h.lon) }
}

/**
 * ?q=Atlas Warszawa (&lat=…&lon=… to prefer places near the map) → up to 8 places.
 * ?lat=…&lon=… alone → the place at that point (after a tap on the map).
 */
export async function GET(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return unauthorized()

  const sp = new URL(req.url).searchParams
  const q = (sp.get('q') ?? '').trim().slice(0, 120)
  const lat = Number(sp.get('lat')), lon = Number(sp.get('lon'))
  const hasPoint = sp.has('lat') && sp.has('lon') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
  if (!q && !hasPoint) return NextResponse.json({ error: 'Wpisz nazwę siłowni albo adres.' }, { status: 400 })
  if (q && q.length < 3) return NextResponse.json({ places: [] })

  let url: string
  if (q) {
    url = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=8&accept-language=pl&q=${encodeURIComponent(q)}`
    // Prefer (not limit to) places around where the map is.
    if (hasPoint) url += `&viewbox=${lon - 0.3},${lat + 0.2},${lon + 0.3},${lat - 0.2}`
  } else {
    url = `${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=pl&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`
  }

  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < CACHE_MS) return NextResponse.json({ places: hit.places })

  try {
    await turn()
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
    if (!res.ok) throw new Error(`nominatim ${res.status}`)
    const data = await res.json()
    const raw: NominatimHit[] = Array.isArray(data) ? data : data && !data.error ? [data] : []
    const places = raw.map(toPlace).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon))
    cache.set(url, { at: Date.now(), places })
    if (cache.size > 500) cache.delete(cache.keys().next().value!)
    return NextResponse.json({ places })
  } catch (err) {
    console.error('Place search error:', err)
    return NextResponse.json({ error: 'Wyszukiwarka map nie odpowiada. Spróbuj za chwilę albo wpisz nazwę ręcznie.' }, { status: 502 })
  }
}
