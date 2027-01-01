import { router } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  clamp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { useWordTexts } from '~/features/study/queries'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { WordPeekSheet } from '~/features/words/WordPeekSheet'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_OUT, SPRING_SURFACE } from '~/lib/motion'
import { colors, CONTENT_MAX_WIDTH, radius, SCREEN_PADDING, space, TOUCH_TARGET } from '~/theme'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { ErrorState } from '~/ui/ErrorState'
import { IconButton } from '~/ui/IconButton'
import { goBack, ScreenHeader } from '~/ui/Screen'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { placeWord, toPages } from './layout'

type Word = { id: string; text: string; isMastered: boolean }

// 離した速さを、この秒数ぶん先の位置として数える
const PROJECTION_SECONDS = 0.2
// 端のページをさらに引いたときの抵抗
const EDGE_RESISTANCE = 0.25
// 言葉を紙に置いていく間隔
const PLACE_STAGGER_MS = 55

// 言葉を置く動きは、起動してから最初に開いたときだけ見せる
let hasPlacedWords = false

export function BrowseScreen() {
  const { selectedSet } = useWordSets()
  if (!selectedSet) {
    return (
      <SafeAreaView style={styles.screen}>
        <ScreenHeader title="眺める" leading="back" />
        <WordSetGate>{null}</WordSetGate>
      </SafeAreaView>
    )
  }
  return <Book key={selectedSet.id} setId={selectedSet.id} setName={selectedSet.name} />
}

function Book({ setId, setName }: { setId: string; setName: string }) {
  const { data, isError, refetch, isRefetching } = useWordTexts(setId)
  const pages = useMemo(() => toPages<Word>(data ?? []), [data])
  const [peekId, setPeekId] = useState<string | null>(null)

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader
        leading="back"
        actions={
          <Text variant="label" tone="muted" numberOfLines={1} style={styles.setName}>
            {setName}
          </Text>
        }
      />
      {data && pages.length > 0 ? (
        <Pages pages={pages} isCovered={peekId !== null} onSelect={setPeekId} />
      ) : data ? (
        <EmptyState
          icon="book-open"
          title="まだ言葉がありません"
          description="集めた言葉が、ここに並びます。"
          style={styles.fill}
          action={
            <Button label="言葉を集める" icon="plus" onPress={() => router.push('/capture')} />
          }
        />
      ) : isError ? (
        <ErrorState
          title="言葉を読み込めませんでした"
          onRetry={() => void refetch()}
          isRetrying={isRefetching}
          style={styles.fill}
        />
      ) : (
        <View style={styles.area}>
          <SkeletonRegion style={[styles.page, styles.skeleton]}>
            {['45%', '30%', '55%', '38%', '48%'].map((width, index) => (
              <Skeleton
                key={index}
                width={width as `${number}%`}
                height={30}
                style={{ alignSelf: index % 2 ? 'flex-end' : 'flex-start' }}
              />
            ))}
          </SkeletonRegion>
        </View>
      )}
      <WordPeekSheet setId={setId} wordId={peekId} onClose={() => setPeekId(null)} />
    </SafeAreaView>
  )
}

function Pages({
  pages,
  isCovered,
  onSelect,
}: {
  pages: Word[][]
  isCovered: boolean
  onSelect: (id: string) => void
}) {
  const [current, setCurrent] = useState(0)
  const [width, setWidth] = useState(0)
  const [shouldPlace] = useState(() => !hasPlacedWords)
  const turn = useSharedValue(0)
  const start = useSharedValue(0)
  const last = pages.length - 1
  const page = Math.min(current, last)

  useEffect(() => {
    hasPlacedWords = true
  }, [])

  const settle = useCallback((next: number) => {
    setCurrent((previous) => {
      if (previous !== next) haptics.selection()
      return next
    })
  }, [])

  const goTo = useCallback(
    (next: number, instant = false) => {
      const target = Math.max(0, Math.min(last, next))
      turn.value = instant ? target : withSpring(target, SPRING_SURFACE)
      settle(target)
    },
    [last, settle, turn],
  )

  const keys = useRef({ goTo, page })
  keys.current = { goTo, page }
  useEffect(() => {
    if (Platform.OS !== 'web' || isCovered) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') keys.current.goTo(keys.current.page + 1, true)
      else if (event.key === 'ArrowLeft') keys.current.goTo(keys.current.page - 1, true)
      else if (event.key === 'Escape') goBack()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isCovered])

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-14, 14])
    .onStart(() => {
      start.value = turn.value
    })
    .onUpdate((event) => {
      // めくっている途中で掴んだら、その角度から続ける
      const raw = start.value - event.translationX / width
      turn.value =
        raw < 0
          ? raw * EDGE_RESISTANCE
          : raw > last
            ? last + (raw - last) * EDGE_RESISTANCE
            : raw
    })
    .onEnd((event) => {
      const velocity = -event.velocityX / width
      const from = Math.round(start.value)
      const projected = Math.round(turn.value + velocity * PROJECTION_SECONDS)
      // 1回の指の動きでは、1ページだけめくる
      const target = Math.max(0, Math.min(last, clamp(projected, from - 1, from + 1)))
      turn.value = withSpring(target, { ...SPRING_SURFACE, velocity })
      scheduleOnRN(settle, target)
    })

  const rendered = [page - 2, page - 1, page, page + 1, page + 2].filter(
    (index) => index >= 0 && index <= last,
  )

  return (
    <>
      <GestureDetector gesture={pan}>
        <View
          style={styles.area}
          collapsable={false}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        >
          {width > 0 &&
            rendered.map((index) => (
              <Page
                key={index}
                index={index}
                turn={turn}
                width={width - SCREEN_PADDING * 2}
                isCurrent={index === page}
              >
                {pages[index]!.map((word, row) => (
                  <PlacedWord
                    key={word.id}
                    word={word}
                    row={row}
                    delay={shouldPlace && index === 0 ? row * PLACE_STAGGER_MS : null}
                    onPress={() => {
                      haptics.press()
                      onSelect(word.id)
                    }}
                  />
                ))}
              </Page>
            ))}
        </View>
      </GestureDetector>
      <View style={styles.pager}>
        <IconButton
          label="前のページ"
          icon="chevron-left"
          filled
          disabled={page === 0}
          style={page === 0 && styles.off}
          onPress={() => goTo(page - 1)}
        />
        <Text variant="label" tone="muted" style={styles.number} accessibilityLiveRegion="polite">
          {page + 1} / {pages.length}
        </Text>
        <IconButton
          label="次のページ"
          icon="chevron-right"
          filled
          disabled={page === last}
          style={page === last && styles.off}
          onPress={() => goTo(page + 1)}
        />
      </View>
    </>
  )
}

