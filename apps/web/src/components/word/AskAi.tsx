import { COMPLETION_PROMPT_MAX_LENGTH } from '@hudeato/schema'
import { useRef, useState, type FormEvent } from 'react'
import { LuMessageSquare } from 'react-icons/lu'
import { Button } from '~/components/ui/Button'
import { TextField } from '~/components/ui/TextField'

/** AI に書き足し・書き直しを頼む。ふだんは畳んでおく */
export function AskAi({
  busy,
  canRewrite,
  onFill,
  onRewrite,
}: {
  busy: boolean
  /** 意味があって、書き直せる */
  canRewrite: boolean
  /** 空いている欄だけを書いてもらう */
  onFill: (prompt: string | null) => void
  /** 表示中の意味を書き直してもらう */
  onRewrite: (prompt: string | null) => void
}) {
  const [isOpen, setOpen] = useState(false)
  const [prompt, setPrompt] = useState('')
  // 閉じたら、開いたボタンへ焦点を戻す
  const returnRef = useRef(false)
  const close = () => {
    returnRef.current = true
    setOpen(false)
  }

  const send = (request: (prompt: string | null) => void) => {
    request(prompt.trim() || null)
    setPrompt('')
    close()
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    send(onFill)
  }

  if (!isOpen) {
    return (
      <Button
        ref={(element: HTMLButtonElement | null) => {
          if (!element || !returnRef.current) return
          returnRef.current = false
          element.focus({ preventScroll: true })
        }}
        variant="ghost"
        icon={<LuMessageSquare aria-hidden />}
        disabled={busy}
        onClick={() => setOpen(true)}
        className="-ml-3"
      >
        AI に頼む
      </Button>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
      className="animate-ink-appear space-y-2"
    >
      <TextField
        autoFocus
        label="AI への一言"
        hideLabel
        placeholder="例: 仕事で使う例文がほしい（空でもよい）"
        maxLength={COMPLETION_PROMPT_MAX_LENGTH}
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        enterKeyHint="send"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          空いた欄を書いてもらう
        </Button>
        {canRewrite && (
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => send(onRewrite)}>
            この意味を書き直してもらう
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={close}>
          やめる
        </Button>
      </div>
    </form>
  )
}
