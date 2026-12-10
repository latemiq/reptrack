import { useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { C, R } from '@/lib/theme'

const DAYS_AHEAD = 28
const HOURS = Array.from({ length: 18 }, (_, i) => i + 6) // 6:00 – 23:00
const MINUTES = [0, 15, 30, 45]

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** Day chips for the next four weeks, then hour and minute chips. No native date picker needed. */
export function WhenPicker({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const days = useMemo(() => {
    const today = new Date()
    return Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i))
  }, [])
  const set = (day: Date, hour = value.getHours(), minute = value.getMinutes()) =>
    onChange(new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute))
  const now = new Date()

  return (
    <View style={{ gap: 8 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {days.map((d, i) => {
          const on = sameDay(d, value)
          return (
            <Pressable key={i} onPress={() => set(d)} style={[st.day, on && st.on]} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[st.dayTop, on && { color: C.limeDark }]}>{i === 0 ? 'dziś' : i === 1 ? 'jutro' : d.toLocaleDateString('pl-PL', { weekday: 'short' })}</Text>
              <Text style={[st.dayNum, on && { color: C.limeDark }]}>{d.getDate()}</Text>
              <Text style={[st.dayTop, on && { color: C.limeDark }]}>{d.toLocaleDateString('pl-PL', { month: 'short' })}</Text>
            </Pressable>
          )
        })}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {HOURS.map(h => {
          const on = value.getHours() === h
          const past = sameDay(value, now) && h < now.getHours()
          return (
            <Pressable key={h} onPress={() => set(value, h)} disabled={past} style={[st.chip, on && st.on, past && { opacity: 0.3 }]}>
              <Text style={[st.chipText, on && { color: C.limeDark }]}>{h}:00</Text>
            </Pressable>
          )
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {MINUTES.map(m => {
          const on = value.getMinutes() === m
          return (
            <Pressable key={m} onPress={() => set(value, value.getHours(), m)} style={[st.chip, { flex: 1, alignItems: 'center' }, on && st.on]}>
              <Text style={[st.chipText, on && { color: C.limeDark }]}>:{String(m).padStart(2, '0')}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  day: { width: 54, alignItems: 'center', paddingVertical: 7, borderRadius: R.md, borderWidth: 1, borderColor: C.fieldBorder, backgroundColor: C.field },
  dayTop: { color: C.muted, fontSize: 11 },
  dayNum: { color: C.text, fontSize: 18, fontWeight: '700' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: R.sm, borderWidth: 1, borderColor: C.fieldBorder, backgroundColor: C.field },
  chipText: { color: C.text, fontSize: 14 },
  on: { backgroundColor: C.lime, borderColor: C.lime },
})
