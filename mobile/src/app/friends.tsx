import { useLocalSearchParams } from 'expo-router'
import { FriendsCard } from '@/components/FriendsCard'
import { Screen, SubHeader } from '@/components/ui'

/** Profil → Znajomi: the full list, requests, my code and adding by code or scan. */
export default function Friends() {
  const { qr } = useLocalSearchParams<{ qr?: string }>()
  return (
    <Screen>
      <SubHeader title="Znajomi" />
      <FriendsCard startWithQr={qr === '1'} />
    </Screen>
  )
}
