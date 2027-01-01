import type { Card, WordTextsResponse } from '@hudeato/schema'
import { memo } from 'react'
import type { PageSide } from './Book'
import { LeftPage, RightPage, SinglePage, type BrowseEntry, type PageActions } from './Pages'
import { isWriting, useCompletion } from '~/hooks/use-completion-stream'
import { useWord, wordRenderKey } from '~/hooks/use-words'

type Item = WordTextsResponse['items'][number]

/**
 * 1ページ分の中身を集めて描く。まとめて取ったカードを基本に、
 * 詳細で直した内容があればそちらを、意味がまだ無い言葉は1件で取り直して使う
 */
export const BrowsePageContent = memo(function BrowsePageContent({
  setId,
  item,
  card,
  isAnswered,
  status,
  side,
  actions,
}: {
  setId: string
  item: Item
  card: Card | undefined
  /** サーバーの返事があった */
  isAnswered: boolean
  status: 'loading' | 'error'
  side: PageSide
  actions: PageActions
}) {
  const missing = isAnswered && !card
  const detail = useWord(setId, item.id, missing)
  const completion = useCompletion(wordRenderKey(item.id))
  const live = detail.isPlaceholderData ? undefined : detail.data?.data
  const streamed = (completion?.meanings ?? []).flatMap((meaning, index) =>
    meaning?.meaning ? [{ ...meaning, slot: index + 1 }] : [],
  )
  const saved = (live?.meanings ?? card?.meanings ?? []).filter((meaning) => meaning.meaning.trim())
  const meanings = saved.length > 0 ? saved : (streamed as BrowseEntry['meanings'])
  const writing = isWriting(completion) || live?.completionStatus === 'pending'

  const entry: BrowseEntry = {
    id: item.id,
    text: item.text,
    isMastered: item.isMastered,
    meanings,
    imageKey: (live ? live.imageKey : card?.imageKey) ?? null,
    locationLabel: (live ? live.locationLabel : card?.locationLabel) ?? null,
    state: writing ? 'writing' : meanings.length > 0 ? 'ready' : isAnswered ? 'empty' : status,
  }

  if (side === 'left') return <LeftPage entry={entry} />
  if (side === 'right') return <RightPage entry={entry} actions={actions} />
  return <SinglePage entry={entry} actions={actions} />
})
