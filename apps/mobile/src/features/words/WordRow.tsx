import type { WordListItem } from '@hudeato/schema'
import { memo, useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { SPRING_PAPER } from '~/lib/motion'
import { colors, SCREEN_PADDING, space } from '~/theme'
import { Icon } from '~/ui/Icon'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'
import { isWriting } from './capture-store'
import { DraftLines } from './DraftLines'
import { InkText } from './InkText'
import { useLandingTarget } from './landing'
import { LandingInk } from './LandingInk'
import { useSwipedJustNow } from './SwipeableRow'
import { useWordCapture, useWordsStores } from './WordsProvider'

export const ROW_HEIGHT = 76

type WordRowProps = {
  word: Pick<WordListItem, 'id' | 'text' | 'isMastered' | 'completionStatus' | 'meanings'>
  /** 着地点として登録する画面の名前 */
  screen: string
  onOpen: (wordId: string) => void
  onDelete?: (wordId: string) => void
  inset?: number
}

/** 一覧の1行。言葉と、最初の意味を1行で。 */
export const WordRow = memo(function WordRow({
  word,
  screen,
  onOpen,
  onDelete,
  inset = SCREEN_PADDING,
}: WordRowProps) {
  const { landing } = useWordsStores()
  const { ref, isFlying, justLanded } = useLandingTarget(landing, screen, word.id)
  const first = word.meanings[0]
  const swipedJustNow = useSwipedJustNow()

  const settle = useSharedValue(1)
  useEffect(() => {
    if (!justLanded) return
    settle.value = 1.06
    settle.value = withSpring(1, SPRING_PAPER)
  }, [justLanded, settle])
  const settleStyle = useAnimatedStyle(() => ({ transform: [{ scale: settle.value }] }))

  return (
    <PressableScale
      pressedScale={0.99}
      onPress={() => {
        if (!swipedJustNow()) onOpen(word.id)
      }}
      accessibilityLabel={[word.text, first?.meaning, word.isMastered ? '覚えた' : null]
        .filter(Boolean)
        .join('、')}
      accessibilityActions={onDelete ? [{ name: 'delete', label: '削除' }] : undefined}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'delete') onDelete?.(word.id)
      }}
      style={[styles.row, { paddingHorizontal: inset }]}
    >
      <View style={styles.texts}>
        <Animated.View style={[styles.word, settleStyle]}>
          <LandingInk active={justLanded} />
          <View ref={ref} collapsable={false} style={isFlying && styles.flying}>
            <Text font="word" numberOfLines={1} style={styles.wordText}>
              {word.text}
            </Text>
          </View>
        </Animated.View>
        <RowMeaning word={word} />
      </View>
      {word.isMastered && <Icon name="check" size={18} color={colors.accent} />}
    </PressableScale>
  )
})

function RowMeaning({ word }: { word: WordRowProps['word'] }) {
  const capture = useWordCapture(word.id)
  const first = word.meanings[0]
  const live = capture?.meanings[0]?.meaning
  const writing = isWriting(capture)

  if (first?.meaning || live) {
    return (
      <View style={styles.meaning}>
        {first?.partOfSpeech ? (
          <Text variant="caption" tone="muted" style={styles.part}>
            {first.partOfSpeech}
          </Text>
        ) : null}
        <InkText
          key={writing ? 'writing' : 'written'}
          text={live ?? first?.meaning ?? ''}
          writing={writing}
          variant="caption"
          tone="muted"
          numberOfLines={1}
          style={styles.meaningText}
        />
      </View>
    )
  }
  if (writing || word.completionStatus === 'pending') {
    return <DraftLines widths={['64%']} lineHeight={20} />
  }
  return (
    <Text variant="caption" tone="muted">
      {word.completionStatus === 'failed' ? '意味を書けませんでした' : '意味はまだありません'}
    </Text>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    height: ROW_HEIGHT,
  },
  texts: { flex: 1, gap: space(0.5) },
  word: { alignSelf: 'flex-start', maxWidth: '100%', transformOrigin: 'left center' },
  flying: { opacity: 0 },
  wordText: { fontSize: 21, lineHeight: 30 },
  meaning: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  part: {
    paddingHorizontal: space(1.5),
    flexShrink: 0,
    borderRadius: 4,
    backgroundColor: colors.wash,
    fontSize: 11,
    lineHeight: 18,
  },
  meaningText: { flexShrink: 1 },
})
