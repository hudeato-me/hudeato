import { AnimatePresence, motion, useIsPresent, type MotionValue } from 'motion/react'
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { createPortal } from 'react-dom'
import { useIsClient } from '~/hooks/use-is-client'
import { useKeyboardInset } from '~/hooks/use-keyboard-inset'
import { useSurfaceHistory } from '~/hooks/use-surface-history'
import { cn } from '~/lib/cn'
import { isKeyboardInput, TRANSITION } from '~/lib/motion'
import { hasOpenModal, registerModal } from '~/lib/overlay-stack'
import { lockScroll } from '~/lib/scroll-lock'

export interface ModalLayerProps {
  open: boolean
  onClose: () => void
  /** false なら Esc・背景タップ・「戻る」で閉じない（処理中など） */
  dismissible?: boolean
  labelledBy?: string
  describedBy?: string
  'aria-label'?: string
  /** 閉じたあとにフォーカスを戻す先。省略時は開く前の要素 */
  returnFocusRef?: { current: HTMLElement | null }
  /** 中身の配置（flex の指定） */
  className?: string
  /** URL で開閉する面は false。「戻る」は URL の側が受け持つ */
  historyManaged?: boolean
  /** 背景の濃さを中身の動き（シートの引き下げ）に合わせるときに渡す */
  backdropOpacity?: MotionValue<number>
  /** false なら背面を暗くしない（外側を押すと閉じるのは同じ） */
  dim?: boolean
  children: ReactNode
  ref?: Ref<HTMLDialogElement>
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const focusableElements = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => element.tabIndex >= 0 && element.getClientRects().length > 0,
  )

// 中の面が、動かすかどうかの判断を揃えるための値（キーボード起点なら true）
const ModalInstantContext = createContext(false)
export const useModalInstant = () => useContext(ModalInstantContext)

/** variants の関数に渡す。閉じる側は、閉じた操作がキーボードかで決まる */
export const modalFade = {
  closed: { opacity: 0 },
  open: (instant: boolean) => ({
    opacity: 1,
    transition: instant ? TRANSITION.instant : TRANSITION.enter,
  }),
  exit: (instant: boolean) => ({
    opacity: 0,
    transition: instant ? TRANSITION.instant : TRANSITION.exit,
  }),
}

/**
 * Dialog・Sheet の土台。ネイティブの dialog（背面の操作は不可になる）に、
 * 背面スクロールの固定・フォーカスの移動と復帰・Esc・「戻る」・閉じる動きを足す。
 * 閉じ始めた面はすぐ操作を受けなくなり、背面が触れるようになる。
 * 開いた直後にフォーカスを置きたい要素には data-autofocus を付ける。
 */
export function ModalLayer(props: ModalLayerProps) {
  const isClient = useIsClient()
  if (!isClient) return null
  // 退出の動きは、閉じる操作をした時点の起点で決める
  const instant = isKeyboardInput()
  return createPortal(
    <AnimatePresence custom={instant}>
      {props.open && <ModalSurface key="modal" {...props} />}
    </AnimatePresence>,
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
  historyManaged = true,
  backdropOpacity,
  dim = true,
  children,
  ref,
}: ModalLayerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const pressedBackdropRef = useRef(false)
  const keyboardInset = useKeyboardInset()
  const isPresent = useIsPresent()
  // 開いたときの起点。開いている間は変えない
  const [openedInstantly] = useState(isKeyboardInput)
  const openerRef = useRef<HTMLElement | null>(null)

  useSurfaceHistory(isPresent && historyManaged, () => {
    if (dismissible) onClose()
    return dismissible
  })

  // 閉じ始めたときにフォーカスを戻し終えたか
  const hasReturnedFocusRef = useRef(false)

  const returnFocus = (dialog: HTMLDialogElement, heldFocus: boolean) => {
    hasReturnedFocusRef.current = true
    const target = returnFocusRef?.current ?? openerRef.current
    // 閉じる間に別の場所へフォーカスが移っていたら、奪い返さない
    if (heldFocus && target?.isConnected) target.focus({ preventScroll: true })
    else if (dialog.contains(document.activeElement)) {
      ;(document.activeElement as HTMLElement).blur()
    }
  }

  const holdsFocus = (dialog: HTMLDialogElement) =>
    document.activeElement === document.body || dialog.contains(document.activeElement)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !isPresent) return
    // 閉じ始めに非モーダルへ移した面を開き直す場合がある
    if (dialog.open && !dialog.matches(':modal')) dialog.close()
    dialog.inert = false
    if (!dialog.open) {
      openerRef.current = document.activeElement as HTMLElement | null
      dialog.showModal()
      // 同じ操作の中でフォーカスすると、iOS でもキーボードが開く
      const target = dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog
      target.focus({ preventScroll: true })
    }
    hasReturnedFocusRef.current = false
    const unlockScroll = lockScroll()
    const unregister = registerModal(dialog)

    return () => {
      unregister()
      unlockScroll()
      dialog.inert = true
      // ほかにモーダルが無ければ、退出の動きを見せたまま背面を触れるようにする
      if (dialog.isConnected && !hasOpenModal()) {
        const heldFocus = holdsFocus(dialog)
        dialog.close()
        dialog.show()
        returnFocus(dialog, heldFocus)
      }
    }
    // 開閉のときだけ動かす（returnFocus は ref だけを読むので、古くならない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPresent])

  // 下にモーダルがある面などは、取り外すときに閉じてフォーカスを戻す
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    return () => {
      if (!dialog?.open) return
      const heldFocus = !hasReturnedFocusRef.current && holdsFocus(dialog)
      dialog.close()
      if (!hasReturnedFocusRef.current) returnFocus(dialog, heldFocus)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
    <ModalInstantContext.Provider value={openedInstantly}>
      <motion.dialog
        // overflow-hidden だと、画面の外から出てくる中身へのフォーカスで面ごとずれる
        ref={(element: HTMLDialogElement | null) => {
          dialogRef.current = element
          if (typeof ref === 'function') ref(element)
          else if (ref) ref.current = element
        }}
        tabIndex={-1}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-label={ariaLabel}
        aria-modal={isPresent || undefined}
        // 閉じる動きが終わるまで要素を残すため、AnimatePresence に終了の合図を渡す
        initial="closed"
        animate="open"
        exit="exit"
        variants={{ closed: {}, open: {}, exit: {} }}
        custom={openedInstantly}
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
          'fixed inset-0 z-[200] m-0 flex h-full max-h-none w-full max-w-none overflow-clip border-0 bg-transparent p-0 text-ink outline-none backdrop:bg-transparent',
          className,
        )}
        style={{ paddingBottom: keyboardInset || undefined }}
      >
        <motion.div
          aria-hidden="true"
          style={{ opacity: backdropOpacity }}
          className="pointer-events-none absolute inset-0"
        >
          <motion.div
            data-backdrop
            variants={modalFade}
            custom={openedInstantly}
            className={cn('pointer-events-auto absolute inset-0', dim && 'bg-scrim')}
          />
        </motion.div>
        {children}
      </motion.dialog>
    </ModalInstantContext.Provider>
  )
}
