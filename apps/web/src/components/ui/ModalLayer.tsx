import { AnimatePresence, motion } from 'motion/react'
import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { createPortal } from 'react-dom'
import { useIsClient } from '~/hooks/use-is-client'
import { useKeyboardInset } from '~/hooks/use-keyboard-inset'
import { cn } from '~/lib/cn'
import { registerModal } from '~/lib/overlay-stack'
import { lockScroll } from '~/lib/scroll-lock'

export interface ModalLayerProps {
  open: boolean
  onClose: () => void
  /** false なら Esc と背景タップで閉じない（処理中など） */
  dismissible?: boolean
  labelledBy?: string
  describedBy?: string
  'aria-label'?: string
  /** 閉じたあとにフォーカスを戻す先。省略時は開く前の要素 */
  returnFocusRef?: { current: HTMLElement | null }
  /** 中身の配置（flex の指定） */
  className?: string
  children: ReactNode
  ref?: Ref<HTMLDialogElement>
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const focusableElements = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => element.tabIndex >= 0 && element.getClientRects().length > 0,
  )

/**
 * Dialog・Sheet の土台。ネイティブの dialog（背面の操作は不可になる）に、
 * 背面スクロールの固定・フォーカスの移動と復帰・Esc・閉じる動きを足す。
 * 開いた直後にフォーカスを置きたい要素には data-autofocus を付ける。
 */
export function ModalLayer(props: ModalLayerProps) {
  const isClient = useIsClient()
  if (!isClient) return null
  return createPortal(
    <AnimatePresence>{props.open && <ModalSurface key="modal" {...props} />}</AnimatePresence>,
    document.body,
  )
}

function ModalSurface({
  onClose,
  dismissible = true,
  labelledBy,
  describedBy,
  'aria-label': ariaLabel,
  returnFocusRef,
  className,
  children,
  ref,
}: ModalLayerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const pressedBackdropRef = useRef(false)
  const keyboardInset = useKeyboardInset()

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previousFocus = document.activeElement as HTMLElement | null
    dialog.showModal()
    // 同じ操作の中でフォーカスすると、iOS でもキーボードが開く
    const target = dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog
    target.focus({ preventScroll: true })
    const unlockScroll = lockScroll()
    const unregister = registerModal(dialog)

    return () => {
      unregister()
      unlockScroll()
      const active = document.activeElement
      const heldFocus = active === document.body || dialog.contains(active)
      if (dialog.open) dialog.close()
      // 閉じる間に別の場所へフォーカスが移っていたら、奪い返さない
      const returnTarget = returnFocusRef?.current ?? previousFocus
      if (heldFocus && returnTarget?.isConnected) returnTarget.focus({ preventScroll: true })
    }
  }, [returnFocusRef])

  const requestClose = () => {
    if (dismissible) onClose()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const dialog = event.currentTarget
    // 中に重ねて開いたもの（別のダイアログは body 直下）のキー操作は扱わない
    if (!dialog.contains(event.target as Node) || event.defaultPrevented) return

    if (event.key === 'Escape') {
      if (event.nativeEvent.isComposing) return
      // 中の Popover が開いていれば、ブラウザがそちらを先に閉じる
      if (dialog.querySelector(':popover-open')) return
      event.preventDefault()
      event.stopPropagation()
      requestClose()
      return
    }

    if (event.key === 'Tab') {
      // ブラウザの操作欄へ抜けないよう、端で折り返す
      const elements = focusableElements(dialog)
      if (elements.length === 0) {
        event.preventDefault()
        return
      }
      const first = elements[0]
      const last = elements[elements.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  // 中で始めた選択ドラッグを背景で離しても閉じないよう、押し始めの場所を覚える
  const handlePointerDown = (event: PointerEvent<HTMLDialogElement>) => {
    const target = event.target as HTMLElement
    pressedBackdropRef.current = target === event.currentTarget || 'backdrop' in target.dataset
  }

  return (
    <motion.dialog
      ref={(element: HTMLDialogElement | null) => {
        dialogRef.current = element
        if (typeof ref === 'function') ref(element)
        else if (ref) ref.current = element
      }}
      tabIndex={-1}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-label={ariaLabel}
      aria-modal="true"
      // 閉じる動きが終わるまで要素を残すため、AnimatePresence に終了の合図を渡す
      initial="closed"
      animate="open"
      exit="closed"
      variants={{ open: {}, closed: {} }}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onClick={(event) => {
        const target = event.target as HTMLElement
        const isBackdrop = target === event.currentTarget || 'backdrop' in target.dataset
        if (isBackdrop && pressedBackdropRef.current) requestClose()
      }}
      // input[type=file] の cancel も伝わってくるため、dialog 自身のものだけを扱う
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        requestClose()
      }}
      className={cn(
        'fixed inset-0 z-[200] m-0 flex h-full max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-ink outline-none backdrop:bg-transparent',
        className,
      )}
      style={{ paddingBottom: keyboardInset || undefined }}
    >
      <motion.div
        data-backdrop
        aria-hidden="true"
        variants={{ open: { opacity: 1 }, closed: { opacity: 0 } }}
        transition={{ duration: 0.2 }}
        className="absolute inset-0 bg-scrim"
      />
      {children}
    </motion.dialog>
  )
}
