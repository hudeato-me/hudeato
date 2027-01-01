import { useEffect, useState, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { Button } from '~/components/ui/Button'
import { Kbd } from '~/components/ui/Kbd'
import { useDebouncedValue } from '~/hooks/use-debounced-value'
import { useIsDesktop } from '~/hooks/use-media-query'
import { useOnline } from '~/hooks/use-online'
import { useLookupWord } from '~/hooks/use-words'
import { nextDraft } from '~/lib/capture/draft'
import { DURATION } from '~/lib/motion'
import { useHiddenWords } from '~/lib/words/hidden'
import { WORD_TEXT_MAX_LENGTH } from '@hudeato/schema'
import { CaptureExtras } from './CaptureExtras'
import type { CaptureSession } from './use-capture-session'

const LOOKUP_DEBOUNCE_MS = 150

export function CaptureForm({
  inputRef,
  setId,
  session,
  onOpenWord,
}: {
  inputRef: RefObject<HTMLInputElement | null>
  setId: string
  session: CaptureSession
  /** すでに集めた言葉を開く */
  onOpenWord: (wordId: string) => void
}) {
  const { draft, setDraft, submit, rows } = session
  const text = draft.text.trim()
  const debounced = useDebouncedValue(text, LOOKUP_DEBOUNCE_MS)
  const isOnline = useOnline()
  const isDesktop = useIsDesktop()
  const lookup = useLookupWord(setId, debounced, isOnline)
  const hidden = useHiddenWords()
  const [isUploading, setUploading] = useState(false)
  // 送った言葉が紙片になって離れるまでの間は、案内の文字を重ねない
  const [isLeaving, setLeaving] = useState(false)
  useEffect(() => {
    if (!isLeaving) return
    const timer = setTimeout(() => setLeaving(false), DURATION.brush * 1000)
    return () => clearTimeout(timer)
  }, [isLeaving])
  // 打っている途中の古い答えは見せない
  const answer = debounced === text && text ? lookup.data : undefined
  const existing = answer?.existing && !hidden.has(answer.existing.id) ? answer.existing : null
  const suggestion = existing ? null : answer?.suggestion

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const input = inputRef.current
    if (!input) return
    // 空で押したときは、打つ場所へ戻すだけ
    input.focus({ preventScroll: true })
    if (!text) return
    if (existing) {
      setDraft(nextDraft(draft))
      onOpenWord(existing.id)
      return
    }
    // 送れないときは、入力をそのまま残す
    if (!isOnline || isUploading) return
    setLeaving(true)
    submit(setId, { from: input, cover: input.closest('[data-sheet-panel]'), stay: !isDesktop })
  }

  // 日本語入力の確定の Enter で送らない
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) {
      event.preventDefault()
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="group mt-2">
        <div className="flex items-center gap-3">
          <input
            ref={inputRef}
            data-autofocus
            aria-label="言葉"
            aria-describedby="capture-status"
            value={draft.text}
            onChange={(event) => setDraft((current) => ({ ...current, text: event.target.value }))}
            onKeyDown={handleKeyDown}
            maxLength={WORD_TEXT_MAX_LENGTH}
            placeholder="気になった言葉"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            data-leaving={isLeaving || undefined}
            // 焦点は下の筆の線の色で示す
            className="h-14 min-w-0 flex-1 bg-transparent font-word text-2xl text-ink outline-none placeholder:text-ink-muted/70 placeholder:transition-opacity data-leaving:placeholder:opacity-0 data-leaving:placeholder:transition-none focus-visible:outline-none"
          />
          <Button
            type="submit"
            haptic={false}
            disabled={!text || (!isOnline && !existing)}
            loading={isUploading}
            loadingLabel="写真を送信中"
            // 押してもキーボードを閉じない
            onPointerDown={(event) => event.preventDefault()}
          >
            {existing ? '開く' : '集める'}
          </Button>
        </div>
        <BrushStroke
          variant="underline"
          drawOnMount
          className="text-ink/30 transition-colors group-focus-within:text-accent"
        />
      </div>

      {/* 高さを先に取り、出る内容が変わっても下が動かないようにする */}
      <div id="capture-status" aria-live="polite" className="h-12 pt-1.5 text-[13px] leading-relaxed text-ink-muted">
        {!isOnline ? (
          <p className="text-danger">オフラインです。入力は残るので、つながったら集めてください。</p>
        ) : existing ? (
          <p className="truncate">
            <span className="text-ink">すでに集めています。</span>Enter で開きます。
          </p>
        ) : suggestion?.[0] ? (
          <p key={debounced} className="line-clamp-2 animate-ink-appear">
            {suggestion[0].partOfSpeech && <span className="mr-2 text-xs">{suggestion[0].partOfSpeech}</span>}
            <span className="text-ink-soft">{suggestion[0].meaning}</span>
          </p>
        ) : !text && rows.length === 0 ? (
          <p>
            <span className="pointer-coarse:hidden">
              <Kbd combo="enter" /> で集めて、そのまま次の言葉へ。
            </span>
            意味はあとから書かれます。
          </p>
        ) : null}
      </div>

      <CaptureExtras
        draft={draft}
        setDraft={setDraft}
        isUploading={isUploading}
        setUploading={setUploading}
      />
    </form>
  )
}
