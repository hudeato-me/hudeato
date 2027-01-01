// AI が書く表示。届いた分と見せる分を分け、筆先が進むように左から墨を乗せる。
import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, Text as Span, type StyleProp, type TextStyle } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { colors } from '~/theme'
import { phraseStyle, phrasing, spokenLabel } from '~/ui/phrasing'
import { Text, type TextProps } from '~/ui/Text'

// 1秒に進む字数。溜まった分が多いほど速く進むが、跳ねないように滑らかに変える
const MIN_SPEED = 30
const MAX_SPEED = 420
const SPEED_PER_BACKLOG = 5
/** 書き終わりが届いてから、追いつくまでの時間 */
const CATCH_UP_MS = 400

const INK = { ink: colors.ink, soft: colors.inkSoft, muted: colors.inkMuted } as const

type InkTextProps = Omit<TextProps, 'children' | 'tone' | 'style' | 'phrases'> & {
  /** 日本語を語の途中で折らない。数は Text の phrases と同じ */
  phrases?: boolean | number
  text: string
  /** 生成の途中。false で表示した文字は、最初から書き上がっている */
  writing: boolean
  /** 生成が終わり、最後の字まで乗ったら呼ぶ */
  onSettled?: () => void
  tone?: keyof typeof INK
  style?: StyleProp<TextStyle>
}

// 書いている文章は、行の長さをそろえ直さない（書き進むたびに折り返しが変わらないように）
const paragraphWrap =
  Platform.OS === 'web' ? ({ textWrap: 'pretty' } as unknown as TextStyle) : null

const commonPrefixLength = (before: string, after: string) => {
  const previous = Array.from(before)
  const next = Array.from(after)
  let index = 0
  while (index < previous.length && previous[index] === next[index]) index += 1
  return index
}

const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`

export function InkText({
  text,
  writing,
  onSettled,
  tone = 'ink',
  style,
  phrases = false,
  ...props
}: InkTextProps) {
  const reduceMotion = useReducedMotion()
  const characters = Array.from(text)
  const length = characters.length
  // 生成の途中で現れた（または書き換わった）文字だけを書いていく
  const [ink, setInk] = useState(() => ({
    isAnimated: writing && !reduceMotion,
    settled: text,
    from: 0,
  }))
  const { isAnimated, from } = ink
  const [shown, setShown] = useState(isAnimated ? 0 : length)
  // ここまでの字は濃くなった。続きが届いても薄く戻さない
  const [dried, setDried] = useState(isAnimated ? 0 : length)
  if (!isAnimated && text !== ink.settled) {
    // 書き直しでは、前の文と同じ書き出しは残して、違うところから書く
    if (writing && !reduceMotion) {
      const kept = commonPrefixLength(ink.settled, text)
      setInk({ ...ink, isAnimated: true, from: kept })
      setShown(kept)
      setDried(kept)
    } else {
      setInk({ ...ink, settled: text })
    }
  }
  const progress = useRef({ revealed: 0, speed: MIN_SPEED, doneAt: 0 })

  useEffect(() => {
    if (!isAnimated) return
    const state = progress.current
    state.revealed = Math.max(state.revealed, from)
    if (!writing && !state.doneAt) state.doneAt = Date.now()
    if (writing) state.doneAt = 0
    if (state.revealed >= length) return

    let frame = 0
    let previous: number | undefined
    const step = (time: number) => {
      const elapsed = previous === undefined ? 16 : Math.min(64, time - previous)
      previous = time
      const seconds = elapsed / 1000
      const backlog = length - state.revealed
      let target = Math.min(MAX_SPEED, MIN_SPEED + backlog * SPEED_PER_BACKLOG)
      if (state.doneAt) {
        const remaining = Math.max(0.016, (state.doneAt + CATCH_UP_MS - Date.now()) / 1000)
        target = Math.max(target, backlog / remaining)
      }
      state.speed += (target - state.speed) * Math.min(1, seconds * 10)
      state.revealed = Math.min(length, state.revealed + state.speed * seconds)
      setShown(Math.floor(state.revealed))
      if (state.revealed < length) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [isAnimated, writing, length, from])

  const count = isAnimated ? Math.min(Math.max(shown, from), length) : length
  const color = INK[tone]

  const isSettled = count >= length
  // 筆先の2字だけを薄くする
  const dry = Math.min(count, Math.max(dried, isSettled ? count : count - 2))
  if (dry > dried) setDried(dry)

  // 書いて見せる文は、途中で行を組み直さないように、句読点での改行を入れない
  const slice =
    phrases === false
      ? (start = 0, end?: number) => characters.slice(start, end).join('')
      : phrasing(text, typeof phrases === 'number' && !isAnimated ? phrases : undefined)

  const isFinished = isSettled && !writing
  useEffect(() => {
    if (isFinished) onSettled?.()
  }, [isFinished, onSettled])

  // 全文を常に組んでおく（見せていない字は透明）。書き進んでも行送りや高さが動かない
  return (
    <Text
      {...props}
      tone={tone}
      style={[!props.numberOfLines && paragraphWrap, phrases !== false && phraseStyle, style]}
      accessibilityLabel={isSettled ? (phrases === false ? undefined : spokenLabel(text)) : text}
    >
      {isSettled ? (
        slice()
      ) : (
        <>
          {slice(0, dry)}
          {/* 中の区切りは色だけを変える（組み方は外の Text のまま） */}
          <Span style={{ color: withAlpha(color, 0.7) }}>{slice(dry, Math.max(dry, count - 1))}</Span>
          <Span style={{ color: withAlpha(color, 0.35) }}>{slice(Math.max(dry, count - 1), count)}</Span>
          <Span style={styles.unwritten}>{slice(count)}</Span>
        </>
      )}
    </Text>
  )
}

const styles = StyleSheet.create({ unwritten: { color: 'transparent' } })
