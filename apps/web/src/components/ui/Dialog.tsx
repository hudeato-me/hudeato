import { motion, useIsPresent } from 'motion/react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { LuX } from 'react-icons/lu'
import { cn } from '~/lib/cn'
import { lastPressPoint, OFFSET, SCALE, TRANSITION } from '~/lib/motion'
import { Button } from './Button'
import { IconButton } from './IconButton'
import { ModalLayer, useModalInstant } from './ModalLayer'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  /** 操作ボタン。右端が主となる操作 */
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  dismissible?: boolean
  hideCloseButton?: boolean
  returnFocusRef?: { current: HTMLElement | null }
  children?: ReactNode
}

const SIZES = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl' }

const panelVariants = {
  closed: { opacity: 0, scale: SCALE.dialog, y: OFFSET.dialog },
  open: (instant: boolean) => ({
    opacity: 1,
    scale: 1,
    y: 0,
    transition: instant ? TRANSITION.instant : TRANSITION.enter,
  }),
  // 出は入りより短く、動く量も小さい
  exit: (instant: boolean) => ({
    opacity: 0,
    scale: SCALE.dialogExit,
    y: OFFSET.dialogExit,
    transition: instant ? TRANSITION.instant : TRANSITION.exit,
  }),
}

/** 押した場所から出て、そこへ帰るように見せる面 */
function DialogPanel({ className, children }: { className: string; children: ReactNode }) {
  const instant = useModalInstant()
  const panelRef = useRef<HTMLDivElement>(null)
  const isPresent = useIsPresent()

  // 大きさを測るのは dialog が開いたあと（親の layout effect より後）
  useEffect(() => {
    const panel = panelRef.current
    const point = lastPressPoint()
    if (!panel || !point || !isPresent) return
    // 動き出す前の縮んだ大きさではなく、置かれる場所を基準にする
    const left = (window.innerWidth - panel.offsetWidth) / 2
    const top = (window.innerHeight - panel.offsetHeight) / 2
    panel.style.transformOrigin = `${point.x - left}px ${point.y - top}px`
    // 開いた瞬間の位置だけを使う
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <motion.div ref={panelRef} variants={panelVariants} custom={instant} className={className}>
      {children}
    </motion.div>
  )
}

/** 画面中央のダイアログ。確認や短い入力に使う。 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  footer,
  size = 'sm',
  dismissible = true,
  hideCloseButton = false,
  returnFocusRef,
  children,
}: DialogProps) {
  const titleId = useId()
  const descriptionId = useId()

  return (
    <ModalLayer
      open={open}
      onClose={onClose}
      dismissible={dismissible}
      labelledBy={titleId}
      describedBy={description ? descriptionId : undefined}
      returnFocusRef={returnFocusRef}
      className="items-center justify-center p-4"
    >
      <DialogPanel
        className={cn(
          'relative flex max-h-full w-full flex-col rounded-card bg-paper-raised shadow-overlay',
          SIZES[size],
        )}
      >
        <div className="flex items-start gap-3 px-6 pt-5">
          <div className="min-w-0 flex-1 pt-1">
            <h2 id={titleId} className="text-phrase text-[17px] font-medium leading-snug">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="text-phrase mt-2 text-sm leading-relaxed text-ink-muted">
                {description}
              </p>
            )}
          </div>
          {!hideCloseButton && dismissible && (
            <IconButton label="閉じる" icon={<LuX />} onClick={onClose} className="-mr-3 -mt-1" />
          )}
        </div>
        {children ? (
          <div className="min-h-0 overflow-y-auto overscroll-contain px-6 pt-4">{children}</div>
        ) : null}
        {footer ? (
          <div className="flex flex-wrap justify-end gap-2 px-6 pb-5 pt-5">{footer}</div>
        ) : (
          <div className="h-5 shrink-0" />
        )}
      </DialogPanel>
    </ModalLayer>
  )
}

export interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description?: ReactNode
  /** 起きることをそのまま書く（「削除する」など） */
  confirmLabel: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
  loading?: boolean
}

/** 取り返しのつかない操作の確認。やめる側を最初にフォーカスする。 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel = 'やめる',
  tone = 'primary',
  loading = false,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      hideCloseButton
      dismissible={!loading}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading} data-autofocus>
            {cancelLabel}
          </Button>
          <Button
            variant={tone}
            onClick={onConfirm}
            loading={loading}
            haptic={tone === 'danger' ? 'heavy' : 'medium'}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  )
}
