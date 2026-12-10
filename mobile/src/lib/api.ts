import { useAuth } from '@clerk/expo'
import { useCallback } from 'react'
import { cacheRead, cacheWrite, useNet } from '@/lib/net'

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://reptrack-five-tau.vercel.app').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export const OFFLINE_MESSAGE = 'Brak połączenia z internetem.'
/** True when the request never reached the server (no internet), as opposed to the server saying no. */
export const isOffline = (e: unknown) => e instanceof ApiError && e.status === 0

const timeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))])

/**
 * Calls the RepTrack web API (Next.js on Vercel) with the Clerk session token —
 * the same endpoints the website uses, so data is shared with the trainer panel.
 *
 * Offline: every GET answer is kept on the phone, and without internet the last one is returned
 * instead of an error, so the screens still show templates, history and the exercise list.
 */
export function useApi() {
  const { getToken, userId } = useAuth()
  return useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const isGet = !init.method || init.method.toUpperCase() === 'GET'
    const fromCache = async (): Promise<T> => {
      const hit = isGet && userId ? await cacheRead<T>(userId, path) : null
      useNet.getState().failed(hit?.at)
      if (hit) return hit.data
      throw new ApiError(0, OFFLINE_MESSAGE)
    }

    // Offline the token can't be refreshed; go straight to the phone's copy.
    let token: string | null = null
    // Known to be offline: don't keep the screen waiting on Clerk's retries.
    try { token = await timeout(getToken(), useNet.getState().offline ? 2000 : 8000) } catch { return fromCache() }

    // A weak gym signal can hang a request for minutes: give up and treat it as offline.
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), isGet ? 15000 : 30000)
    let res: Response
    try {
      res = await fetch(`${API_URL}${path}`, {
        ...init,
        signal: abort.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init.headers ?? {}),
        },
      })
    } catch {
      return fromCache()
    } finally {
      clearTimeout(timer)
    }
    useNet.getState().online()
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new ApiError(res.status, data?.error ?? `Błąd serwera (${res.status}).`)
    if (isGet && userId) cacheWrite(userId, path, data)
    return data as T
  }, [getToken, userId])
}

/**
 * The phone's last copy of a GET answer, without going to the server. Screens show it at once
 * and then replace it with the fresh answer, so they open instantly instead of after a round trip.
 */
export function usePeek() {
  const { userId } = useAuth()
  return useCallback(async <T,>(path: string): Promise<T | null> => {
    if (!userId) return null
    return (await cacheRead<T>(userId, path))?.data ?? null
  }, [userId])
}
