import { WORD_FIELDS, WordFieldKeySchema, type WordMeaningDetail } from '@hudeato/schema'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { SpeakButton } from '~/features/speech/SpeakButton'
import { apiBaseUrl } from '~/lib/api-base-url'
import { errorStatus } from '~/lib/api-client'
import { sessionCookie } from '~/lib/auth-client'
import { colors, radius, space } from '~/theme'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { ErrorState } from '~/ui/ErrorState'
import { Icon } from '~/ui/Icon'
import { PhraseText } from '~/ui/PhraseText'
import { Sheet } from '~/ui/Sheet'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { meaningText } from './meaning-text'
import { useWordPeek } from './peek-queries'
import { SourceView } from './SourceView'

const FIELDS = WordFieldKeySchema.options.filter((key) => key !== 'meaning')

/** 言葉の中身をその場でのぞくシート。wordId が null の間は閉じている。 */
export function WordPeekSheet({
  setId,
  wordId,
  onClose,
}: {
  setId: string
  wordId: string | null
  onClose: () => void
}) {
  // 閉じる動きの間も中身を残す
  const [shownId, setShownId] = useState(wordId)
  if (wordId && wordId !== shownId) setShownId(wordId)

  const { data, isError, error, refetch, isRefetching } = useWordPeek(setId, shownId)

  return (
    <Sheet
      visible={wordId !== null}
      onClose={onClose}
      title="言葉"
      footer={
        data && (
          <Button
            label="くわしく見る"
            variant="secondary"
            block
            onPress={() => {
              onClose()
              router.push({ pathname: '/word/[id]', params: { id: data.wordId } })
            }}
          />
        )
      }
    >
      {data ? (
        <>
          <View style={styles.head}>
            <Text
              font="word"
              accessibilityRole="header"
              style={[styles.word, [...data.text].length > 16 && styles.wordLong]}
            >
              {data.text}
            </Text>
            <SpeakButton text={data.text} filled />
          </View>
          {data.locationLabel && (
            <View style={styles.location}>
              <Icon name="map-pin" size={14} color={colors.inkMuted} />
              <Text variant="caption" tone="muted" style={styles.flex}>
                {data.locationLabel}
              </Text>
            </View>
          )}
          {data.imageKey && <WordImage imageKey={data.imageKey} />}
          {data.meanings.map((meaning, index) => (
            <Meaning
              key={meaning.id}
              meaning={meaning}
              number={data.meanings.length > 1 ? index + 1 : null}
            />
          ))}
        </>
      ) : isError ? (
        errorStatus(error) === 404 ? (
          <EmptyState
            icon="search"
            title="この言葉は見つかりません"
            description="削除されたかもしれません。"
            action={<Button label="閉じる" variant="secondary" onPress={onClose} />}
          />
        ) : (
          <ErrorState
            title="言葉を読み込めませんでした"
            onRetry={() => void refetch()}
            isRetrying={isRefetching}
          />
        )
      ) : (
        <SkeletonRegion style={styles.skeleton}>
          <Skeleton width="55%" height={36} />
          <Skeleton width="90%" height={18} />
          <Skeleton width="75%" height={18} />
          <Skeleton height={96} radius={radius.control} />
        </SkeletonRegion>
      )}
    </Sheet>
  )
}

function WordImage({ imageKey }: { imageKey: string }) {
  const [isBroken, setBroken] = useState(false)
  const cookie = sessionCookie()
  if (isBroken) return null
  return (
    <Image
      source={{
        uri: `${apiBaseUrl}/api/v1/upload/${imageKey}`,
        headers: cookie ? { cookie } : undefined,
        cacheKey: imageKey,
      }}
      accessibilityLabel="この言葉の写真"
      contentFit="cover"
      transition={120}
      onError={() => setBroken(true)}
      style={styles.image}
    />
  )
}

function Meaning({ meaning, number }: { meaning: WordMeaningDetail; number: number | null }) {
  return (
    <View style={styles.meaning}>
      {number !== null && (
        <Text variant="caption" tone="muted">
          意味 {number}
        </Text>
      )}
      {meaningText(meaning.meaning) ? (
        <PhraseText style={styles.meaningText}>{meaning.meaning ?? ''}</PhraseText>
      ) : (
        <Text variant="label" tone="muted">
          意味はまだありません
        </Text>
      )}
      {FIELDS.map((field) => {
        const value = meaning[field]?.trim()
        if (!value) return null
        return (
          <View key={field} style={styles.field}>
            <Text variant="caption" tone="muted" style={styles.fieldLabel}>
              {WORD_FIELDS[field].label}
            </Text>
            {field === 'source' ? (
              <View style={styles.fieldValue}>
                <SourceView value={value} />
              </View>
            ) : (
              <Text variant="label" tone="soft" style={styles.fieldValue}>
                {value}
              </Text>
            )}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  word: { flex: 1, fontSize: 32, lineHeight: 46 },
  wordLong: { fontSize: 22, lineHeight: 34 },
  location: { flexDirection: 'row', alignItems: 'center', gap: space(1.5), marginTop: -space(2) },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.card, backgroundColor: colors.wash },
  meaning: {
    gap: space(2),
    paddingTop: space(3),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  meaningText: { lineHeight: 26 },
  field: { flexDirection: 'row', gap: space(3) },
  fieldLabel: { width: 92, paddingTop: 2 },
  fieldValue: { flex: 1, fontWeight: '400' },
  skeleton: { gap: space(3) },
})
