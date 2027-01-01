import { CompletableFieldSchema, parseFieldSettings, type WordFieldKey } from '@hudeato/schema'
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { errorStatus } from '~/lib/api-client'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_OUT } from '~/lib/motion'
import { colors, CONTENT_MAX_WIDTH, radius, SCREEN_PADDING, shadow, space } from '~/theme'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { ErrorState } from '~/ui/ErrorState'
import { Icon } from '~/ui/Icon'
import { IconButton } from '~/ui/IconButton'
import { goBack } from '~/ui/Screen'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { isWriting, LIMIT_MESSAGE } from '../capture-store'
import { DraftLines } from '../DraftLines'
import { Enter } from '../Enter'
import { OfflineNotice } from '../OfflineNotice'
import { photoSource } from '../photo'
import { useWordDetail, type WordDetail } from '../queries'
import { useWordCapture, useWordsStores } from '../WordsProvider'
import { EditForm } from './EditForm'
import { MeaningView, type MeaningValues } from './MeaningView'
import { RewritePanel } from './RewritePanel'
import { sentenceContaining } from './sentence'

type Selection = { text: string; context: string }

export function WordDetailScreen() {
  const params = useLocalSearchParams<{ id: string; setId?: string }>()
  const { selectedSet, wordSets } = useWordSets()
  const setId = params.setId ?? selectedSet?.id
  const query = useWordDetail(setId, params.id)
  const [isEditing, setEditing] = useState(false)

  const set = wordSets.find((candidate) => candidate.id === setId)
  const fields = useMemo(
    () =>
      parseFieldSettings(set?.settings)
        .filter((field) => field.visible)
        .sort((a, b) => a.order - b.order)
        .map((field) => field.key),
    [set?.settings],
  )

  const word = query.data
  if (isEditing && word && setId) {
    return (
      <EditForm
        word={word}
        setId={setId}
        fields={fields}
        onDone={(saved) => {
          setEditing(false)
          if (saved) void query.refetch()
        }}
      />
    )
  }

  if (!word) {
    return (
      <Frame>
        {errorStatus(query.error) === 404 ? (
          <EmptyState
            icon="search"
            title="この言葉は見つかりません"
            description="削除されたか、別のアカウントの言葉かもしれません。"
            action={<Button label="戻る" variant="secondary" onPress={goBack} />}
          />
        ) : query.isError ? (
          <ErrorState
            title="言葉を読み込めませんでした"
            onRetry={() => void query.refetch()}
            isRetrying={query.isFetching}
          />
        ) : (
          <SkeletonRegion style={styles.skeleton}>
            <Skeleton width={200} height={48} />
            <Skeleton width={140} height={16} />
            <Skeleton height={28} />
            <Skeleton width="70%" height={28} />
          </SkeletonRegion>
        )}
      </Frame>
    )
  }

  return (
    <Detail
      word={word}
      setId={setId!}
      fields={fields}
      isPartial={query.isPlaceholderData}
      onEdit={() => setEditing(true)}
    />
  )
}

