import { useEffect, useRef } from 'react'
import { LuPencil, LuTrash2, LuX } from 'react-icons/lu'
import { InkSequence, InkText } from '~/components/motion/InkText'
import { useCapture } from '~/components/shell/capture-context'
import { Button } from '~/components/ui/Button'
import { ErrorState } from '~/components/ui/ErrorState'
import { IconButton } from '~/components/ui/IconButton'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { isWriting, useCompletion, useCompletionStream } from '~/hooks/use-completion-stream'
import { useDeleteWordWithUndo, useWord } from '~/hooks/use-words'
import { ApiError } from '~/lib/api-error'
import { useHiddenWords } from '~/lib/words/hidden'

export interface WordPanelProps {
  wordSetId: string
  wordId: string
  /** 2ペインの右側か、シートの中か */
  variant: 'pane' | 'sheet'
  /** 詳細を閉じる */
  onClose: () => void
  /** この言葉を削除した。省略時は onClose */
  onDeleted?: () => void
}

/**
 * 言葉の詳細。一覧の2ペインとシートの両方が使う。
 * 余白は置き場所の側が持ち、この部品は中身だけを描く。
 */
export function WordPanel({ wordSetId, wordId, variant, onClose, onDeleted }: WordPanelProps) {
  const { data, isPlaceholderData, isError, error, refetch, isFetching } = useWord(wordSetId, wordId)
  const completion = useCompletion(wordId)
  const { complete } = useCompletionStream()
  const { editWord } = useCapture()
  const deleteWord = useDeleteWordWithUndo(wordSetId)
  const word = data?.data

  // 削除されたら（この場でも、ほかの場所でも）閉じる
  const isRemoved = useHiddenWords().has(wordId)
  const leaveRef = useRef(onDeleted ?? onClose)
  leaveRef.current = onDeleted ?? onClose
  useEffect(() => {
    if (isRemoved) leaveRef.current()
  }, [isRemoved])

  const closeButton = <IconButton label="詳細を閉じる" icon={<LuX />} onClick={onClose} className="-mr-3" />

  if (!word) {
    const isMissing = error instanceof ApiError && error.status === 404
    return (
      <div data-word-panel={variant}>
        <div className="flex justify-end">{closeButton}</div>
        {isError ? (
          <ErrorState
            title={isMissing ? 'この言葉は見つかりませんでした' : '言葉を読み込めませんでした'}
            onRetry={isMissing ? undefined : () => void refetch()}
            isRetrying={isFetching}
          />
        ) : (
          <SkeletonRegion className="space-y-3 pt-2">
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-3/4" />
          </SkeletonRegion>
        )}
      </div>
    )
  }

  const writing = isWriting(completion)
  const isPending = word.completionStatus === 'pending'
  const meanings = writing && completion ? completion.meanings : word.meanings

  return (
    <article data-word-panel={variant} className="pb-2">
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 break-words pt-1 font-word text-3xl leading-snug">{word.text}</h2>
        {closeButton}
      </div>

      <InkSequence streaming={writing || isPending}>
        <ol className="mt-4 space-y-5">
          {(meanings.length > 0 ? meanings : [{}]).map((meaning, index) => (
            <li key={index}>
              {'partOfSpeech' in meaning && meaning.partOfSpeech && (
                <span className="text-xs text-ink-muted">{meaning.partOfSpeech}</span>
              )}
              <InkText text={meaning.meaning ?? ''} reserveLines={2} className="leading-relaxed" />
              <InkText
                text={meaning.example ?? ''}
                as="p"
                className="mt-1 text-sm leading-relaxed text-ink-muted"
              />
            </li>
          ))}
        </ol>
      </InkSequence>

      {word.completionStatus === 'failed' && !writing && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-danger">補完に失敗しました</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => complete({ setId: wordSetId, wordId, text: word.text })}
          >
            もう一度補完する
          </Button>
        </div>
      )}

      <div className="mt-6 flex gap-2">
        <Button
          variant="secondary"
          icon={<LuPencil aria-hidden />}
          // 一覧の行を仮に見せている間は、編集に使わない
          disabled={isPlaceholderData}
          onClick={() => editWord(wordId)}
        >
          編集
        </Button>
        <Button
          variant="ghost"
          icon={<LuTrash2 aria-hidden />}
          // 閉じるのは、隠れたことを受ける上の effect（呼び出しを1回にする）
          onClick={() => deleteWord({ id: wordId, text: word.text })}
        >
          削除
        </Button>
      </div>
    </article>
  )
}
