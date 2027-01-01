import { AnimatePresence, motion } from 'motion/react'
import { LuCheck, LuTrash2, LuX } from 'react-icons/lu'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { Button } from '~/components/ui/Button'
import { IconButton } from '~/components/ui/IconButton'
import type { BulkProgress } from '~/hooks/use-bulk-words'
import { chromeTransition, OFFSET, SPRING_UI, TRANSITION } from '~/lib/motion'

/** 選んだ言葉への操作。スマホは下部ナビの上、デスクトップは一覧の下端に貼りつく */
export function BulkBar({
  open,
  count,
  loadedCount,
  progress,
  onSelectAll,
  onMaster,
  onDelete,
  onCancel,
  onClose,
}: {
  open: boolean
  count: number
  /** 読み込み済みで、選べる数 */
  loadedCount: number
  progress: BulkProgress | null
  onSelectAll: () => void
  onMaster: () => void
  onDelete: () => void
  onCancel: () => void
  onClose: () => void
}) {
  return (
    <AnimatePresence>
      {(open || progress) && (
        <motion.div
          role="toolbar"
          aria-label="選んだ言葉の操作"
          initial={{ opacity: 0, y: OFFSET.toast }}
          animate={{ opacity: 1, y: 0, transition: chromeTransition(SPRING_UI) }}
          exit={{ opacity: 0, y: OFFSET.toast / 2, transition: chromeTransition(TRANSITION.exit) }}
          className="fixed inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)_+_4.75rem)] z-30 mx-auto max-w-[406px] rounded-card border border-line-strong bg-paper-raised p-2 shadow-float lg:sticky lg:inset-x-auto lg:bottom-4 lg:mt-3 lg:max-w-none"
        >
          {progress ? (
            <div className="flex items-center gap-3 px-2">
              <div className="min-w-0 flex-1">
                <p role="status" className="text-sm tabular-nums">
                  {progress.label} {progress.finished}/{progress.total}
                </p>
                <BrushStroke
                  variant="progress"
                  progress={progress.finished / progress.total}
                  className="mt-1 h-1.5 text-ink"
                />
              </div>
              <Button variant="ghost" onClick={onCancel}>
                中止
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <IconButton label="選択をやめる" icon={<LuX />} onClick={onClose} />
              <p role="status" className="min-w-0 flex-1 truncate text-sm tabular-nums">
                {count}語<span className="max-sm:sr-only">を選択中</span>
              </p>
              <Button variant="ghost" size="sm" disabled={count >= loadedCount} onClick={onSelectAll}>
                すべて
              </Button>
              <Button variant="secondary" size="sm" disabled={count === 0} onClick={onMaster} icon={<LuCheck aria-hidden />}>
                覚えた
              </Button>
              <Button variant="secondary" size="sm" disabled={count === 0} onClick={onDelete} icon={<LuTrash2 aria-hidden />}>
                削除
              </Button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