/** 本の1ページ。左の綴じ目を軸に立ち上がって去る。 */
function Page({
  index,
  turn,
  width,
  isCurrent,
  children,
}: {
  index: number
  turn: SharedValue<number>
  width: number
  isCurrent: boolean
  children: React.ReactNode
}) {
  const reduceMotion = useReducedMotion()

  const style = useAnimatedStyle(() => {
    // 0 なら開いている面、1 ならめくり終えて見えない
    const turned = clamp(turn.value - index, 0, 1)
    if (reduceMotion) return { opacity: 1 - turned, transform: [] }
    return {
      // 真横を向く手前で消して、綴じ目に細い端を残さない
      opacity: clamp((1 - turned) / 0.18, 0, 1),
      transform: [
        { perspective: 2400 },
        { translateX: -width / 2 },
        { rotateY: `${-turned * 90}deg` },
        { translateX: width / 2 },
      ],
    }
  }, [width, reduceMotion])

  const shadeStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0 : clamp(turn.value - index, 0, 1) * 0.14,
  }))

  return (
    <Animated.View
      pointerEvents={isCurrent ? 'auto' : 'none'}
      aria-hidden={!isCurrent}
      accessibilityElementsHidden={!isCurrent}
      importantForAccessibility={isCurrent ? 'auto' : 'no-hide-descendants'}
      // 前のページほど上に重なる
      style={[styles.sheet, { width, zIndex: 10000 - index }]}
    >
      <Animated.View style={[styles.page, style]}>
        {children}
        <Animated.View style={[styles.shade, shadeStyle]} />
      </Animated.View>
    </Animated.View>
  )
}

function PlacedWord({
  word,
  row,
  delay,
  onPress,
}: {
  word: Word
  row: number
  /** null なら、置く動きをしない */
  delay: number | null
  onPress: () => void
}) {
  const reduceMotion = useReducedMotion()
  const placed = useSharedValue(delay === null || reduceMotion ? 1 : 0)
  const { align, inset, size } = placeWord(word.id, word.text, row)

  useEffect(() => {
    if (placed.value === 1) return
    placed.value = withDelay(
      delay ?? 0,
      withTiming(1, { duration: DURATION.sink, easing: EASE_OUT }),
    )
  }, [delay, placed])

  const style = useAnimatedStyle(() => ({
    opacity: placed.value,
    transform: [{ scale: 1.05 - placed.value * 0.05 }],
  }))

  return (
    <Animated.View
      style={[
        styles.slot,
        { alignItems: align },
        align === 'flex-start' && { paddingLeft: `${inset}%` },
        align === 'flex-end' && { paddingRight: `${inset}%` },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={word.isMastered ? `${word.text}、覚えた言葉` : word.text}
        accessibilityHint="中身を開きます"
        onPress={onPress}
        style={({ pressed }) => [styles.word, pressed && styles.wordPressed]}
      >
        <Text
          font="word"
          numberOfLines={2}
          align={align === 'center' ? 'center' : align === 'flex-end' ? 'right' : 'left'}
          style={{ fontSize: size, lineHeight: Math.round(size * 1.5) }}
          maxFontSizeMultiplier={1.3}
        >
          {word.text}
        </Text>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper, overflow: 'hidden' },
  fill: { flex: 1, justifyContent: 'center' },
  setName: { maxWidth: '70%', marginRight: space(1) },
  area: {
    flex: 1,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    userSelect: 'none',
  },
  sheet: { position: 'absolute', top: space(1), bottom: space(2), left: SCREEN_PADDING },
  page: {
    flex: 1,
    justifyContent: 'space-evenly',
    paddingHorizontal: space(5),
    paddingVertical: space(4),
    borderRadius: radius.card,
    backgroundColor: colors.paperRaised,
    borderWidth: 1,
    borderColor: colors.line,
    boxShadow: '0px 2px 14px rgba(29, 28, 26, 0.06)',
    overflow: 'hidden',
  },
  skeleton: { marginHorizontal: SCREEN_PADDING, marginBottom: space(2) },
  shade: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.ink, pointerEvents: 'none' },
  slot: { alignSelf: 'stretch' },
  word: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: space(2),
    borderRadius: radius.control,
    maxWidth: '100%',
  },
  wordPressed: { backgroundColor: colors.wash },
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(6),
    paddingBottom: space(2),
  },
  number: { minWidth: 72, textAlign: 'center', fontVariant: ['tabular-nums'] },
  off: { opacity: 0.3 },
})
