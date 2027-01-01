import type { WordListFilter, WordListItem } from '@hudeato/schema'
import { router } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { WordSetSwitcher } from '~/features/word-sets/WordSetSwitcher'
import { DURATION, SPRING_UI } from '~/lib/motion'
import { colors, CONTENT_MAX_WIDTH, SCREEN_PADDING, space } from '~/theme'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { ErrorState } from '~/ui/ErrorState'
import { Icon } from '~/ui/Icon'
import { IconButton } from '~/ui/IconButton'
import { SegmentedControl } from '~/ui/SegmentedControl'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { TextField } from '~/ui/TextField'
import { Enter } from './Enter'
import { OfflineNotice } from './OfflineNotice'
import { useWordList } from './queries'
import { SwipeableRow, SwipeGroup } from './SwipeableRow'
import { ROW_HEIGHT, WordRow } from './WordRow'
import { useHiddenWords, useWordsStores } from './WordsProvider'

const FILTERS = [
  { value: 'all', label: 'すべて' },
  { value: 'unmastered', label: 'まだ' },
  { value: 'mastered', label: '覚えた' },
] as const

const SEARCH_DEBOUNCE_MS = 250

const rowTransition = LinearTransition.springify()
  .stiffness(SPRING_UI.stiffness)
  .damping(SPRING_UI.damping)
  .mass(SPRING_UI.mass)

export function ListScreen() {
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={[styles.column, styles.titleRow]}>
        <Text variant="title">一覧</Text>
        <WordSetSwitcher />
      </View>
      <WordSetGate>
        <WordList />
      </WordSetGate>
    </SafeAreaView>
  )
}

function useDebounced(value: string, delay: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), value ? delay : 0)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function WordList() {
  const { selectedSet } = useWordSets()
  const setId = selectedSet!.id
  const { deletions } = useWordsStores()
  const hidden = useHiddenWords()
  const { width } = useWindowDimensions()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<WordListFilter>('all')
  const [shownSetId, setShownSetId] = useState(setId)
  if (shownSetId !== setId) {
    setShownSetId(setId)
    setSearch('')
    setFilter('all')
  }
  const q = useDebounced(search.trim(), SEARCH_DEBOUNCE_MS)
  const query = useWordList(setId, { q, filter })
  const [isRefreshing, setRefreshing] = useState(false)
  const listRef = useRef<FlatList<WordListItem>>(null)

  // 探し直したら、結果は先頭から見せる
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false })
  }, [q, filter])

  const items = useMemo(
    () => query.data?.pages.flatMap((page) => page.items).filter((item) => !hidden.has(item.id)),
    [query.data, hidden],
  )

  const open = useCallback(
    (wordId: string) => router.push({ pathname: '/word/[id]', params: { id: wordId, setId } }),
    [setId],
  )
  const remove = useCallback(
    (wordId: string) => {
      const word = query.data?.pages
        .flatMap((page) => page.items)
        .find((item) => item.id === wordId)
      if (word) deletions.schedule({ setId, wordId, text: word.text })
    },
    [deletions, query.data, setId],
  )

  const renderItem = useCallback(
    ({ item }: { item: WordListItem }) => (
      <Animated.View exiting={FadeOut.duration(DURATION.dismiss)}>
        {/* 取り消した行は、出ていった方（左）から戻す */}
        <Enter
          active={deletions.get().restored.has(item.id)}
          fromX={-Math.min(width, CONTENT_MAX_WIDTH)}
          duration={DURATION.sink}
        >
          <SwipeableRow onDelete={() => remove(item.id)}>
            <WordRow word={item} screen="list" onOpen={open} onDelete={remove} />
          </SwipeableRow>
          <View style={styles.divider} />
        </Enter>
      </Animated.View>
    ),
    [deletions, width, remove, open],
  )

  const refresh = async () => {
    setRefreshing(true)
    await query.refetch()
    setRefreshing(false)
  }

  return (
    <View style={styles.fill}>
      <View style={[styles.column, styles.controls]}>
        <TextField
          label="言葉と意味を探す"
          hideLabel
          placeholder="言葉と意味を探す"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={200}
          onKeyPress={(event) => {
            if (event.nativeEvent.key === 'Escape') setSearch('')
          }}
          leading={<Icon name="search" size={18} color={colors.inkMuted} />}
          trailing={
            search ? (
              <IconButton
                label="検索語を消す"
                icon="x"
                color={colors.inkMuted}
                onPress={() => setSearch('')}
                style={styles.clear}
              />
            ) : undefined
          }
        />
        <SegmentedControl label="絞り込み" options={FILTERS} value={filter} onChange={setFilter} />
        <OfflineNotice />
      </View>
      {query.isPending ? (
        <ListSkeleton />
      ) : query.isError && !items ? (
        <ErrorState
          title="一覧を読み込めませんでした"
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      ) : (
        <SwipeGroup>
          <Animated.FlatList
            ref={listRef}
            data={items}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            itemLayoutAnimation={rowTransition}
            contentContainerStyle={[styles.column, styles.listContent]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            style={query.isPlaceholderData && styles.stale}
            initialNumToRender={10}
            windowSize={7}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => void refresh()}
                tintColor={colors.inkMuted}
              />
            }
            onEndReachedThreshold={0.6}
            onEndReached={() => {
              if (query.hasNextPage && !query.isFetchingNextPage && !query.isFetchNextPageError) {
                void query.fetchNextPage()
              }
            }}
            ListEmptyComponent={
              <EmptyList
                q={q}
                filter={filter}
                total={selectedSet!.wordCount}
                onShowAll={() => {
                  setFilter('all')
                  setSearch('')
                }}
              />
            }
            ListFooterComponent={
              query.isFetchNextPageError ? (
                <View style={styles.footer}>
                  <Text variant="label" tone="muted">
                    続きを読み込めませんでした
                  </Text>
                  <Button
                    label="もう一度試す"
                    variant="secondary"
                    icon="rotate-cw"
                    onPress={() => void query.fetchNextPage()}
                  />
                </View>
              ) : query.isFetchingNextPage ? (
                <View style={styles.footer} accessibilityLabel="続きを読み込み中">
                  <ActivityIndicator color={colors.inkMuted} />
                </View>
              ) : null
            }
          />
        </SwipeGroup>
      )}
    </View>
  )
}

