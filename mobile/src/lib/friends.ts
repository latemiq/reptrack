import { Share } from 'react-native'

export interface Friend { id: string; name: string; imageUrl: string | null; since: string }

/** Response of GET /api/friends. */
export interface FriendsData { code: string; friends: Friend[]; incoming: Friend[]; outgoing: Friend[] }

/**
 * Copies text. The clipboard module comes with the next app build; until then (an update on an
 * older build) the system share sheet opens instead, which has "Copy" too.
 */
export async function copyText(text: string): Promise<'copied' | 'shared'> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Clipboard = require('expo-clipboard') as typeof import('expo-clipboard')
    await Clipboard.setStringAsync(text)
    return 'copied'
  } catch {
    await Share.share({ message: text })
    return 'shared'
  }
}
