// 続けた日の記録。1日を1つの墨の点にして、多く集めた日ほど濃くする。
// 集めていない日は、ごく小さく薄い点にして、集めた日と見分けられるようにする。
import { memo, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, G } from 'react-native-svg'
import { colors, space } from '~/theme'
import { Text } from '~/ui/Text'
import { dayKey } from './streak'

const WEEKS = 10
const LABEL_WIDTH = 20
const MAX_CELL = 30
const OPACITY = [0.18, 0.36, 0.52, 0.7, 0.9]
const EMPTY_RADIUS = 0.07

// 筆で打った点のように、位置と大きさを少しだけ揺らす（日ごとに固定）
const jitter = (seed: number) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453
  return value - Math.floor(value)
}

export const Footprints = memo(function Footprints({
  timestamps,
}: {
  timestamps: readonly number[]
}) {
  const [width, setWidth] = useState(0)
  const cell = Math.min(MAX_CELL, Math.floor((width - LABEL_WIDTH) / WEEKS))

  const { days, months, activeDays } = useMemo(() => {
    const counts = new Map<string, number>()
    for (const time of timestamps) {
      const key = dayKey(new Date(time))
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const max = Math.max(4, ...counts.values())

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    // 右端の列が今週。日曜始まり
    const start = new Date(today)
    start.setDate(today.getDate() - today.getDay() - (WEEKS - 1) * 7)

    const days = []
    const months: { column: number; label: string }[] = []
    for (let index = 0; index < WEEKS * 7; index += 1) {
      const date = new Date(start)
      date.setDate(start.getDate() + index)
      if (date > today) break
      const count = counts.get(dayKey(date)) ?? 0
      days.push({
        index,
        level: count ? Math.max(1, Math.ceil((count / max) * 4)) : 0,
        isToday: date.getTime() === today.getTime(),
      })
      const column = Math.floor(index / 7)
      if (index === 0 || date.getDate() === 1) {
        // 先頭の月の見出しが次の月と重なるときは、次の月を優先する
        if (months.at(-1) && column - months.at(-1)!.column < 2) months.pop()
        months.push({ column, label: `${date.getMonth() + 1}月` })
      }
    }
    return { days, months, activeDays: days.filter((day) => day.level > 0).length }
  }, [timestamps])

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={`直近${WEEKS}週間で、言葉にふれた日は${activeDays}日です`}
    >
      {cell > 0 && (
        <View style={styles.grid}>
          <View style={[styles.monthRow, { height: 18, marginLeft: LABEL_WIDTH }]}>
            {months.map((month) => (
              <Text
                key={`${month.column}-${month.label}`}
                variant="caption"
                tone="muted"
                maxFontSizeMultiplier={1}
                style={[styles.month, { left: month.column * cell }]}
              >
                {month.label}
              </Text>
            ))}
          </View>
          <View style={styles.body}>
            <View style={{ width: LABEL_WIDTH }}>
              {['', '月', '', '水', '', '金', ''].map((label, row) => (
                <View key={row} style={{ height: cell, justifyContent: 'center' }}>
                  <Text
                    variant="caption"
                    tone="muted"
                    maxFontSizeMultiplier={1}
                    style={styles.weekday}
                  >
                    {label}
                  </Text>
                </View>
              ))}
            </View>
            <Svg width={cell * WEEKS} height={cell * 7}>
              {days.map((day) => {
                const x = Math.floor(day.index / 7) * cell + cell / 2
                const y = (day.index % 7) * cell + cell / 2
                const radius =
                  cell * (day.level ? 0.26 + jitter(day.index + 3) * 0.08 : EMPTY_RADIUS)
                const dx = (jitter(day.index * 5 + 1) - 0.5) * cell * 0.08
                const dy = (jitter(day.index * 7 + 2) - 0.5) * cell * 0.08
                return (
                  <G key={day.index}>
                    <Circle
                      cx={x + dx}
                      cy={y + dy}
                      r={radius}
                      fill={colors.ink}
                      fillOpacity={OPACITY[day.level]}
                    />
                    {day.isToday && (
                      <Circle
                        cx={x}
                        cy={y}
                        r={cell * 0.44}
                        fill="none"
                        stroke={colors.accent}
                        strokeWidth={1.5}
                      />
                    )}
                  </G>
                )
              })}
            </Svg>
          </View>
        </View>
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  grid: { alignSelf: 'center', gap: space(1) },
  monthRow: { position: 'relative' },
  month: { position: 'absolute', top: 0, fontSize: 11, lineHeight: 16 },
  body: { flexDirection: 'row' },
  weekday: { fontSize: 11, lineHeight: 16 },
})
