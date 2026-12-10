import qrcode from 'qrcode-generator'
import { useMemo } from 'react'
import { View } from 'react-native'

/** QR code drawn with plain Views (no SVG in the app): dark runs in each row become one block. */
export function Qr({ value, size = 180, fg = '#080808', bg = '#f0ece4' }: { value: string; size?: number; fg?: string; bg?: string }) {
  const rows = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(value)
    qr.make()
    const n = qr.getModuleCount()
    const out: { runs: [number, number][] }[] = []
    for (let r = 0; r < n; r++) {
      const runs: [number, number][] = []
      for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue
        const last = runs[runs.length - 1]
        if (last && last[0] + last[1] === c) last[1]++
        else runs.push([c, 1])
      }
      out.push({ runs })
    }
    return { n, out }
  }, [value])

  const quiet = 2
  const cell = size / (rows.n + quiet * 2)
  return (
    <View accessibilityRole="image" accessibilityLabel="Kod QR" style={{ width: size, height: size, backgroundColor: bg, padding: cell * quiet }}>
      {rows.out.map((row, r) => (
        <View key={r} style={{ height: cell, flexDirection: 'row' }}>
          {row.runs.map(([c, len]) => (
            <View key={c} style={{ position: 'absolute', left: c * cell, width: len * cell + 0.5, height: cell + 0.5, backgroundColor: fg }} />
          ))}
        </View>
      ))}
    </View>
  )
}
