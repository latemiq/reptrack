import { supabaseAdmin } from '@/lib/supabase/admin'
import { people, publicPerson } from '@/lib/friends'

export type Response = 'invited' | 'going' | 'declined'

export interface Gym { name: string; address: string | null; lat: number | null; lon: number | null }

export interface MeetupRow {
  id: string
  organizer_id: string
  starts_at: string
  gym_name: string
  gym_address: string | null
  gym_lat: number | null
  gym_lon: number | null
  plan: { name: string; exercises: unknown[] } | null
  note: string | null
  status: 'planned' | 'cancelled'
  created_at: string
  updated_at: string
}

export interface ParticipantRow { meetup_id: string; user_id: string; response: Response; responded_at: string | null; seen_at: string | null }

export const MEETUP_COLUMNS = 'id, organizer_id, starts_at, gym_name, gym_address, gym_lat, gym_lon, plan, note, status, created_at, updated_at'

/** How far ahead a training can be set up, and how long after the start it still shows. */
export const MAX_AHEAD_MS = 180 * 86400_000
export const SHOW_AFTER_START_MS = 3 * 3600_000

const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null)
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

/** The gym as sent by the phone: a name is required, the map point is optional but both coordinates or none. */
export function sanitizeGym(raw: unknown): Gym | null {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Record<string, unknown>
  const name = text(g.name, 120)
  if (!name) return null
  const lat = num(g.lat, -90, 90), lon = num(g.lon, -180, 180)
  const point = lat != null && lon != null
  return { name, address: text(g.address, 200), lat: point ? lat : null, lon: point ? lon : null }
}

/** A start time the phone sent: in the future (with a minute of slack) and at most half a year ahead. */
export function sanitizeStart(raw: unknown, now = Date.now()): string | null {
  const t = typeof raw === 'string' || typeof raw === 'number' ? new Date(raw).getTime() : NaN
  if (!Number.isFinite(t) || t < now - 60_000 || t > now + MAX_AHEAD_MS) return null
  return new Date(t).toISOString()
}

/** Meetups and participants → what the phone shows, with names (never emails) and my own answer. */
export async function meetupsView(me: string, meetups: MeetupRow[], participants: ParticipantRow[]) {
  const ids = new Set<string>()
  for (const m of meetups) ids.add(m.organizer_id)
  for (const p of participants) ids.add(p.user_id)
  const who = await people(Array.from(ids))
  const person = (id: string) => publicPerson(id, who.get(id))

  return meetups.map(m => {
    const list = participants.filter(p => p.meetup_id === m.id)
    const mine = list.find(p => p.user_id === me)
    return {
      id: m.id,
      startsAt: m.starts_at,
      gym: { name: m.gym_name, address: m.gym_address, lat: m.gym_lat, lon: m.gym_lon },
      plan: m.plan,
      note: m.note,
      cancelled: m.status === 'cancelled',
      organizer: person(m.organizer_id),
      isOrganizer: m.organizer_id === me,
      myResponse: m.organizer_id === me ? 'going' as const : (mine?.response ?? 'invited'),
      isNew: m.organizer_id !== me && !mine?.seen_at,
      participants: list.map(p => ({ ...person(p.user_id), response: p.response })),
      updatedAt: m.updated_at,
    }
  })
}

/** Meetups I organise or am invited to that haven't ended yet, soonest first. */
export async function upcomingFor(me: string, now = Date.now()) {
  const supabase = supabaseAdmin()
  const from = new Date(now - SHOW_AFTER_START_MS).toISOString()
  const [{ data: own, error: e1 }, { data: invites, error: e2 }] = await Promise.all([
    supabase.from('meetups').select(MEETUP_COLUMNS).eq('organizer_id', me).gte('starts_at', from),
    supabase.from('meetup_participants').select('meetup_id').eq('user_id', me),
  ])
  if (e1 || e2) throw e1 ?? e2
  const invitedIds = (invites ?? []).map(i => i.meetup_id as string)
  let invited: MeetupRow[] = []
  if (invitedIds.length) {
    const { data, error } = await supabase.from('meetups').select(MEETUP_COLUMNS).in('id', invitedIds).gte('starts_at', from)
    if (error) throw error
    invited = (data ?? []) as MeetupRow[]
  }
  const all = [...((own ?? []) as MeetupRow[]), ...invited.filter(m => m.organizer_id !== me)]
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  if (!all.length) return { meetups: [], participants: [] as ParticipantRow[] }
  const { data: parts, error } = await supabase.from('meetup_participants')
    .select('meetup_id, user_id, response, responded_at, seen_at').in('meetup_id', all.map(m => m.id))
  if (error) throw error
  return { meetups: all, participants: (parts ?? []) as ParticipantRow[] }
}

/** "Moje siłownie": distinct gyms from my recent meetups, newest first. */
export async function recentGyms(me: string): Promise<Gym[]> {
  const supabase = supabaseAdmin()
  const { data: invites } = await supabase.from('meetup_participants').select('meetup_id').eq('user_id', me).limit(50)
  const ids = (invites ?? []).map(i => i.meetup_id as string)
  const [own, joined] = await Promise.all([
    supabase.from('meetups').select('gym_name, gym_address, gym_lat, gym_lon, starts_at').eq('organizer_id', me).order('starts_at', { ascending: false }).limit(30),
    ids.length
      ? supabase.from('meetups').select('gym_name, gym_address, gym_lat, gym_lon, starts_at').in('id', ids).order('starts_at', { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as { gym_name: string; gym_address: string | null; gym_lat: number | null; gym_lon: number | null; starts_at: string }[] }),
  ])
  const rows = [...(own.data ?? []), ...(joined.data ?? [])].sort((a, b) => b.starts_at.localeCompare(a.starts_at))
  const seen = new Set<string>()
  const out: Gym[] = []
  for (const r of rows) {
    const key = `${r.gym_name.toLowerCase()}|${r.gym_address ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name: r.gym_name, address: r.gym_address, lat: r.gym_lat, lon: r.gym_lon })
    if (out.length >= 6) break
  }
  return out
}
