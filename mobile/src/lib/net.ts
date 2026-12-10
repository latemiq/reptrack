import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'

/**
 * Whether the server answered lately. There is no network-status module in the app build,
 * so this follows the API calls themselves: any answer = online, a failed fetch = offline.
 */
interface Net {
  offline: boolean
  /** When the oldest cached answer on screen was fetched (shown in the offline bar). */
  shownFrom: number | null
  online: () => void
  failed: (cachedAt?: number) => void
}

export const useNet = create<Net>(set => ({
  offline: false,
  shownFrom: null,
  online: () => set(s => (s.offline || s.shownFrom ? { offline: false, shownFrom: null } : s)),
  failed: cachedAt => set(s => ({
    offline: true,
    shownFrom: cachedAt == null ? s.shownFrom : Math.min(s.shownFrom ?? cachedAt, cachedAt),
  })),
}))

// ─── Last answers of GET requests, per user, for reading offline ─────────────

const key = (userId: string, path: string) => `rt:get:${userId}:${path}`

export async function cacheWrite(userId: string, path: string, data: unknown) {
  try { await AsyncStorage.setItem(key(userId, path), JSON.stringify({ at: Date.now(), data })) } catch { /* full storage: skip */ }
}

export async function cacheRead<T>(userId: string, path: string): Promise<{ at: number; data: T } | null> {
  try {
    const raw = await AsyncStorage.getItem(key(userId, path))
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

/** Drops everything cached for other accounts (after switching users on one phone). */
export async function cacheKeepOnly(userId: string) {
  try {
    const keys = await AsyncStorage.getAllKeys()
    const stale = keys.filter(k => k.startsWith('rt:get:') && !k.startsWith(`rt:get:${userId}:`))
    if (stale.length) await AsyncStorage.multiRemove(stale)
  } catch { /* not important */ }
}