function Frame({
  children,
  actions,
  footer,
}: {
  children: React.ReactNode
  actions?: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <SafeAreaView style={styles.screen}>
      <View style={[styles.column, styles.bar]}>
        <IconButton label="戻る" icon="chevron-left" onPress={goBack} />
        <View style={styles.actions}>{actions}</View>
      </View>
      <ScrollView
        contentContainerStyle={[styles.column, styles.content]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      >
        {children}
      </ScrollView>
      {footer}
    </SafeAreaView>
  )
}

// 長い言葉は小さくして、画面に収める
const wordSize = (text: string) => (text.length > 40 ? 24 : text.length > 14 ? 32 : 44)

const formatDate = (iso: string) => {
  const date = new Date(iso)
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

function Detail({
  word,
  setId,
  fields,
  isPartial,
  onEdit,
}: {
  word: WordDetail
  setId: string
  fields: readonly WordFieldKey[]
  isPartial: boolean
  onEdit: () => void
}) {
  const { captures, deletions } = useWordsStores()
  const capture = useWordCapture(word.id)
  const writing = isWriting(capture)
  const [selection, setSelection] = useState<Selection | null>(null)

  // 書いている途中の意味は、保存済みの内容に番号で重ねる
  const meanings = useMemo(() => {
    const merged: (MeaningValues & { slot: number })[] = word.meanings.map((meaning) => ({
      ...meaning,
    }))
    if (writing) {
      capture!.meanings.forEach((partial, index) => {
        const filled = Object.fromEntries(Object.entries(partial).filter(([, value]) => value))
        if (merged[index]) merged[index] = { ...merged[index], ...filled }
        else merged.push({ ...partial, slot: index + 1 })
      })
    }
    return merged
  }, [word.meanings, capture, writing])

  const isPending = !writing && word.completionStatus === 'pending'
  const hasMeaning = meanings.some((meaning) => meaning.meaning)
  const notice =
    !writing && capture?.message
      ? capture.message
      : word.completionStatus === 'failed'
        ? '意味を書けませんでした'
        : null

  const request = useCallback(
    (body: Parameters<typeof captures.complete>[1]) =>
      void captures.complete({ setId, wordId: word.id, text: word.text }, body),
    [captures, setId, word.id, word.text],
  )

  const select = useCallback((selected: string | null, context: string) => {
    setSelection(
      selected
        ? { text: selected, context: context && sentenceContaining(context, selected) }
        : null,
    )
  }, [])

  // 意味の欄を名指しで頼む（以前の保存で入った「意味なし」が、書いた意味として残らないように）
  const writeMeaning = () =>
    request(
      word.meanings.length
        ? {
            targets: word.meanings.map((meaning) => ({
              slot: meaning.slot,
              fields: CompletableFieldSchema.options.filter(
                (field) => field === 'meaning' || !meaning[field],
              ),
            })),
          }
        : {},
    )

  const remove = () => {
    deletions.schedule({ setId, wordId: word.id, text: word.text })
    captures.forget(word.id)
    goBack()
  }

  return (
    <Frame
      actions={
        <>
          <IconButton
            label="この言葉を削除"
            icon="trash-2"
            color={colors.inkSoft}
            onPress={remove}
          />
          <Button
            label="編集"
            variant="secondary"
            size="sm"
            icon="edit-2"
            disabled={isPartial || writing}
            onPress={onEdit}
          />
        </>
      }
      footer={
        selection ? (
          <CollectBar
            selection={selection}
            onCollect={() => {
              setSelection(null)
              router.push({
                pathname: '/capture',
                params: {
                  text: selection.text.slice(0, 200),
                  context: selection.context,
                  title: selection.context ? `「${word.text}」の説明` : `「${word.text}」の類義語`,
                },
              })
            }}
          />
        ) : null
      }
    >
      <OfflineNotice />
      <View style={styles.head}>
        <Text
          font="word"
          selectable
          accessibilityRole="header"
          maxFontSizeMultiplier={1.4}
          style={{ fontSize: wordSize(word.text), lineHeight: wordSize(word.text) * 1.4 }}
        >
          {word.text}
        </Text>
        <View style={styles.meta}>
          <Text variant="caption" tone="muted">
            {formatDate(word.createdAt)}に集めた
          </Text>
          {word.locationLabel ? (
            <View style={styles.place}>
              <Icon name="map-pin" size={13} color={colors.inkMuted} />
              <Text variant="caption" tone="muted" style={styles.placeName}>
                {word.locationLabel}
              </Text>
            </View>
          ) : null}
          {word.isMastered && (
            <View style={styles.place}>
              <Icon name="check" size={13} color={colors.accent} />
              <Text variant="caption" tone="accent">
                覚えた
              </Text>
            </View>
          )}
        </View>
      </View>

      {word.imageKey ? <Print imageKey={word.imageKey} /> : null}

      <View style={styles.meanings}>
        {isPending && !hasMeaning ? (
          <View style={styles.pending}>
            <DraftLines widths={['90%', '54%']} lineHeight={28} />
            <Text variant="caption" tone="muted">
              AI が意味を書いています。書き終わるとここに出ます
            </Text>
          </View>
        ) : (
          // 書き始めは中身が無くても、項目の場所を先に取る
          (writing && meanings.length === 0 ? [{ slot: 1 }] : meanings).map((meaning, index) => (
            <View key={meaning.slot} style={index > 0 && styles.next}>
              <MeaningView
                meaning={meaning}
                fields={fields}
                number={meanings.length > 1 ? index + 1 : undefined}
                writing={writing}
                onSelect={select}
              />
            </View>
          ))
        )}
      </View>

      {notice && (
        <View style={styles.notice} accessibilityLiveRegion="polite">
          <Text variant="label" tone="soft">
            {notice}
          </Text>
          {notice !== LIMIT_MESSAGE && word.completionStatus !== 'pending' && (
            <Button
              label="AI に書いてもらう"
              variant="secondary"
              icon="rotate-cw"
              onPress={() => request({})}
            />
          )}
        </View>
      )}

      {!isPartial && (
        // 書いている間も場所は取っておき、書き終えたら現れる
        <Appear visible={!writing && !isPending} style={styles.ai}>
          {!notice && !hasMeaning && !writing && !isPending ? (
            <Button label="AI に書いてもらう" icon="edit-3" onPress={writeMeaning} />
          ) : (
            <RewritePanel
              fields={fields}
              slots={meanings.map((meaning) => meaning.slot)}
              onSubmit={request}
            />
          )}
        </Appear>
      )}
    </Frame>
  )
}

function Appear({
  visible,
  style,
  children,
}: {
  visible: boolean
  style: StyleProp<ViewStyle>
  children: React.ReactNode
}) {
  const animatedStyle = useAnimatedStyle(() => ({
    // 隠すときは一瞬で（中身の入れ替わりを見せない）
    opacity: visible ? withTiming(1, { duration: DURATION.enter, easing: EASE_OUT }) : 0,
  }))
  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      aria-hidden={!visible}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[style, animatedStyle]}
    >
      {children}
    </Animated.View>
  )
}

