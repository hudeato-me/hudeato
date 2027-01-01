import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { LuPencil } from 'react-icons/lu'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'

export interface EditableTextProps {
  /** 欄の名前（読み上げと、空のときの案内に使う） */
  label: string
  value: string
  onSave: (value: string) => void
  /** 読む状態の中身。省略時は value */
  children?: ReactNode
  /** 改行して書く欄（Enter は改行、⌘/Ctrl+Enter で確定） */
  lines?: boolean
  /** 空にできない欄 */
  required?: boolean
  /** AI が書いている間などは直せない */
  disabled?: boolean
  /** 文字の組版。読む状態と書く状態で同じにする */
  className?: string
  /** 現れたときから書ける状態にする */
  startEditing?: boolean
  /** 書く状態を抜けたとき。byKey はキーで抜けて、焦点を元の操作へ戻すべきとき */
  onDone?: (byKey: boolean) => void
}

// 読む状態と書く状態で余白を揃え、切り替えても文字が動かないようにする
const BOX = '-mx-2 block w-[calc(100%+1rem)] rounded-control px-2 py-1'

/** 触った所がその場で書き直せる文章。Esc で取りやめ、離れると保存する */
export function EditableText({
  label,
  value,
  onSave,
  children,
  lines = false,
  required = false,
  disabled = false,
  className,
  startEditing = false,
  onDone,
}: EditableTextProps) {
  const [draft, setDraft] = useState<string | null>(startEditing ? value : null)
  const [isRejected, setRejected] = useState(false)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const editRef = useRef<HTMLButtonElement>(null)
  const returnFocusRef = useRef(false)
  const isEditing = draft !== null

  // 書いている途中で面ごと閉じられても、書いた内容は保存する
  const latestRef = useRef({ draft, value, onSave, required })
  latestRef.current = { draft, value, onSave, required }
  const commitDraft = () => {
    const { draft: current, value: saved, onSave: save, required: isRequired } = latestRef.current
    if (current === null) return
    const next = current.trim()
    latestRef.current.draft = null
    if (next === saved.trim()) return
    if (isRequired && !next) {
      setRejected(true)
      return
    }
    save(next)
  }
  const commitRef = useRef(commitDraft)
  commitRef.current = commitDraft
  useEffect(() => () => commitRef.current(), [])

  const finish = (save: boolean) => {
    if (save) commitDraft()
    else latestRef.current.draft = null
    setDraft(null)
    onDone?.(returnFocusRef.current)
  }

  const start = () => {
    if (disabled) return
    haptic('light')
    setRejected(false)
    setDraft(value)
  }

  // 文章を選んでいるだけのときは、書く状態にしない
  const handleClick = (event: MouseEvent) => {
    if ((event.target as Element).closest('button, a')) return
    if (window.getSelection()?.isCollapsed === false) return
    start()
  }

  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field) return
    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight}px`
  }, [draft])

  useEffect(() => {
    const field = fieldRef.current
    if (isEditing && field) {
      field.focus({ preventScroll: true })
      field.setSelectionRange(field.value.length, field.value.length)
      return
    }
    if (returnFocusRef.current) {
      returnFocusRef.current = false
      editRef.current?.focus({ preventScroll: true })
    }
  }, [isEditing])

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    const isCommit =
      event.key === 'Enter' && (lines ? event.metaKey || event.ctrlKey : !event.shiftKey)
    if (!isCommit && event.key !== 'Escape') return
    // Esc は書き直しだけを取りやめる（面は閉じない）
    event.preventDefault()
    event.stopPropagation()
    // 指の端末では、書き終えたあとに鉛筆へ焦点の枠を残さない
    returnFocusRef.current = !window.matchMedia('(pointer: coarse)').matches
    finish(isCommit)
  }

  if (isEditing) {
    return (
      <textarea
        ref={fieldRef}
        aria-label={label}
        rows={1}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={handleKeyDown}
        className={cn(
          BOX,
          'resize-none overflow-hidden bg-paper-sunken text-ink outline-none ring-1 ring-accent/60 focus-visible:outline-none',
          className,
        )}
      />
    )
  }

  return (
    <div
      onClick={handleClick}
      className={cn(
        BOX,
        'group/field relative whitespace-pre-line break-words transition-colors',
        !disabled && 'cursor-text lg:hover:bg-wash',
        className,
      )}
    >
      {children ?? value}
      {!disabled && (
        <button
          ref={editRef}
          type="button"
          aria-label={`${label}を直す`}
          onClick={start}
          className="pointer-events-none absolute right-1 top-1 flex size-7 items-center justify-center rounded-md bg-paper-raised text-sm text-ink-muted opacity-0 shadow-paper transition-opacity focus-visible:pointer-events-auto focus-visible:opacity-100 lg:group-hover/field:pointer-events-auto lg:group-hover/field:opacity-100"
        >
          <LuPencil aria-hidden />
        </button>
      )}
      {isRejected && (
        <span role="alert" className="block text-[13px] text-danger">
          {label}は空にできません
        </span>
      )}
    </div>
  )
}
