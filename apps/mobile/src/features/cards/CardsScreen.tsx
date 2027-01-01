import type { Card, StudyScope } from '@hudeato/schema'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { speak, stopSpeaking } from '~/features/speech/speech'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { WordPeekSheet } from '~/features/words/WordPeekSheet'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_OUT, SPRING_UI } from '~/lib/motion'
import { updatePreferences, usePreferences } from '~/lib/preferences'
import { colors, CONTENT_MAX_WIDTH, radius, SCREEN_PADDING, space, TOUCH_TARGET } from '~/theme'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { ErrorState } from '~/ui/ErrorState'
import { Icon, type IconName } from '~/ui/Icon'
import { IconButton } from '~/ui/IconButton'
import { InkProgress } from '~/ui/Ink'
import { goBack, Screen } from '~/ui/Screen'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { CardsOptionsSheet } from './CardsOptionsSheet'
import { CardsResult } from './CardsResult'
import { frontText } from './CardFace'
import { SwipeCard, type SwipeCardHandle } from './SwipeCard'
import { useDeck } from './use-deck'

// 表に出てから読み上げるまで。次々に仕分けるときに鳴り続けないようにする
const SPEAK_DELAY_MS = 300
const STACK_SIZE = 3

export function CardsScreen() {
  const { selectedSet } = useWordSets()
  // 最初からやり直すたびに束を作り直す
  const [round, setRound] = useState<{ key: number; replay: Card[] | null }>({
    key: 0,
    replay: null,
  })
  const { preferences } = usePreferences()
  // 「今日の復習」から開いたときは、範囲の設定に関わらずすべてをめくる
  const params = useLocalSearchParams<{ review?: string }>()
  const [isReview, setReview] = useState(params.review === '1')
  const scope = isReview ? 'all' : preferences.cards.scope

  if (!selectedSet) {
    return (
      <Screen title="単語帳" leading="close">
        <WordSetGate>{null}</WordSetGate>
      </Screen>
    )
  }
  return (
    <Session
      key={`${selectedSet.id}-${scope}-${round.key}`}
      setId={selectedSet.id}
      scope={scope}
      onChooseScope={() => setReview(false)}
      replay={round.replay}
      onRestart={(replay) => setRound((current) => ({ key: current.key + 1, replay }))}
    />
  )
}

