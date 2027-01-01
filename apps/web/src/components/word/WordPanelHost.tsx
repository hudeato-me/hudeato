import { useState } from 'react'
import { useClaimWordPanel, useIsWordPanelClaimed } from '~/lib/word-panel-slot'
import { Sheet } from '~/components/ui/Sheet'
import { isWriting, useCompletion } from '~/hooks/use-completion-stream'
import { useIsDesktop } from '~/hooks/use-media-query'
import { useWordDetail } from '~/hooks/use-word-detail'
import { useWord } from '~/hooks/use-words'
import { WordPanel } from './WordPanel'

/** AI が書く言葉を開いたら、閉じるまで面の高さを固定する */
export function useTallWhileWritten(wordSetId: string | null, wordId: string | null) {
  const completion = useCompletion(wordId)
  const { data } = useWord(wordSetId ?? '', wordId ?? '', !!wordId && !!wordSetId)
  const busy = isWriting(completion) || data?.data?.completionStatus === 'pending'
  const [tallId, setTallId] = useState<string | null>(null)
  if (wordId ? busy && tallId !== wordId : tallId) setTallId(wordId)
  return !!wordId && tallId === wordId
}

/** 2ペインを持たない画面では、詳細をシートで出す。レイアウトに1つだけ置く */
export function WordPanelHost() {
  const { wordId, wordSetId, closeWord } = useWordDetail()
  const isClaimed = useIsWordPanelClaimed()
  const tall = useTallWhileWritten(wordSetId, wordId)

  return (
    <Sheet
      open={!!wordId && !!wordSetId && !isClaimed}
      onClose={closeWord}
      title="言葉の詳細"
      hideTitle
      width="lg"
      tall={tall}
      // 開閉は URL が持つので、「戻る」用の履歴は積まない
      historyManaged={false}
    >
      {wordId && wordSetId && (
        <div className="lg:pt-3">
          <WordPanel key={wordId} wordSetId={wordSetId} wordId={wordId} variant="sheet" onClose={closeWord} />
        </div>
      )}
    </Sheet>
  )
}

/**
 * 広い画面で、詳細を本文の横（2ペイン）に置くページが使う。
 * inline が true の間は共通のシートを出さないので、ページが WordPanel を描く。
 */
export function useInlineWordPanel() {
  const isDesktop = useIsDesktop()
  const detail = useWordDetail()
  useClaimWordPanel(isDesktop)
  return { ...detail, inline: isDesktop }
}
