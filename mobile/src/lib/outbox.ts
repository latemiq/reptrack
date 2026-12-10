import AsyncStorage from '@react-native-async-storage/async-storage'
import { useAuth } from '@clerk/expo'
import { useCallback, useEffect } from 'react'
import { AppState } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { ApiError, isOffline, useApi } from '@/lib/api'
import { useNet } from '@/lib/net'
import type { WarmupItem } from '@/lib/warmup'

/** Body of POST /api/gym/workouts. */
export interface WorkoutPayload {
  templateId?: string | null
  name: string
  startedAt: number
  finishedAt: number
  exercises: { exerciseId: string; name: string; sets: { weightKg: number | null; reps: number | null; rpe: number | null; done: boolean; completedAt?: number }[] }[]
  warmup: WarmupItem[]
}

export interface Queued {
  /** startedAt doubles as the id: the server also treats it as the workout's identity. */
  id: string
  userId: string
  workout: WorkoutPayload
  queuedAt: number
  /** Set when the server refused it (not for a missing connection). */
  error: string | null
}

interface Outbox {
  items: Queued[]
  sending: boolean
  /** Bumped after queued workouts reach the server, so History can reload. */
  lastSentAt: number
  add: (userId: string, workout: WorkoutPayload) => void
  remove: (id: string) => void
  setError: (id: string, error: string | null) => void
  setSending: (v: boolean) => void
}

/**
 * Finished workouts that haven't reached the server yet, kept on the phone across restarts.
 * Sent in order as soon as there is a connection.
 */
export const useOutbox = create<Outbox>()(persist(set => ({
  items: [],
  sending: false,
  lastSentAt: 0,
  add: (userId, workout) => set(s => {
    const id = String(workout.startedAt)
    return { items: [...s.items.filter(i => i.id !== id), { id, userId, workout, queuedAt: Date.now(), error: null }] }
  }),
  remove: id => set(s => ({ items: s.items.filter(i => i.id !== id) })),
  setError: (id, error) => set(s => ({ items: s.items.map(i => (i.id === id ? { ...i, error } : i)) })),
  setSending: sending => set({ sending }),
}), {
  name: 'reptrack-outbox',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: s => ({ items: s.items }),
}))

/** Sends the queued workouts of the signed-in user. Returns how many went through. */
export function useFlushOutbox() {
  const api = useApi()
  const { userId } = useAuth()
  return useCallback(async (): Promise<number> => {
    const box = useOutbox.getState()
    if (!userId || box.sending) return 0
    // Oldest first, so History and records build up in the order the workouts happened.
    const mine = box.items.filter(i => i.userId === userId).sort((a, b) => a.workout.startedAt - b.workout.startedAt)
    if (!mine.length) return 0
    box.setSending(true)
    let sent = 0
    try {
      for (const item of mine) {
        try {
          await api('/api/gym/workouts', { method: 'POST', body: JSON.stringify(item.workout) })
          useOutbox.getState().remove(item.id)
          sent++
        } catch (e) {
          if (isOffline(e)) break // still no connection: try again later
          // 5xx and expired sessions are worth retrying; a refusal (4xx) waits for the athlete to decide.
          const retry = e instanceof ApiError && (e.status >= 500 || e.status === 401)
          useOutbox.getState().setError(item.id, retry ? null : (e instanceof Error ? e.message : 'Serwer odrzucił trening.'))
          if (retry) break
        }
      }
    } finally {
      useOutbox.getState().setSending(false)
      if (sent) useOutbox.setState({ lastSentAt: Date.now() })
    }
    return sent
  }, [api, userId])
}

/**
 * Keeps trying to send queued workouts: at start, when the app comes back, and every 30 s while
 * any wait or the phone is offline (then a small request notices when the connection is back).
 */
export function useOutboxSync() {
  const api = useApi()
  const flush = useFlushOutbox()
  const offline = useNet(s => s.offline)
  const waiting = useOutbox(s => s.items.some(i => !i.error)) || offline
  const run = useCallback(() => {
    flush().then(n => { if (!n && useNet.getState().offline) api('/api/profile').catch(() => {}) })
  }, [flush, api])

  useEffect(() => {
    run()
    const sub = AppState.addEventListener('change', s => { if (s === 'active') run() })
    return () => sub.remove()
  }, [run])

  useEffect(() => {
    if (!waiting) return
    const t = setInterval(run, 30000)
    return () => clearInterval(t)
  }, [waiting, run])
}