function Session({
  setId,
  scope,
  onChooseScope,
  replay,
  onRestart,
}: {
  setId: string
  scope: StudyScope
  onChooseScope: () => void
  replay: Card[] | null
  onRestart: (replay: Card[] | null) => void
}) {
  const { preferences, toggleSound } = usePreferences()
  const { direction } = preferences.cards
  const { deck, index, history, swipe, undo, refreshCard, retry, pageError, retryPage } = useDeck(
    setId,
    scope,
    replay,
  )
  const { width: screenWidth } = useWindowDimensions()
  const [stageWidth, setStageWidth] = useState(0)
  const [leaving, setLeaving] = useState<string[]>([])
  const [entering, setEntering] = useState<Record<string, 1 | -1>>({})
  const [peekId, setPeekId] = useState<string | null>(null)
  const [isOptionsOpen, setOptionsOpen] = useState(false)
  const committed = useRef(new Set<string>())
  const handles = useRef(new Map<string, SwipeCardHandle>())
  const editedId = useRef<string | null>(null)
  const head = useSharedValue(0)
  const lift = useSharedValue(0)

  const order = deck.status === 'ready' ? deck.order : []
  const cards = deck.status === 'ready' ? deck.cards : {}
  const positions = useMemo(
    () => new Map((deck.status === 'ready' ? deck.order : []).map((id, i) => [id, i])),
    [deck],
  )
  const total = order.length
  const currentId = order[index]
  const current = currentId ? cards[currentId] : undefined
  const isFinished = deck.status === 'ready' && total > 0 && index >= total && leaving.length === 0

  const commit = useCallback(
    (wordId: string, remembered: boolean) => {
      // 反映の前にもう一度はらっても、2回は数えない
      if (committed.current.has(wordId)) return
      committed.current.add(wordId)
      stopSpeaking()
      setLeaving((ids) => [...ids, wordId])
      setEntering((map) => {
        const next = { ...map }
        delete next[wordId]
        return next
      })
      swipe(wordId, remembered)
    },
    [swipe],
  )

  const gone = useCallback((wordId: string) => {
    setLeaving((ids) => ids.filter((id) => id !== wordId))
  }, [])

  const undoLast = useCallback(
    (instant = false) => {
      const last = undo()
      if (!last) return
      haptics.press()
      stopSpeaking()
      committed.current.delete(last.wordId)
      // まだ飛んでいる札は、その場所から引き返す。消えた後なら画面の外から戻る
      if (!leaving.includes(last.wordId) && !instant) {
        setEntering((map) => ({ ...map, [last.wordId]: last.remembered ? 1 : -1 }))
      }
      setLeaving((ids) => ids.filter((id) => id !== last.wordId))
      lift.value = 0
      head.value = instant ? index - 1 : withSpring(index - 1, SPRING_UI)
    },
    [undo, leaving, index, head, lift],
  )

  const fling = (remembered: boolean, instant?: boolean) => {
    if (currentId) handles.current.get(currentId)?.fling(remembered, instant)
  }
  const flip = (instant?: boolean) => {
    if (currentId) handles.current.get(currentId)?.flip(instant)
  }

  const openPeek = (wordId: string) => {
    editedId.current = wordId
    setPeekId(wordId)
  }
  // 「くわしく見る」で直してきた札は、新しい内容にする
  useFocusEffect(
    useCallback(() => {
      if (editedId.current) void refreshCard(editedId.current)
      editedId.current = null
    }, [refreshCard]),
  )

  const spokenText = current ? frontText(current, direction) : null
  useEffect(() => {
    if (!spokenText || !preferences.sound) return
    const timer = setTimeout(() => void speak(spokenText), SPEAK_DELAY_MS)
    return () => clearTimeout(timer)
  }, [currentId, spokenText, preferences.sound])
  useEffect(() => () => stopSpeaking(), [])

  const isCovered = peekId !== null || isOptionsOpen
  const keys = useRef({ fling, flip, undoLast })
  keys.current = { fling, flip, undoLast }
  useEffect(() => {
    if (Platform.OS !== 'web' || isCovered) return
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // ボタンに焦点があるときの Enter と Space は、そのボタンのもの。
      // 札そのものはキーを自分で受けないので、ここで裏返す
      const control = (event.target as HTMLElement | null)?.closest?.(
        '[role="button"], [role="switch"], [role="radio"]',
      )
      const onControl = !!control && control.getAttribute('data-testid') !== 'swipe-card'
      if (event.key === 'ArrowRight') keys.current.fling(true, true)
      else if (event.key === 'ArrowLeft') keys.current.fling(false, true)
      else if (event.key === 'z' || event.key === 'Backspace') keys.current.undoLast(true)
      else if ((event.key === ' ' || event.key === 'Enter') && !onControl) keys.current.flip(true)
      else if (event.key === 'Escape') goBack()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isCovered])

  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withTiming(total ? index / total : 0, {
      duration: DURATION.enter,
      easing: EASE_OUT,
    })
  }, [index, total, progress])

  const known = history.filter((entry) => entry.remembered).length
  const unknown = history.length - known
  const visibleIds = [
    ...new Set([...leaving, ...order.slice(index, index + STACK_SIZE)]),
  ].sort((a, b) => (positions.get(a) ?? 0) - (positions.get(b) ?? 0))
  const cardWidth = Math.min(stageWidth - SCREEN_PADDING * 2, 400)
  const isEmpty = deck.status === 'ready' && total === 0

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <IconButton label="単語帳を閉じる" icon="x" onPress={goBack} />
        <Text variant="label" tone="muted" align="center" style={styles.counter}>
          {deck.status === 'ready' && total > 0 ? `${Math.min(index + 1, total)} / ${total}` : ' '}
        </Text>
        <IconButton
          label={preferences.sound ? '音を消す' : '音を出す'}
          icon={preferences.sound ? 'volume-2' : 'volume-x'}
          color={preferences.sound ? colors.ink : colors.inkMuted}
          onPress={toggleSound}
        />
        <IconButton label="めくり方を変える" icon="sliders" onPress={() => setOptionsOpen(true)} />
      </View>
      <View style={styles.column}>
        <View style={styles.progress}>
          {total > 0 && (
            <InkProgress
              progress={progress}
              label="単語帳の進み具合"
              now={Math.min(index, total)}
              max={total}
            />
          )}
        </View>

        {deck.status === 'error' ? (
          <ErrorState
            title="カードを読み込めませんでした"
            description={
              deck.isOffline
                ? '通信できません。つながっているか確かめて、もう一度お試しください。'
                : undefined
            }
            onRetry={retry}
            style={styles.fill}
          />
        ) : isEmpty ? (
          scope === 'unmastered' ? (
            <EmptyState
              icon="check-circle"
              title="未習得の言葉はありません"
              description="ぜんぶ覚えています。すべての言葉をめくり直せます。"
              style={styles.fill}
              action={
                <Button
                  label="すべてめくる"
                  onPress={() => updatePreferences({ cards: { direction, scope: 'all' } })}
                />
              }
            />
          ) : (
            <EmptyState
              icon="layers"
              title="めくれる言葉がありません"
              description="意味の入った言葉を集めると、ここで単語帳になります。"
              style={styles.fill}
              action={
                <Button label="言葉を集める" icon="plus" onPress={() => router.push('/capture')} />
              }
            />
          )
        ) : isFinished ? (
          <CardsResult
            knownCount={known}
            unknownCards={history
              .filter((entry) => !entry.remembered)
              .map((entry) => cards[entry.wordId]!)}
            onReplay={() =>
              onRestart(
                history.filter((entry) => !entry.remembered).map((entry) => cards[entry.wordId]!),
              )
            }
            onRestart={() => onRestart(null)}
            onUndo={() => undoLast()}
            onClose={goBack}
            onPeek={openPeek}
          />
        ) : (
          <>
            <View
              style={styles.stage}
              onLayout={(event) => setStageWidth(event.nativeEvent.layout.width)}
            >
              {deck.status === 'loading' || stageWidth === 0 ? (
                <SkeletonRegion style={styles.deckSkeleton}>
                  <Skeleton height="100%" radius={radius.card + 6} />
                </SkeletonRegion>
              ) : (
                <View style={[styles.deck, { width: cardWidth }]}>
                  {visibleIds.map((id) => {
                    const card = cards[id]
                    if (!card) return null
                    const position = positions.get(id)!
                    return (
                      <SwipeCard
                        key={id}
                        ref={(handle) => {
                          if (handle) handles.current.set(id, handle)
                          else handles.current.delete(id)
                        }}
                        card={card}
                        direction={direction}
                        status={
                          leaving.includes(id) ? 'leaving' : position === index ? 'top' : 'under'
                        }
                        position={position}
                        head={head}
                        lift={lift}
                        width={cardWidth}
                        offscreen={screenWidth / 2 + cardWidth}
                        enterFrom={entering[id] ?? 0}
                        showHint={position === 0 && !replay}
                        onCommit={(remembered) => commit(id, remembered)}
                        onGone={() => gone(id)}
                        onFlip={(isBack, text) => {
                          if (isBack && preferences.sound) void speak(text)
                        }}
                      />
                    )
                  })}
                  {current === undefined && index < total && (
                    <View style={styles.pending}>
                      {pageError ? (
                        <ErrorState title="続きを読み込めませんでした" onRetry={retryPage} />
                      ) : (
                        <SkeletonRegion style={styles.fill}>
                          <Skeleton height="100%" radius={radius.card + 6} />
                        </SkeletonRegion>
                      )}
                    </View>
                  )}
                </View>
              )}
            </View>

            <View style={styles.footer}>
              <View style={styles.tools}>
                <Tool
                  icon="rotate-ccw"
                  label="1枚戻す"
                  disabled={history.length === 0}
                  onPress={() => undoLast()}
                />
                <Tool
                  icon="volume-2"
                  label="発音"
                  disabled={!current}
                  onPress={() => current && void speak(current.text, { explicit: true })}
                />
                <Tool
                  icon="info"
                  label="くわしく"
                  disabled={!current}
                  onPress={() => current && openPeek(current.wordId)}
                />
              </View>
              <View style={styles.answers}>
                <Answer label="まだ" count={unknown} disabled={!current} onPress={() => fling(false)} />
                <Answer
                  label="覚えた"
                  count={known}
                  primary
                  disabled={!current}
                  onPress={() => fling(true)}
                />
              </View>
            </View>
          </>
        )}
      </View>

      <WordPeekSheet setId={setId} wordId={peekId} onClose={() => setPeekId(null)} />
      <CardsOptionsSheet
        visible={isOptionsOpen}
        scope={scope}
        onChooseScope={onChooseScope}
        onClose={() => setOptionsOpen(false)}
      />
    </SafeAreaView>
  )
}