// 写真は、紙に貼った1枚の写真のように少し傾ける
function Print({ imageKey }: { imageKey: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <View style={styles.print}>
      {failed ? (
        <View style={[styles.photo, styles.photoFailed]}>
          <Icon name="image" color={colors.inkMuted} />
          <Text variant="caption" tone="muted">
            写真を読み込めませんでした
          </Text>
        </View>
      ) : (
        <Image
          source={photoSource(imageKey)}
          style={styles.photo}
          contentFit="cover"
          transition={DURATION.enter}
          alt="この言葉の写真"
          onError={() => setFailed(true)}
        />
      )}
    </View>
  )
}

// 選んだ言葉を集める小さな帯。OS の選択メニューと重ならないように画面の下に出す
function CollectBar({ selection, onCollect }: { selection: Selection; onCollect: () => void }) {
  const insets = useSafeAreaInsets()
  return (
    <Enter
      fromY={8}
      style={[styles.collect, { marginBottom: Math.max(space(2) - insets.bottom, 0) + space(2) }]}
    >
      <Text font="word" numberOfLines={1} style={styles.collectText}>
        {selection.text}
      </Text>
      <Button
        label="集める"
        size="sm"
        icon="plus"
        silent
        onPress={() => {
          haptics.press()
          onCollect()
        }}
      />
    </Enter>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: space(2.5),
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space(2), paddingRight: space(2) },
  content: { paddingHorizontal: SCREEN_PADDING, paddingBottom: space(12), gap: space(6) },
  skeleton: { gap: space(4) },
  head: { gap: space(2), paddingTop: space(2) },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space(3) },
  place: { flexDirection: 'row', alignItems: 'center', gap: space(1), maxWidth: '100%' },
  placeName: { flexShrink: 1 },
  print: {
    alignSelf: 'center',
    width: '92%',
    padding: space(2),
    paddingBottom: space(5),
    backgroundColor: colors.paperRaised,
    boxShadow: shadow.float,
    transform: [{ rotate: '-1.2deg' }],
  },
  photo: { width: '100%', aspectRatio: 4 / 3 },
  photoFailed: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
    backgroundColor: colors.paperSunken,
  },
  meanings: { gap: space(5) },
  pending: { gap: space(2) },
  next: {
    paddingTop: space(5),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
  },
  notice: { gap: space(3), alignItems: 'flex-start' },
  ai: { alignItems: 'stretch' },
  collect: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    alignSelf: 'center',
    maxWidth: CONTENT_MAX_WIDTH - SCREEN_PADDING * 2,
    marginHorizontal: SCREEN_PADDING,
    paddingLeft: space(5),
    paddingRight: space(2),
    paddingVertical: space(2),
    borderRadius: radius.pill,
    backgroundColor: colors.paperRaised,
    boxShadow: shadow.overlay,
  },
  collectText: { flexShrink: 1, fontSize: 18, lineHeight: 28 },
})