function EmptyList({
  q,
  filter,
  total,
  onShowAll,
}: {
  q: string
  filter: WordListFilter
  total: number
  onShowAll: () => void
}) {
  if (q) {
    return (
      <EmptyState
        icon="search"
        title={`「${q}」は見つかりません`}
        description="まだ集めていなければ、このまま集められます。"
        action={
          <>
            <Button
              label={`「${q.length > 12 ? `${q.slice(0, 12)}…` : q}」を集める`}
              icon="plus"
              onPress={() => router.push({ pathname: '/capture', params: { text: q } })}
            />
            {filter !== 'all' && (
              <Button label="絞り込みを外す" variant="ghost" onPress={onShowAll} />
            )}
          </>
        }
      />
    )
  }
  if (filter !== 'all' && total > 0) {
    return (
      <EmptyState
        icon={filter === 'mastered' ? 'check' : 'award'}
        title={filter === 'mastered' ? '覚えた言葉はまだありません' : 'ぜんぶ覚えました'}
        description={
          filter === 'mastered'
            ? 'クイズや単語帳で覚えると、ここに並びます。'
            : '新しい言葉に出会ったら、また集めましょう。'
        }
        action={<Button label="すべての言葉を見る" variant="secondary" onPress={onShowAll} />}
      />
    )
  }
  return (
    <EmptyState
      icon="feather"
      title="まだ言葉がありません"
      description="気になった言葉を1つ書くだけで、意味は AI が書き添えます。"
      action={<Button label="言葉を集める" icon="plus" onPress={() => router.push('/capture')} />}
    />
  )
}

// 行と同じ高さの場所取り。届いても位置が動かない
function ListSkeleton() {
  return (
    <SkeletonRegion style={[styles.column, styles.listContent]}>
      {[120, 92, 150, 104, 132].map((width, index) => (
        <View key={index} style={styles.skeletonRow}>
          <Skeleton width={width} height={20} />
          <Skeleton width="68%" height={13} />
        </View>
      ))}
    </SkeletonRegion>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  fill: { flex: 1 },
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(3),
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: space(2),
    minHeight: 60,
  },
  controls: { paddingHorizontal: SCREEN_PADDING, gap: space(3), paddingBottom: space(2) },
  clear: { marginRight: -space(3) },
  listContent: { paddingBottom: space(8) },
  stale: { opacity: 0.6 },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: SCREEN_PADDING,
    backgroundColor: colors.line,
  },
  footer: { alignItems: 'center', gap: space(2), paddingVertical: space(5) },
  skeletonRow: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
    gap: space(2),
    paddingHorizontal: SCREEN_PADDING,
  },
})
