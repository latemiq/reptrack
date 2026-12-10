import * as Notifications from 'expo-notifications'
import { Linking, Platform } from 'react-native'
import type { TemplateExercise } from '@/lib/gym'
import type { WarmupItem } from '@/lib/warmup'

export interface Gym { name: string; address: string | null; lat: number | null; lon: number | null }
export type MeetupResponse = 'invited' | 'going' | 'declined'
export interface MeetupPerson { id: string; name: string; imageUrl: string | null }

/** One training with friends, as GET /api/meetups returns it. */
export interface Meetup {
  id: string
  startsAt: string
  gym: Gym
  plan: { name: string; exercises: TemplateExercise[]; warmup?: WarmupItem[] } | null
  note: string | null
  cancelled: boolean
  organizer: MeetupPerson
  isOrganizer: boolean
  myResponse: MeetupResponse
  isNew: boolean
  participants: (MeetupPerson & { response: MeetupResponse })[]
  updatedAt: string
}

export interface MeetupsData { meetups: Meetup[]; gyms: Gym[]; unseen: number }

const DAY = 86400000
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "dziś", "jutro", "za 3 dni", "w czwartek" style hint for a card. */
export function whenLabel(iso: string, now = new Date()) {
  const days = Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / DAY)
  if (days < 0) return 'trwa'
  if (days === 0) return 'dziś'
  if (days === 1) return 'jutro'
  return `za ${days} dni`
}

export const dayTime = (iso: string) => {
  const d = new Date(iso)
  const day = d.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' })
  return `${day}, ${d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`
}

/** Opens Google Maps (or the phone's map app) with directions to the gym. */
export function navigateTo(gym: Gym) {
  const dest = gym.lat != null && gym.lon != null ? `${gym.lat},${gym.lon}` : [gym.name, gym.address].filter(Boolean).join(', ')
  Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`).catch(() => {})
}

// ─── Reminder an hour before ─────────────────────────────────────────────────
// Local notifications, so they work offline and need no server push.

const CHANNEL = 'meetups'
const PREFIX = 'meetup-'
const BEFORE_MS = 3600_000

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
})

let channel: Promise<void> | null = null
const ensureChannel = () => (channel ??= Platform.OS === 'android'
  ? Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Wspólne treningi', importance: Notifications.AndroidImportance.HIGH }).then(() => {}).catch(() => {})
  : Promise.resolve())

/**
 * Keeps exactly one reminder per training I'm going to (organiser or "Będę"), an hour before the
 * start: new ones are added, moved ones rescheduled, cancelled or declined ones removed.
 */
export async function syncMeetupReminders(meetups: Meetup[], now = Date.now()) {
  try {
    const wanted = new Map<string, { at: number; m: Meetup }>()
    for (const m of meetups) {
      const at = new Date(m.startsAt).getTime() - BEFORE_MS
      if (!m.cancelled && m.myResponse === 'going' && at > now + 60_000) wanted.set(PREFIX + m.id, { at, m })
    }
    const scheduled = (await Notifications.getAllScheduledNotificationsAsync()).filter(n => n.identifier.startsWith(PREFIX))
    for (const n of scheduled) {
      const w = wanted.get(n.identifier)
      if (w && n.content.data?.at === w.at) wanted.delete(n.identifier)
      else await Notifications.cancelScheduledNotificationAsync(n.identifier)
    }
    if (!wanted.size) return
    const { status } = await Notifications.getPermissionsAsync()
    if (status !== 'granted' && (await Notifications.requestPermissionsAsync()).status !== 'granted') return
    await ensureChannel()
    for (const [identifier, { at, m }] of Array.from(wanted)) {
      const time = new Date(m.startsAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title: `Trening o ${time}`, body: `${m.plan?.name ?? 'Wspólny trening'} · ${m.gym.name}`, data: { at, meetupId: m.id } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: CHANNEL },
      })
    }
  } catch { /* reminders are a nicety */ }
}
