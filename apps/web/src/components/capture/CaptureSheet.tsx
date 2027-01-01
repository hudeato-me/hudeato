import { useRef } from 'react'
import { LuCheck, LuChevronDown, LuX } from 'react-icons/lu'
import { IconButton } from '~/components/ui/IconButton'
import { Menu } from '~/components/ui/Menu'
import { Sheet } from '~/components/ui/Sheet'
import { useIsDesktop } from '~/hooks/use-media-query'
import { useContentContext } from '~/lib/content-context'
import { CaptureForm } from './CaptureForm'
import { CollectedList } from './CollectedList'
import type { CaptureSession } from './use-capture-session'

export interface CaptureSheetProps {
  open: boolean
  onClose: () => void
  /** この面で集める先のセット */
  setId: string | null
  onChangeSet: (setId: string) => void
  /** 集めた言葉の詳細を開く */
  onOpenWord: (wordId: string, setId: string) => void
  session: CaptureSession
}

/** 言葉を集める面。スマホは下からのシート、広い画面は右のパネル */
export function CaptureSheet({
  open,
  onClose,
  setId,
  onChangeSet,
  onOpenWord,
  session,
}: CaptureSheetProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { wordSets } = useContentContext()
  const isDesktop = useIsDesktop()
  const setName = wordSets.find((set) => set.id === setId)?.name ?? ''

  return (
    // 広い画面は後ろを暗くしない（集めた紙片が、明るいままの一覧やホームへ移る）
    <Sheet open={open} onClose={onClose} title="言葉を集める" hideTitle dim={!isDesktop}>
      {/* スマホは集めた言葉を入力欄の上に積み、続けて集めても入力欄が動かないようにする */}
      {setId && (
        <div data-capture className="flex flex-col">
          <div className="-mt-1 flex items-center gap-2 lg:mt-2">
            <div className="flex min-w-0 flex-1 items-center text-sm text-ink-muted">
              <Menu
                label="集める先のセット"
                align="start"
                trigger={(triggerProps) => (
                  <button
                    {...triggerProps}
                    type="button"
                    className="-ml-2 flex min-h-11 min-w-0 items-center gap-1 rounded-control px-2 text-ink active:bg-wash lg:hover:bg-wash"
                  >
                    <span className="truncate">{setName}</span>
                    <LuChevronDown aria-hidden className="shrink-0 text-ink-muted" />
                  </button>
                )}
                items={wordSets.map((set) => ({
                  id: set.id,
                  label: set.name,
                  trailing: set.id === setId ? <LuCheck aria-label="選択中" /> : undefined,
                  onSelect: () => {
                    onChangeSet(set.id)
                    // 選んだらすぐ打ち続けられるようにする
                    requestAnimationFrame(() => inputRef.current?.focus())
                  },
                }))}
              />
              <span className="shrink-0">に集める</span>
            </div>
            <IconButton label="閉じる" icon={<LuX />} onClick={onClose} className="-mr-3" />
          </div>

          <div className="max-lg:order-1">
            <CaptureForm
              inputRef={inputRef}
              setId={setId}
              session={session}
              onOpenWord={(wordId) => onOpenWord(wordId, setId)}
            />
          </div>
          <CollectedList session={session} onOpenWord={onOpenWord} />
        </div>
      )}
    </Sheet>
  )
}
