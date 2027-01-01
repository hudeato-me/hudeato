import type { Card, QuizDirection } from '@hudeato/schema'
import { Image } from 'expo-image'
import { StyleSheet, View } from 'react-native'
import { apiBaseUrl } from '~/lib/api-base-url'
import { sessionCookie } from '~/lib/auth-client'
import { space } from '~/theme'
import { Icon } from '~/ui/Icon'
import { PhraseText } from '~/ui/PhraseText'
import { Text } from '~/ui/Text'

// 裏に出す意味の数。残りは「くわしく」で読む
const BACK_MEANINGS = 3
// 意味の合計がこれを超えたら、1つだけを小さめに出す
const DENSE_LENGTH = 80

export const frontText = (card: Card, direction: QuizDirection) =>
  direction === 'wordToMeaning' ? card.text : card.meanings[0]!.meaning

export const backText = (card: Card, direction: QuizDirection) =>
  direction === 'wordToMeaning' ? card.meanings[0]!.meaning : card.text

/** 表。問われるものを1つだけ大きく置く。 */
export function CardFront({
  card,
  direction,
  showHint,
}: {
  card: Card
  direction: QuizDirection
  showHint: boolean
}) {
  const isWord = direction === 'wordToMeaning'
  const text = frontText(card, direction)
  const length = [...text].length

  return (
    <View style={styles.face}>
      <View style={styles.center}>
        {isWord ? (
          <Text
            font="word"
            align="center"
            numberOfLines={8}
            style={length > 14 ? styles.wordLong : styles.word}
            maxFontSizeMultiplier={1.4}
          >
            {text}
          </Text>
        ) : (
          <PhraseText
            align="center"
            numberOfLines={8}
            style={length > 40 ? styles.meaningLong : styles.meaning}
            maxFontSizeMultiplier={1.4}
          >
            {text}
          </PhraseText>
        )}
      </View>
      {showHint && (
        <Text variant="caption" tone="muted" align="center">
          タップで裏返す・左右にはらって仕分ける
        </Text>
      )}
    </View>
  )
}

/**
 * 裏。墨の面に、答えと思い出す手がかり（写真・場所）を置く。
 * 言葉は必ず見えるようにし、意味は長いほど数と行を絞る（全部は「くわしく」で読む）。
 */
export function CardBack({ card, direction }: { card: Card; direction: QuizDirection }) {
  const isWordBack = direction === 'meaningToWord'
  const firstLength = [...card.meanings[0]!.meaning].length
  const totalLength = card.meanings.reduce((sum, meaning) => sum + [...meaning.meaning].length, 0)
  const isDense = totalLength > DENSE_LENGTH || firstLength > DENSE_LENGTH / 2
  const meanings = card.meanings.slice(0, isDense ? 1 : BACK_MEANINGS)
  const example = isDense ? '' : card.meanings[0]?.example?.trim()
  const cookie = sessionCookie()

  return (
    <View style={styles.face}>
      {card.imageKey && (
        <Image
          source={{
            uri: `${apiBaseUrl}/api/v1/upload/${card.imageKey}`,
            headers: cookie ? { cookie } : undefined,
            cacheKey: card.imageKey,
          }}
          contentFit="cover"
          accessibilityLabel="この言葉の写真"
          style={styles.image}
        />
      )}
      <View style={styles.answer}>
        {/* 余りがあれば中央に寄せ、足りなければ上から詰める */}
        <View style={styles.answerBody}>
          <Text
            font="word"
            tone="paper"
            align="center"
            numberOfLines={isWordBack ? 5 : 2}
            style={
              isWordBack
                ? [...card.text].length > 14
                  ? styles.wordLong
                  : styles.word
                : styles.backWord
            }
            maxFontSizeMultiplier={1.4}
          >
            {card.text}
          </Text>
          <View style={styles.meanings}>
            {meanings.map((meaning) => (
              <View key={meaning.id} style={styles.meaningRow}>
                {meaning.partOfSpeech && (
                  <Text variant="caption" style={styles.dim}>
                    {meaning.partOfSpeech}
                  </Text>
                )}
                <PhraseText
                  tone="paper"
                  align="center"
                  numberOfLines={isDense ? 6 : 3}
                  style={isWordBack || isDense ? styles.backMeaningSmall : styles.backMeaning}
                  maxFontSizeMultiplier={1.4}
                >
                  {meaning.meaning ?? ''}
                </PhraseText>
              </View>
            ))}
            {card.meanings.length > meanings.length && (
              <Text variant="caption" align="center" style={styles.dim}>
                ほか {card.meanings.length - meanings.length} 件
              </Text>
            )}
          </View>
          {example ? (
            <Text variant="label" align="center" numberOfLines={2} phrases style={[styles.dim, styles.example]}>
              {example}
            </Text>
          ) : null}
        </View>
      </View>
      {card.locationLabel && (
        <View style={styles.location}>
          <Icon name="map-pin" size={13} color={DIM} />
          <Text variant="caption" numberOfLines={1} style={[styles.dim, styles.locationText]}>
            {card.locationLabel}
          </Text>
        </View>
      )}
    </View>
  )
}

const DIM = 'rgba(252, 251, 248, 0.68)'

const styles = StyleSheet.create({
  face: { flex: 1, padding: space(6), gap: space(3) },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(4), overflow: 'hidden' },
  word: { fontSize: 42, lineHeight: 60 },
  wordLong: { fontSize: 27, lineHeight: 42 },
  meaning: { fontSize: 22, lineHeight: 35 },
  meaningLong: { fontSize: 17, lineHeight: 28 },
  answer: { flex: 1, overflow: 'hidden' },
  answerBody: { marginVertical: 'auto', alignItems: 'center', gap: space(4) },
  backWord: { fontSize: 20, lineHeight: 30, color: DIM },
  meanings: { alignSelf: 'stretch', gap: space(3) },
  meaningRow: { alignItems: 'center', gap: space(0.5) },
  backMeaning: { fontSize: 20, lineHeight: 32 },
  backMeaningSmall: { fontSize: 15, lineHeight: 24 },
  dim: { color: DIM },
  example: { fontWeight: '400' },
  image: { height: '32%', borderRadius: 12, backgroundColor: 'rgba(252, 251, 248, 0.1)' },
  location: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(1.5) },
  locationText: { flexShrink: 1 },
})
