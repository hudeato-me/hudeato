import { memo, useRef, type MouseEvent } from 'react'
import { LuCheck } from 'react-icons/lu'
import { InkText } from '~/components/motion/InkText'
import { useFlightTarget, wordFlightId } from '~/components/motion/flight'
import { Button } from '~/components/ui/Button'
import { HapticOverlay } from '~/components/ui/haptic'
import { InkWaiting } from '~/components/ui/InkWaiting'
import { isWriting, useCompletion } from '~/hooks/use-completion-stream'
import { wordRenderKey } from '~/hooks/use-words'
import { cn } from '~/lib/cn'
import type { Word } from '~/types'
import { MasteredMark } from './MasteredMark'
import { SwipeRow } from './SwipeRow'

export interface RowActions {
  open: (word: Word) => void
  /** range は Shift を押しながら。直前に選んだ行からまとめて選ぶ */
  toggleSelect: (word: Word, range: boolean) => void
  toggleMastered: (word: Word) => void
  remove: (word: Word) => void
  retry: (word: Word) => void
  /** 行にフォーカスが来た */
  focus: (word: Word) => void
  register: (wordId: string, element: HTMLButtonElement | null) => void
}

export const ROW_HEIGHT = { desktop: 48, mobile: 68 } as const

export interface WordRowProps {
  word: Word
  isDesktop: boolean
  /** キーボードの現在地 */
  isActive: boolean
  /** 詳細に出している */
  isOpen: boolean
  /** Tab で入る行は1つだけ */
  isTabStop: boolean
  selecting: boolean
  selected: boolean
  actions: RowActions
}

export const WordRow = memo(function WordRow({
  word,
  isDesktop,
  isActive,
  isOpen,
  isTabStop,
  selecting,
  selected,
  actions,
}: WordRowProps) {
  const flightRef = useFlightTarget(wordFlightId(wordRenderKey(word.id)), 'slot')
  const isPending = word.completionStatus === 'pending'
  const isFailed = word.completionStatus === 'failed'
  // この行を見ている間に覚えたときだけ、印を描く
  const masteredAtMountRef = useRef(word.isMastered)
  const meaning = word.meanings[0]?.meaning

  const handleClick = (event: MouseEvent) => {
    if (selecting || event.shiftKey || event.metaKey || event.ctrlKey) {
      actions.toggleSelect(word, event.shiftKey)
      return
    }
    actions.open(word)
  }

  const detail = isPending ? (
    <PendingMeaning wordId={word.id} />
  ) : isFailed ? (
    <span className="block truncate text-danger">補完に失敗しました</span>
  ) : (
    <span className="block truncate">{meaning || '意味はまだありません'}</span>
  )

  const content = (
    <div
      className={cn(
        'group relative flex h-full items-center transition-colors',
        // フォーカスの枠は、行の中のボタンではなく行全体に出す
        'has-[[data-word-row]:focus-visible]:outline-2 has-[[data-word-row]:focus-visible]:-outline-offset-2 has-[[data-word-row]:focus-visible]:outline-accent',
        isDesktop && 'hover:bg-wash',
        isActive && isDesktop && 'bg-wash hover:bg-wash',
        (isOpen || selected) && 'bg-wash-strong hover:bg-wash-strong',
      )}
    >
      {/* 詳細に出している行は、左端に墨を置く */}
      {isOpen && !selecting && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-ink" />}
      {(selecting || isDesktop) && (
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={`${word.text}を選ぶ`}
          tabIndex={-1}
          onClick={(event) => actions.toggleSelect(word, event.shiftKey)}
          className={cn(
            'flex h-full w-11 shrink-0 items-center justify-center',
            // 選んでいないときは、指し示した行にだけ見せる
            !selecting && 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'flex size-5 items-center justify-center rounded-md border text-sm',
              selected ? 'border-ink bg-ink text-paper' : 'border-line-strong bg-paper-raised',
            )}
          >
            {selected && <LuCheck />}
          </span>
        </button>
      )}
      <button
        ref={(element) => {
          actions.register(word.id, element)
        }}
        type="button"
        data-word-row={word.id}
        tabIndex={isTabStop ? 0 : -1}
        aria-current={isOpen ? 'true' : undefined}
        aria-pressed={selecting ? selected : undefined}
        onClick={handleClick}
        onFocus={() => actions.focus(word)}
        className={cn(
          'relative h-full min-w-0 flex-1 text-left focus-visible:outline-none',
          isDesktop
            ? cn('flex items-baseline gap-4 pr-3 pt-3', !selecting && 'pl-0')
            : cn('flex flex-col justify-center gap-0.5 pr-3', selecting ? 'pl-0' : 'pl-5'),
        )}
      >
        <span
          className={cn(
            'min-w-0 font-word',
            isDesktop ? 'w-[38%] shrink-0 truncate text-[17px] leading-6' : 'flex max-w-full items-baseline gap-2',
          )}
        >
          <span
            ref={flightRef}
            className={cn('inline-block max-w-full truncate align-bottom', !isDesktop && 'text-[19px] leading-7')}
          >
            {word.text}
          </span>
          {!isDesktop && word.meanings[0]?.partOfSpeech && (
            <span className="shrink-0 font-sans text-xs text-ink-muted">{word.meanings[0].partOfSpeech}</span>
          )}
        </span>
        <span
          className={cn(
            'min-w-0 text-[13px] text-ink-muted',
            isDesktop ? 'flex-1 leading-6' : 'w-full leading-5',
          )}
        >
          {detail}
        </span>
        <HapticOverlay />
      </button>
      {isFailed && !selecting && (
        <Button variant="secondary" size="sm" className="mr-2 shrink-0" onClick={() => actions.retry(word)}>
          再試行
        </Button>
      )}
      <span className="flex w-9 shrink-0 justify-center pr-2">
        {word.isMastered && <MasteredMark draw={!masteredAtMountRef.current} />}
      </span>
    </div>
  )

  if (isDesktop || selecting) return content
  return (
    <SwipeRow
      isMastered={word.isMastered}
      onToggleMastered={() => actions.toggleMastered(word)}
      onDelete={() => actions.remove(word)}
    >
      {content}
    </SwipeRow>
  )
})

/** 補完を待つ行。届いた意味はその場で書き進める */
function PendingMeaning({ wordId }: { wordId: string }) {
  const completion = useCompletion(wordId)
  const meaning = completion?.meanings[0]?.meaning
  if (meaning) {
    return <InkText text={meaning} streaming={isWriting(completion)} as="span" className="block truncate" />
  }
  return (
    <span className="flex items-center gap-2 text-ink-muted">
      <InkWaiting className="w-6" />
      意味を書いています
    </span>
  )
}
