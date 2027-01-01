import { HapticButton } from '~/components/ui/haptic'
import { haptic } from '~/lib/haptic'

interface RecentWordItemProps {
  word: string
  meaning: string
  onClick?: () => void
}

export function RecentWordItem({ word, meaning, onClick }: RecentWordItemProps) {
  return (
    <HapticButton
      onClick={() => {
        haptic('light')
        onClick?.()
      }}
      className="flex min-h-14 w-full flex-col justify-center gap-0.5 px-4 py-2 text-left transition-colors hover:bg-wash active:bg-wash-strong focus-visible:-outline-offset-2"
    >
      <span className="w-full truncate font-word text-[17px] leading-6">{word}</span>
      <span className="w-full truncate text-[13px] leading-5 text-ink-muted">{meaning}</span>
    </HapticButton>
  )
}
