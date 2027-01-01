import type { Card } from '@hudeato/schema'
import { useState } from 'react'
import { LuChevronRight, LuUndo2 } from 'react-icons/lu'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { QuizExplainSheet } from '~/components/quiz/QuizExplainSheet'
import { Button } from '~/components/ui/Button'
import { Kbd } from '~/components/ui/Kbd'
import { HapticButton } from '~/components/ui/haptic'
import { useHotkeys } from '~/hooks/use-hotkeys'

/** 単語帳の結果。まだの言葉があれば、それだけをもう一度めくるのが次の一手 */
export function CardResult({
    wordSetId,
    total,
    missed,
    onRetry,
    onRestart,
    onUndo,
    onBack,
}: {
    wordSetId: string
    total: number
    /** 「まだ」に送った紙 */
    missed: Card[]
    onRetry: () => void
    onRestart: () => void
    onUndo: () => void
    onBack: () => void
}) {
    const [openWordId, setOpenWordId] = useState<string | null>(null)
    const known = total - missed.length
    const primary = missed.length > 0 ? onRetry : onBack

    useHotkeys({ enter: primary, z: onUndo, escape: onBack })

    return (
        <div className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-12">
            <section className="pt-2 lg:sticky lg:top-8">
                <h1 className="text-sm text-ink-muted">{total}枚めくりました</h1>
                <p className="mt-2 text-ink">
                    <span className="text-5xl font-medium tabular-nums">{known}</span>
                    <span className="ml-2 text-lg text-ink-muted">枚 覚えていました</span>
                </p>
                <BrushStroke
                    variant="progress"
                    progress={total > 0 ? known / total : 0}
                    drawOnMount
                    className="mt-3 h-2.5 text-success"
                />
                <p className="text-phrase mt-3 text-sm leading-relaxed text-ink-soft">
                    {missed.length === 0
                        ? 'ぜんぶ覚えていました。'
                        : `まだの${missed.length}枚は、続けてもう一度めくると残りやすくなります。`}
                </p>
                <div className="z-10 flex flex-col gap-2 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:mx-auto max-lg:max-w-[430px] max-lg:border-t max-lg:border-line max-lg:bg-paper max-lg:px-4 max-lg:pt-3 max-lg:pb-(--immersive-pad-bottom) lg:mt-6">
                    <Button size="lg" block haptic="medium" onClick={primary}>
                        {missed.length > 0 ? `まだの${missed.length}枚をもう一度` : '学習に戻る'}
                        <Kbd combo="enter" inverse />
                    </Button>
                    <div className="flex gap-2">
                        <Button variant="secondary" block icon={<LuUndo2 aria-hidden />} onClick={onUndo}>
                            1枚戻す
                            <Kbd>Z</Kbd>
                        </Button>
                        <Button variant="ghost" block onClick={missed.length > 0 ? onBack : onRestart}>
                            {missed.length > 0 ? '学習に戻る' : 'もう一周する'}
                        </Button>
                    </div>
                </div>
            </section>

            {missed.length > 0 && (
                <section aria-labelledby="missed-heading" className="mt-6 max-lg:pb-36 lg:mt-0">
                    <h2 id="missed-heading" className="mb-2 text-sm text-ink-muted">
                        まだの言葉
                    </h2>
                    <ul className="divide-y divide-line border-t border-line">
                        {missed.map((card) => (
                            <li key={card.wordId}>
                                <HapticButton
                                    onClick={() => setOpenWordId(card.wordId)}
                                    className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-wash active:bg-wash-strong lg:rounded-control lg:px-3"
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate font-word text-lg text-ink">{card.text}</span>
                                        <span className="block truncate text-[13px] text-ink-soft">
                                            {card.meanings[0]?.meaning}
                                        </span>
                                    </span>
                                    <LuChevronRight aria-hidden className="shrink-0 text-ink-muted" />
                                </HapticButton>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            <QuizExplainSheet wordSetId={wordSetId} wordId={openWordId} onClose={() => setOpenWordId(null)} />
        </div>
    )
}
