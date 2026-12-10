import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

// "Rest is over" alert: a scheduled local notification, so it fires even when
// the screen is off or the app is in the background.
//
// There is only ever one: every new rest, finished set or skip first removes the scheduled
// alert and the one already shown, then (for a new rest) schedules a fresh one under the same
// identifier. Calls run one after another, so a fast double tap can't leave an old alert behind.

const CHANNEL = 'rest-timer'
const REST_ID = 'rest-timer'
let ready: Promise<boolean> | null = null
let queue: Promise<unknown> = Promise.resolve()
const inOrder = <T,>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job)
  queue = run.catch(() => {})
  return run
}

/** The app schedules nothing but rest alerts, so clearing everything also removes ones left by older versions. */
async function clear() {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {})
  await Notifications.dismissAllNotificationsAsync().catch(() => {})
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: false, shouldPlaySound: true, shouldSetBadge: false }),
})

function ensureReady() {
  ready ??= (async () => {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Koniec przerwy',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
      })
    }
    const { status } = await Notifications.requestPermissionsAsync()
    return status === 'granted'
  })().catch(() => false)
  return ready
}

/** Replaces any rest alert with one that fires in `seconds`. */
export function scheduleRestEnd(seconds: number, exerciseName: string): Promise<void> {
  return inOrder(async () => {
    await clear()
    if (seconds < 1 || !(await ensureReady())) return
    await Notifications.scheduleNotificationAsync({
      identifier: REST_ID,
      content: { title: 'Koniec przerwy', body: `Czas na kolejną serię: ${exerciseName}` },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.round(seconds), channelId: CHANNEL },
    }).catch(() => {})
  })
}

/** Removes the scheduled rest alert and the one on screen. */
export function cancelRestEnd(): Promise<void> {
  return inOrder(clear)
}
