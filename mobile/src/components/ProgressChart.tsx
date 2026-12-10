import { useState } from 'react'
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native'
import { C } from '@/lib/theme'

export interface ChartPoint { value: number; label: string }

const H = 170
const PAD_TOP = 22
const PAD_BOTTOM = 22
const DOT = 10

/**
 * Line chart drawn with plain Views (no SVG module in the app build yet): points, the lines
 * between them, and a few value guides. Tap a point to select it.
 */
export function ProgressChart({ points, format, selected, onSelect }: {
  points: ChartPoint[]
  format: (v: number) => string
  selected: number
  onSelect: (i: number) => void
}) {
  const [width, setWidth] = useState(0)
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)

  const values = points.map(p => p.value)
  let min = Math.min(...values), max = Math.max(...values)
  if (min === max) { min -= 1; max += 1 }
  const span = max - min
  min -= span * 0.15
  max += span * 0.15

  const inner = H - PAD_TOP - PAD_BOTTOM
  const left = 8, right = 8
  const xAt = (i: number) => (points.length === 1 ? width / 2 : left + (i * (width - left - right)) / (points.length - 1))
  const yAt = (v: number) => PAD_TOP + inner - ((v - min) / (max - min)) * inner
  const xy = points.map((p, i) => ({ x: xAt(i), y: yAt(p.value) }))
  const guides = [max - (max - min) * 0.15, (max + min) / 2, min + (max - min) * 0.15]

  return (
    <View style={{ height: H }} onLayout={onLayout}>
      {width > 0 && (
        <>
          {guides.map((g, i) => (
            <View key={i} style={[st.guide, { top: yAt(g) }]}>
              <Text style={st.guideText}>{format(g)}</Text>
            </View>
          ))}
          {xy.slice(1).map((b, i) => {
            const a = xy[i]
            const len = Math.hypot(b.x - a.x, b.y - a.y)
            const angle = Math.atan2(b.y - a.y, b.x - a.x)
            return (
              <View key={`l${i}`} style={[st.line, {
                width: len, left: (a.x + b.x) / 2 - len / 2, top: (a.y + b.y) / 2 - 1,
                transform: [{ rotate: `${angle}rad` }],
              }]} />
            )
          })}
          {xy.map((p, i) => {
            const on = i === selected
            return (
              <Pressable key={`d${i}`} onPress={() => onSelect(i)} hitSlop={12} accessibilityLabel={`${points[i].label}: ${format(points[i].value)}`}
                style={[st.dot, { left: p.x - DOT / 2, top: p.y - DOT / 2 }, on && st.dotOn]} />
            )
          })}
          {xy[selected] && (
            <Text style={[st.value, { top: Math.max(0, xy[selected].y - 24), left: Math.min(Math.max(0, xy[selected].x - 40), width - 80) }]}>
              {format(points[selected].value)}
            </Text>
          )}
          <View style={st.axis}>
            <Text style={st.axisText}>{points[0].label}</Text>
            {points.length > 1 && <Text style={st.axisText}>{points[points.length - 1].label}</Text>}
          </View>
        </>
      )}
    </View>
  )
}

const st = StyleSheet.create({
  guide: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: '#1a1a1a' },
  guideText: { position: 'absolute', right: 0, top: -14, color: C.faint, fontSize: 10 },
  line: { position: 'absolute', height: 2, backgroundColor: C.lime, opacity: 0.6, borderRadius: 1 },
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: C.bg, borderWidth: 2, borderColor: C.lime },
  dotOn: { backgroundColor: C.lime, transform: [{ scale: 1.4 }] },
  value: { position: 'absolute', width: 80, textAlign: 'center', color: C.lime, fontSize: 12, fontWeight: '700' },
  axis: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { color: C.muted, fontSize: 10 },
})
