import { HapticButton } from '~/components/ui/haptic'
import { WordSlot } from '~/components/word/WordSlot'
import { haptic } from '~/lib/haptic'

interface RecentWordItemProps {
  wordId: string
  word: string
  meaning: string
  onClick?: () => void
}

export function RecentWordItem({ wordId, word, meaning, onClick }: RecentWordItemProps) {
  return (
    <HapticButton
      onClick={() => {
        haptic('medium')
        onClick?.()
      }}
      className="block w-full rounded-card border border-line bg-paper-raised px-5 py-4 text-left shadow-paper transition-[transform,background-color] hover:bg-paper-sunken active:scale-[0.99] motion-reduce:active:scale-100"
    >
      <div className="font-word text-xl leading-snug break-words">
        <WordSlot wordId={wordId}>{word}</WordSlot>
      </div>
      <p className="mt-1 truncate text-sm text-ink-muted">{meaning}</p>
    </HapticButton>
  )
}