function Tool({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: IconName
  label: string
  disabled: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.tool, pressed && styles.toolPressed, disabled && styles.off]}
    >
      <Icon name={icon} size={18} color={colors.inkSoft} />
      <Text variant="caption" tone="muted" maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </Pressable>
  )
}

function Answer({
  label,
  count,
  primary,
  disabled,
  onPress,
}: {
  label: string
  count: number
  primary?: boolean
  disabled: boolean
  onPress: () => void
}) {
  return (
    <View style={styles.answer}>
      <Button
        label={`${label}  ${count}`}
        accessibilityLabel={`${label}。いま${count}枚`}
        variant={primary ? 'primary' : 'secondary'}
        icon={primary ? 'check' : 'rotate-cw'}
        size="lg"
        block
        silent
        disabled={disabled}
        onPress={onPress}
        style={styles.answerButton}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper, overflow: 'hidden' },
  column: { flex: 1, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  fill: { flex: 1, justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    minHeight: 52,
    paddingHorizontal: space(2.5),
  },
  // 左右のボタンの数が違っても、数字は中央に置く
  counter: { flex: 1, marginLeft: TOUCH_TARGET, fontVariant: ['tabular-nums'] },
  progress: { height: 3, marginHorizontal: SCREEN_PADDING },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: space(5) },
  deck: { flex: 1, width: '100%', maxHeight: 540, marginBottom: space(5) },
  deckSkeleton: { flex: 1, width: '88%', maxWidth: 400, maxHeight: 540 },
  pending: { ...StyleSheet.absoluteFillObject, justifyContent: 'center' },
  footer: { paddingHorizontal: SCREEN_PADDING, paddingBottom: space(2), gap: space(3) },
  tools: { flexDirection: 'row', justifyContent: 'center', gap: space(2) },
  tool: {
    minWidth: 88,
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1.5),
    paddingHorizontal: space(2),
    borderRadius: radius.pill,
  },
  toolPressed: { backgroundColor: colors.wash },
  off: { opacity: 0.35 },
  answers: { flexDirection: 'row', gap: space(3) },
  answer: { flex: 1 },
  // 文字を大きくしても、言葉と枚数が1行に収まるようにする
  answerButton: { paddingHorizontal: space(3) },
})
