import { AnimatePresence, motion } from 'motion/react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { LuCircleAlert, LuCircleCheck, LuX } from 'react-icons/lu'
import { useIsClient } from '~/hooks/use-is-client'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { EASE_BRUSH } from '~/lib/motion'
import { useTopModal } from '~/lib/overlay-stack'

export interface ToastOptions {
  message: string
  tone?: 'neutral' | 'success' | 'danger'
  /** 「取り消す」などの操作を1つ。押すとトーストは閉じる */
  action?: { label: string; onAction: () => void }
  /** 表示時間(ms)。既定は4秒、操作つきと失敗は7秒 */
  duration?: number
  /** 同じ id で呼ぶと、重ねずに差し替える */
  id?: string
}

interface ToastItem extends ToastOptions {
  id: string
  // 差し替えたときに表示時間を最初から数え直す
  revision: number
}

export interface ToastApi {
  show: (options: ToastOptions) => string
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

const MAX_TOASTS = 3

export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast は ToastProvider の中で使ってください')
  return api
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [announcement, setAnnouncement] = useState('')
  const sequenceRef = useRef(0)

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const show = useCallback((options: ToastOptions) => {
    sequenceRef.current += 1
    const revision = sequenceRef.current
    const id = options.id ?? `toast-${revision}`
    setToasts((current) =>
      [...current.filter((toast) => toast.id !== id), { ...options, id, revision }].slice(
        -MAX_TOASTS,
      ),
    )
    // 読み上げ領域は先に置いておき、中身だけを後から変えると確実に読まれる
    setAnnouncement('')
    setTimeout(() => {
      setAnnouncement(
        options.action ? `${options.message}（${options.action.label}の操作があります）` : options.message,
      )
    }, 50)
    return id
  }, [])

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport toasts={toasts} announcement={announcement} dismiss={dismiss} />
    </ToastContext.Provider>
  )
}

function ToastViewport({
  toasts,
  announcement,
  dismiss,
}: {
  toasts: ToastItem[]
  announcement: string
  dismiss: (id: string) => void
}) {
  const isClient = useIsClient()
  // モーダルの外は操作できなくなるため、開いている間は一番手前のダイアログの中に出す
  const topModal = useTopModal()
  if (!isClient) return null

  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)_+_6rem)] z-[300] flex flex-col items-center gap-2 px-4 lg:bottom-6"
    >
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <ToastCard key={`${toast.id}-${toast.revision}`} toast={toast} dismiss={dismiss} />
        ))}
      </AnimatePresence>
    </div>,
    topModal ?? document.body,
  )
}

function ToastCard({ toast, dismiss }: { toast: ToastItem; dismiss: (id: string) => void }) {
  const [isPaused, setIsPaused] = useState(false)
  const duration = toast.duration ?? (toast.action || toast.tone === 'danger' ? 7000 : 4000)
  const remainingRef = useRef(duration)

  // 触れている・フォーカスがある間は時間を止める（読んで押す時間を奪わない）
  useEffect(() => {
    if (isPaused) return
    const startedAt = Date.now()
    const timer = setTimeout(() => dismiss(toast.id), remainingRef.current)
    return () => {
      clearTimeout(timer)
      remainingRef.current = Math.max(1000, remainingRef.current - (Date.now() - startedAt))
    }
  }, [isPaused, dismiss, toast.id])

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.96, transition: { duration: 0.15 } }}
      transition={{ duration: 0.25, ease: EASE_BRUSH }}
      onPointerEnter={() => setIsPaused(true)}
      onPointerLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      className="pointer-events-auto flex min-h-13 w-full max-w-sm items-center gap-3 rounded-card bg-ink py-1.5 pl-4 pr-1.5 text-sm text-paper shadow-float"
    >
      {toast.tone === 'success' && (
        <LuCircleCheck aria-hidden className="shrink-0 text-lg text-[#8fd3ac]" />
      )}
      {toast.tone === 'danger' && (
        <LuCircleAlert aria-hidden className="shrink-0 text-lg text-[#ffa99c]" />
      )}
      <span className="min-w-0 flex-1 py-1.5 leading-snug">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            haptic('medium')
            toast.action?.onAction()
            dismiss(toast.id)
          }}
          className="h-10 shrink-0 rounded-full px-4 font-medium text-[#b9d3f2] transition-colors hover:bg-white/10 focus-visible:outline-[#b9d3f2]"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="通知を閉じる"
        onClick={() => dismiss(toast.id)}
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-full text-paper/70 transition-colors hover:bg-white/10 focus-visible:outline-paper',
        )}
      >
        <LuX aria-hidden />
      </button>
    </motion.div>
  )
}
