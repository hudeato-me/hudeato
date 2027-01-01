import { LuCheck, LuEllipsis, LuSlidersHorizontal, LuTrash2 } from 'react-icons/lu'
import { HapticButton } from '~/components/ui/haptic'
import { IconButton } from '~/components/ui/IconButton'
import { Menu } from '~/components/ui/Menu'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { haptic } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import type { WordSet } from '~/types'

export interface WordSetListProps {
  sets: WordSet[]
  selectedId: string | null
  isLoading: boolean
  /** 取得に失敗していて、中身が分からない */
  isUnavailable: boolean
  onSelect: (setId: string) => void
  onOpenSettings: (setId: string) => void
  onDelete: (setId: string) => void
}

/** セットの一覧。サイドバーの Popover とスマホのシートで共有する。 */
export function WordSetList({
  sets,
  selectedId,
  isLoading,
  isUnavailable,
  onSelect,
  onOpenSettings,
  onDelete,
}: WordSetListProps) {
  if (isLoading) {
    return (
      <SkeletonRegion className="space-y-1.5">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </SkeletonRegion>
    )
  }

  if (isUnavailable) {
    return (
      <p className="px-3 py-4 text-sm leading-relaxed text-ink-muted">セットを読み込めませんでした。</p>
    )
  }

  if (sets.length === 0) {
    return (
      <p className="px-3 py-4 text-sm leading-relaxed text-ink-muted">
        セットはまだありません。言葉を集める入れ物をつくりましょう。
      </p>
    )
  }

  return (
    <ul className="space-y-0.5">
      {sets.map((set) => {
        const isSelected = set.id === selectedId
        return (
          <li
            key={set.id}
            className={cn(
              'group flex items-center gap-1 rounded-control pr-1 transition-colors hover:bg-wash',
              isSelected && 'bg-wash',
            )}
          >
            <HapticButton
              aria-current={isSelected ? 'true' : undefined}
              onClick={() => {
                haptic('medium')
                onSelect(set.id)
              }}
              className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-control px-3 text-left"
            >
              <LuCheck
                aria-hidden
                className={cn('shrink-0 text-accent', !isSelected && 'invisible')}
              />
              <span className={cn('min-w-0 flex-1 truncate text-sm', isSelected && 'font-medium')}>
                {set.name}
              </span>
              <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                {set.wordCount ?? 0}語
              </span>
            </HapticButton>
            <Menu
              label={`「${set.name}」の操作`}
              align="end"
              trigger={(props) => (
                <IconButton
                  {...props}
                  size="sm"
                  label={`「${set.name}」の操作`}
                  icon={<LuEllipsis />}
                  // マウスのある環境では、行に触れたときだけ見せる
                  className="pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100 pointer-fine:aria-expanded:opacity-100"
                />
              )}
              items={[
                {
                  id: 'settings',
                  label: 'セットの設定',
                  icon: <LuSlidersHorizontal />,
                  onSelect: () => onOpenSettings(set.id),
                },
                {
                  id: 'delete',
                  label: '削除',
                  icon: <LuTrash2 />,
                  tone: 'danger',
                  onSelect: () => onDelete(set.id),
                },
              ]}
            />
          </li>
        )
      })}
    </ul>
  )
}
