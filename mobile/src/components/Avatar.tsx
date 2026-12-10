import { Image, Text, View } from 'react-native'
import { C } from '@/lib/theme'

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?'

/** Round profile picture, or initials when there is none. */
export function Avatar({ name, imageUrl, size = 44 }: { name: string; imageUrl?: string | null; size?: number }) {
  if (imageUrl) return <Image source={{ uri: imageUrl }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.field }} />
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#1d2410', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: C.lime, fontWeight: '700', fontSize: size * 0.36 }}>{initials(name)}</Text>
    </View>
  )
}
