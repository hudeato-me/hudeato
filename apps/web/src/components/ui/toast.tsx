import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useOverlayHost } from '~/hooks/use-overlay-host'

// 通知の置き場と呼び出し口。見た目と動きは toast-viewport にあり、最初の表示で読む
// （動きの部品を、通知を使わない画面の読み込みに含めない）

export interface ToastOptions {
  message: string
  tone?: 'neutral' | 'success' | 'danger'
  /** 「取り消す」などの操作を1つ。押すとトーストは閉じる */
  action?: { label: string; onAction: () => void }
  /** 表示時間(ms)。既定は4秒、操作つきと失敗は7秒 */
  duration?: number
  /** 同じ id で呼ぶと、重ねずに差し替える */
  id?: string
  /** 時間切れや閉じる操作で消えたとき（操作ボタンを押したときは呼ばない） */
  onClose?: () => void
}

export interface ToastItem extends ToastOptions {
  id: string
  // 差し替えたときに表示時間を最初から数え直す
  revision: number
}

export interface ToastApi {
  show: (options: ToastOptions) => string
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

const loadViewport = () => import('./toast-viewport')
const ToastViewport = lazy(() => loadViewport().then((module) => ({ default: module.ToastViewport })))
/** 通知を出しやすい画面で、先に読んでおく */
export const preloadToasts = () => void loadViewport()

export const MAX_TOASTS = 3

export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast は ToastProvider の中で使ってください')
  return api
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [announcement, setAnnouncement] = useState('')
  const sequenceRef = useRef(0)

  // いま出ているもの。あふれた分の後始末を、状態の更新の外で行うために持つ
  const toastsRef = useRef<ToastItem[]>([])
  const apply = useCallback((next: ToastItem[]) => {
    toastsRef.current = next
    setToasts(next)
  }, [])

  const dismiss = useCallback(
    (id: string) => apply(toastsRef.current.filter((toast) => toast.id !== id)),
    [apply],
  )

  const show = useCallback((options: ToastOptions) => {
    sequenceRef.current += 1
    const revision = sequenceRef.current
    const id = options.id ?? `toast-${revision}`
    const toast = { ...options, id, revision }
    const current = toastsRef.current
    // 差し替えは同じ場所のまま中身を変える
    const next = current.some((item) => item.id === id)
      ? current.map((item) => (item.id === id ? toast : item))
      : [...current, toast]
    const evicted = next.slice(0, -MAX_TOASTS)
    apply(next.slice(-MAX_TOASTS))
    // 押し出されたものも、消えたことを知らせる
    evicted.forEach((item) => item.onClose?.())
    // 読み上げ領域は先に置いておき、中身だけを後から変えると確実に読まれる
    setAnnouncement('')
    setTimeout(() => {
      setAnnouncement(
        options.action ? `${options.message}（${options.action.label}の操作があります）` : options.message,
      )
    }, 50)
    return id
  }, [apply])

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss])

  // 一度出したら置いたままにする（最後の1枚が退く動きを見せる）
  const hasShownRef = useRef(false)
  hasShownRef.current ||= toasts.length > 0

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Announcer text={announcement} />
      {hasShownRef.current && (
        <Suspense fallback={null}>
          <ToastViewport toasts={toasts} dismiss={dismiss} />
        </Suspense>
      )}
    </ToastContext.Provider>
  )
}

/** 読み上げ。モーダルの外は読まれないので、いちばん手前の層に置く */
function Announcer({ text }: { text: string }) {
  const host = useOverlayHost()
  if (!host) return null
  return createPortal(
    <div role="status" aria-live="polite" className="sr-only">
      {text}
    </div>,
    host,
  )
}
