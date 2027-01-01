import type { Card } from '@hudeato/schema'
import { useEffect } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_BRUSH } from '~/lib/motion'
import { colors, radius, SCREEN_PADDING, space } from '~/theme'
import { Button } from '~/ui/Button'
import { Icon } from '~/ui/Icon'
import { InkReveal, Underline } from '~/ui/Ink'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'

/** めくり終えた後。まだの言葉を見返して、そのままもう一度めくれる。 */
export function CardsResult({
  knownCount,
  unknownCards,
  onReplay,
  onRestart,
  onUndo,
  onClose,
  onPeek,
}: {
  knownCount: number
  unknownCards: Card[]
  onReplay: () => void
  onRestart: () => void
  onUndo: () => void
  onClose: () => void
  onPeek: (wordId: string) => void
}) {
  const unknownCount = unknownCards.length
  const stroke = useSharedValue(0)
  useEffect(() => {
    haptics.success()
    stroke.value = withDelay(80, withTiming(1, { duration: DURATION.stroke, easing: EASE_BRUSH }))
  }, [stroke])

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.heading}>
          <View style={styles.title}>
            <Text variant="title">めくり終えました</Text>
            <InkReveal progress={stroke} style={styles.stroke}>
              <Underline height={12} />
            </InkReveal>
          </View>
        </View>
        <View
          accessible
          accessibilityLabel={`覚えた ${knownCount}、まだ ${unknownCount}`}
          style={styles.counts}
        >
          <Count label="覚えた" value={knownCount} tone="success" />
          <View style={styles.separator} />
          <Count label="まだ" value={unknownCount} tone="ink" />
        </View>

        {unknownCount > 0 && (
          <View style={styles.section}>
            <Text variant="label" tone="muted" accessibilityRole="header">
              まだの言葉
            </Text>
            <View style={styles.list}>
              {unknownCards.map((card, index) => (
                <PressableScale
                  key={card.wordId}
                  pressedScale={0.99}
                  accessibilityLabel={`${card.text}、${card.meanings[0]!.meaning}`}
                  accessibilityHint="中身を開きます"
                  onPress={() => {
                    haptics.press()
                    onPeek(card.wordId)
                  }}
                  style={[styles.row, index < unknownCount - 1 && styles.divider]}
                >
                  <View style={styles.texts}>
                    <Text font="word" numberOfLines={1} style={styles.word}>
                      {card.text}
                    </Text>
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {card.meanings[0]!.meaning}
                    </Text>
                  </View>
                  <Icon name="chevron-right" size={18} color={colors.inkFaint} />
                </PressableScale>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Button
          label={unknownCount > 0 ? `まだの${unknownCount}語をもう一度` : 'もう一度めくる'}
          size="lg"
          block
          onPress={unknownCount > 0 ? onReplay : onRestart}
        />
        <View style={styles.secondary}>
          <Button label="1枚戻す" icon="rotate-ccw" variant="ghost" onPress={onUndo} />
          <Button label="閉じる" variant="ghost" onPress={onClose} />
        </View>
      </View>
    </View>
  )
}

function Count({ label, value, tone }: { label: string; value: number; tone: 'success' | 'ink' }) {
  return (
    <View style={styles.count}>
      <Text style={styles.number} tone={tone} maxFontSizeMultiplier={1.2}>
        {value}
      </Text>
      <Text variant="label" tone="muted">
        {label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: SCREEN_PADDING, paddingBottom: space(4), gap: space(6) },
  heading: { alignItems: 'center', paddingTop: space(6) },
  title: { alignItems: 'center', width: 240 },
  stroke: { alignSelf: 'stretch' },
  counts: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(8) },
  count: { alignItems: 'center', minWidth: 88 },
  number: { fontSize: 48, lineHeight: 60, fontWeight: '500', fontVariant: ['tabular-nums'] },
  separator: { width: StyleSheet.hairlineWidth, height: 48, backgroundColor: colors.lineStrong },
  section: { gap: space(2) },
  list: {
    backgroundColor: colors.paperRaised,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingHorizontal: space(4),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  texts: { flex: 1 },
  word: { fontSize: 18, lineHeight: 28 },
  footer: { paddingHorizontal: SCREEN_PADDING, paddingTop: space(3), paddingBottom: space(2), gap: space(1) },
  secondary: { flexDirection: 'row', justifyContent: 'center', gap: space(4) },
})
