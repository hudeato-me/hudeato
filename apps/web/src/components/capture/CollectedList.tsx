import type { PartialGeneratedMeaning } from '@hudeato/schema'
import { InkText } from '~/components/motion/InkText'
import { useFlightTarget } from '~/components/motion/flight'
import { Button } from '~/components/ui/Button'
import { InkWaiting } from '~/components/ui/InkWaiting'
import { cn } from '~/lib/cn'
import { isWriting, useCompletion, useCompletionStream } from '~/hooks/use-completion-stream'
import { useWord } from '~/hooks/use-words'
import { RATE_LIMITED_MESSAGE } from '~/lib/api-error'
import { captureFlightId, type CaptureRow, type CaptureSession } from './use-capture-session'

/** この面で集めた言葉。新しい順に並び、意味がその場で書かれていく */
export function CollectedList({
  session,
  onOpenWord,
}: {
  session: CaptureSession
  onOpenWord: (wordId: string, setId: string) => void
}) {
  const { rows, resend } = session
  if (rows.length === 0) return null
  // 広い画面は上から新しい順。スマホは入力欄に近い下が新しく、溢れた分はここだけで繰る
  return (
    <section
      aria-label="集めた言葉"
      data-sheet-nodrag=""
      className="flex flex-col-reverse overflow-y-auto overscroll-contain max-lg:max-h-[26dvh] lg:mt-5 lg:flex-col lg:overflow-visible"
    >
      <ul className="flex shrink-0 flex-col-reverse border-line lg:flex-col lg:border-t">
        {rows.map((row) => (
          <CollectedRow key={row.rowId} row={row} onOpenWord={onOpenWord} onResend={() => resend(row)} />
        ))}
      </ul>
    </section>
  )
}

function CollectedRow({
  row,
  onOpenWord,
  onResend,
}: {
  row: CaptureRow
  onOpenWord: (wordId: string, setId: string) => void
  onResend: () => void
}) {
  const entry = useCompletion(row.key)
  const { complete } = useCompletionStream()
  const slotRef = useFlightTarget(row.key ? captureFlightId(row.key) : null)
  const wordId = row.existingId ?? entry?.wordId ?? null
  // 書き終わりを裏に引き継いだ言葉と、集め済みだった言葉は、詳細を読んで見せる
  const needsDetail = row.state === 'duplicate' || entry?.phase === 'handedOff'
  const detail = useWord(row.setId, wordId ?? '', needsDetail && !!wordId).data?.data
  const text = row.draft.text.trim()

  const writing = row.state === 'checking' || isWriting(entry)
  const meanings: PartialGeneratedMeaning[] = needsDetail
    ? // 詳細が届くまでは、書いた分を消さずに見せ続ける
      (detail?.meanings.length ? detail.meanings : (entry?.meanings ?? []))
    : entry?.meanings.length
      ? entry.meanings
      : row.draft.meaning
        ? [{ meaning: row.draft.meaning }]
        : []
  const first = meanings[0]
  const phase = entry?.phase

  return (
    <li className="relative border-b border-line py-2.5">
      <button
        type="button"
        disabled={!wordId}
        onClick={() => wordId && onOpenWord(wordId, row.setId)}
        className="block w-full rounded-control text-left enabled:active:bg-wash"
      >
        <span className="flex items-baseline gap-2">
          <span
            ref={slotRef}
            // 集め済みかを確かめている間は空けておく（出てから紙片が飛んでくると、一度消えて見える）
            className={cn('inline-block min-w-0 truncate font-word text-xl leading-snug', row.state === 'checking' && 'opacity-0')}
          >
            {text}
          </span>
          {first?.partOfSpeech && <span className="shrink-0 text-xs text-ink-muted">{first.partOfSpeech}</span>}
          {meanings.length > 1 && (
            <span className="shrink-0 text-xs text-ink-muted">ほか{meanings.length - 1}</span>
          )}
          {row.state === 'duplicate' && (
            <span className="ml-auto shrink-0 text-xs text-accent">すでに集めています</span>
          )}
        </span>
        {phase !== 'rejected' && phase !== 'failed' && (
          <InkText
            text={first?.meaning ?? ''}
            streaming={writing}
            reserveLines={1}
            as="div"
            // スマホは行の高さを揃える（全文は開けば読める）
            className="min-h-[1lh] text-sm leading-relaxed text-ink-soft max-lg:line-clamp-1"
          />
        )}
        {phase === 'handedOff' && !first?.meaning && (
          <span className="flex items-center gap-2 text-[13px] text-ink-muted">
            <InkWaiting className="text-accent" />
            裏で書いています。終わると一覧に入ります
          </span>
        )}
        {phase === 'limited' && !first?.meaning && (
          <span className="block text-[13px] text-ink-muted">
            今月の AI の回数を使い切りました。開いて自分で書けます
          </span>
        )}
      </button>
      {phase === 'failed' && wordId && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-danger">意味を書けませんでした</p>
          <Button variant="secondary" size="sm" onClick={() => complete({ setId: row.setId, wordId, text })}>
            もう一度
          </Button>
        </div>
      )}
      {phase === 'rejected' && (
        <div className="flex items-center justify-between gap-3">
          <p role="alert" className="text-[13px] text-danger">
            {entry?.limit
              ? '上限のため保存できませんでした'
              : entry?.error === RATE_LIMITED_MESSAGE
                ? '操作が続いたため、少し待ってください'
                : '保存できませんでした'}
          </p>
          <Button variant="secondary" size="sm" onClick={onResend}>
            もう一度
          </Button>
        </div>
      )}
    </li>
  )
}
