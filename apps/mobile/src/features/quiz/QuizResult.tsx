import type { QuizDirection, QuizSessionItem } from '@hudeato/schema'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { WordPeekSheet } from '~/features/words/WordPeekSheet'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_BRUSH } from '~/lib/motion'
import { colors, CONTENT_MAX_WIDTH, radius, SCREEN_PADDING, space } from '~/theme'
import { Icon } from '~/ui/Icon'
import { IconButton } from '~/ui/IconButton'
import { InkReveal, Underline } from '~/ui/Ink'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'
import { Mark } from './Mark'

/** 結果の一覧。終えた直後と、過去の結果の見返しで使う。 */
export function QuizResult({
  setId,
  items,
  direction,
  title,
  onClose,
  footer,
}: {
  setId: string
  items: QuizSessionItem[]
  direction: QuizDirection
  title: string
  onClose: () => void
  footer: React.ReactNode
}) {
  const [peekWordId, setPeekWordId] = useState<string | null>(null)
  const correctCount = items.filter((item) => item.correct).length
  const isPerfect = items.length > 0 && correctCount === items.length
  const isWordPrompt = direction === 'wordToMeaning'

  const stroke = useSharedValue(0)
  useEffect(() => {
    stroke.value = withDelay(
      120,
      withTiming(1, { duration: DURATION.stroke, easing: EASE_BRUSH }),
    )
  }, [stroke])

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.column}>
        <View style={styles.header}>
          <IconButton label="閉じる" icon="x" onPress={onClose} />
          <Text variant="label" tone="muted">
            {title}
          </Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel={`${items.length}問中${correctCount}問正解${isPerfect ? '、全問正解' : ''}`}
            style={styles.score}
          >
            <View style={styles.tally}>
              <View style={styles.numbers}>
                <Text style={styles.big} maxFontSizeMultiplier={1.2}>
                  {correctCount}
                </Text>
                <Text variant="title" tone="muted" style={styles.total} maxFontSizeMultiplier={1.2}>
                  / {items.length}
                </Text>
              </View>
              <InkReveal progress={stroke} style={styles.stroke}>
                <Underline color={isPerfect ? colors.success : colors.ink} height={14} />
              </InkReveal>
            </View>
            <Text variant="label" tone={isPerfect ? 'success' : 'muted'}>
              {isPerfect
                ? '全問正解'
                : `正答率 ${items.length ? Math.round((correctCount / items.length) * 100) : 0}%`}
            </Text>
          </View>

          <View style={styles.list}>
            {items.map((item, index) => (
              <PressableScale
                key={`${item.wordId}-${item.meaningId}`}
                pressedScale={0.99}
                accessibilityLabel={`${item.prompt}、${item.correct ? '正解' : '不正解'}`}
                accessibilityHint="解説を開きます"
                onPress={() => {
                  haptics.press()
                  setPeekWordId(item.wordId)
                }}
                style={[styles.row, index < items.length - 1 && styles.divider]}
              >
                <Mark correct={item.correct} />
                <View style={styles.texts}>
                  <Text
                    font={isWordPrompt ? 'word' : 'ui'}
                    numberOfLines={2}
                    style={isWordPrompt ? styles.prompt : undefined}
                  >
                    {item.prompt}
                  </Text>
                  {item.correct ? (
                    <Answer text={item.correctText} isWord={!isWordPrompt} />
                  ) : (
                    <>
                      <Answer
                        label="あなた"
                        text={item.selectedText ?? (item.skipped ? 'わからない' : '時間切れ')}
                        isWord={!isWordPrompt && item.selectedText !== null}
                      />
                      <Answer label="正解" text={item.correctText} isWord={!isWordPrompt} correct />
                    </>
                  )}
                </View>
                <Icon name="chevron-right" size={18} color={colors.inkFaint} />
              </PressableScale>
            ))}
          </View>
        </ScrollView>

        <View style={styles.footer}>{footer}</View>
      </View>

      <WordPeekSheet setId={setId} wordId={peekWordId} onClose={() => setPeekWordId(null)} />
    </SafeAreaView>
  )
}

function Answer({
  label,
  text,
  isWord,
  correct,
}: {
  label?: string
  text: string
  isWord: boolean
  correct?: boolean
}) {
  return (
    <View style={styles.answer}>
      {label && (
        <Text variant="caption" tone={correct ? 'success' : 'muted'} style={styles.answerLabel}>
          {label}
        </Text>
      )}
      <Text
        variant="caption"
        tone={correct ? 'success' : 'muted'}
        font={isWord ? 'word' : 'ui'}
        numberOfLines={2}
        style={styles.answerText}
      >
        {text}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  column: { flex: 1, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space(2.5),
    minHeight: 52,
  },
  headerSpacer: { width: 44 },
  content: { paddingHorizontal: SCREEN_PADDING, paddingBottom: space(4), gap: space(6) },
  score: { alignItems: 'center', gap: space(2), paddingTop: space(4) },
  // 線は数字より少し広く、数字の中心にそろえる
  tally: { alignItems: 'center', width: 168 },
  numbers: { flexDirection: 'row', alignItems: 'baseline', gap: space(2) },
  big: { fontSize: 64, lineHeight: 76, fontWeight: '500', fontVariant: ['tabular-nums'] },
  total: { fontVariant: ['tabular-nums'] },
  stroke: { alignSelf: 'stretch', height: 14, marginTop: -space(1) },
  list: {
    backgroundColor: colors.paperRaised,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingHorizontal: space(4),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3.5) },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  texts: { flex: 1, gap: space(0.5) },
  prompt: { fontSize: 18, lineHeight: 28 },
  answer: { flexDirection: 'row', gap: space(2) },
  answerLabel: { width: 40 },
  answerText: { flex: 1 },
  footer: { paddingHorizontal: SCREEN_PADDING, paddingTop: space(3), paddingBottom: space(2), gap: space(2) },
})
