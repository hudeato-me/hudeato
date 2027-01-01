// 今日やること。復習の日が来た言葉を大きな数で出し、まだ解いていない言葉は分けて書く。
// どちらかがあれば1回で始められ、無ければ次にできることを出す。
import type { StudySummaryResponse } from '@hudeato/schema'
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, shadow, space } from '~/theme'
import { Button } from '~/ui/Button'
import { Underline } from '~/ui/Ink'
import { Text } from '~/ui/Text'

/** 4択クイズを作れる言葉の数 */
const QUIZ_MIN_WORDS = 4

const formatToday = () => {
  const today = new Date()
  return `${today.getMonth() + 1}月${today.getDate()}日(${'日月火水木金土'[today.getDay()]})`
}

// 復習の日が来た言葉が、設定した範囲から漏れないように、すべてを範囲にして始める
const start = (pathname: '/cards' | '/quiz') => {
  haptics.press()
  router.push({ pathname, params: { review: '1' } })
}

// 見出しの下の一筆
const Brush = () => (
  <View style={styles.brush}>
    <Underline />
  </View>
)

export function TodayCard({
  setName,
  summary,
  footer,
}: {
  setName: string
  summary: StudySummaryResponse
  footer?: React.ReactNode
}) {
  const { dueWords, newWords, totalWords } = summary
  const canQuiz = totalWords >= QUIZ_MIN_WORDS

  const actions = (primary: string) => (
    <View style={styles.actions}>
      <Button label={primary} block silent onPress={() => start('/cards')} />
      {canQuiz && (
        <Button
          label="4択クイズ"
          variant="secondary"
          block
          silent
          onPress={() => start('/quiz')}
        />
      )}
    </View>
  )

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text variant="caption" tone="muted">
          {formatToday()}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1} style={styles.set}>
          {setName}
        </Text>
      </View>

      {dueWords > 0 ? (
        <>
          <View
            style={styles.due}
            accessible
            accessibilityLabel={`${dueWords}語が復習の日を迎えました`}
          >
            <Text variant="display" maxFontSizeMultiplier={1.2} style={styles.number}>
              {dueWords}
            </Text>
            <Text variant="label" tone="muted" style={styles.unit}>
              語が復習の日を迎えました
            </Text>
          </View>
          <Brush />
          {newWords > 0 && (
            <Text variant="caption" tone="muted">
              はじめて解く {newWords}語
            </Text>
          )}
          {actions('単語帳で復習する')}
        </>
      ) : newWords > 0 ? (
        <>
          <Text variant="heading" style={styles.headline}>
            はじめて解く言葉が、{newWords}語あります
          </Text>
          <Brush />
          {actions('単語帳でめくる')}
        </>
      ) : totalWords > 0 ? (
        <>
          <Text variant="heading" style={styles.headline}>
            今日の復習は終わっています
          </Text>
          <Text variant="caption" tone="muted">
            新しい言葉を集めるか、集めた言葉をめくってみましょう。
          </Text>
          <View style={styles.actions}>
            <Button label="言葉を集める" icon="plus" block onPress={() => router.push('/capture')} />
            <Button
              label="単語帳をめくる"
              variant="secondary"
              block
              silent
              onPress={() => start('/cards')}
            />
          </View>
        </>
      ) : (
        <Text variant="label" tone="soft" style={styles.headline}>
          言葉の意味が書けると、ここで復習できます。
        </Text>
      )}

      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    padding: space(5),
    gap: space(1),
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paperRaised,
    boxShadow: shadow.paper,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: space(3) },
  set: { flexShrink: 1 },
  due: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: space(2) },
  number: { fontSize: 52, lineHeight: 60, fontVariant: ['tabular-nums'] },
  unit: { paddingBottom: space(2) },
  headline: { marginTop: space(2) },
  brush: { width: 96 },
  actions: { gap: space(2), marginTop: space(3) },
  footer: {
    marginTop: space(3),
    paddingTop: space(3),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
})
