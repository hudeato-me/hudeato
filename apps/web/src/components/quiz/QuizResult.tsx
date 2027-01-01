import type { QuizDirection } from '@hudeato/schema'
import { useState } from 'react'
import { LuCheck, LuChevronRight, LuRotateCcw } from 'react-icons/lu'
import { RatioStroke } from '~/components/study/RatioStroke'
import { Button } from '~/components/ui/Button'
import { Kbd } from '~/components/ui/Kbd'
import { HapticButton } from '~/components/ui/haptic'
import { useHotkeys } from '~/hooks/use-hotkeys'
import { cn } from '~/lib/cn'
import type { QuizSessionItem } from '~/types'
import { QuizExplainSheet } from './QuizExplainSheet'

export interface ResultAction {
    label: string
    onAction: () => void
}

const messageFor = (missed: number, total: number) => {
    if (missed === 0) return 'ぜんぶ覚えていました。'
    if (missed <= total / 2) return `あと${missed}問。もう一度確かめると、残りやすくなります。`
    return '出会い直した言葉は、次に思い出しやすくなります。'
}

/** クイズの結果。いちばん次にすることを1つだけ目立たせる */
export function QuizResult({
    wordSetId,
    title,
    items,
    direction,
    primary,
    secondary,
    back,
}: {
    wordSetId: string
    title: string
    items: QuizSessionItem[]
    direction: QuizDirection
    primary: ResultAction
    secondary?: ResultAction
    /** 「学習に戻る」。primary が戻る操作なら省く */
    back?: ResultAction
}) {
    const [openWordId, setOpenWordId] = useState<string | null>(null)
    const total = items.length
    const correct = items.filter((item) => item.correct).length
    const isWordPrompt = direction === 'wordToMeaning'

    useHotkeys({ enter: primary.onAction, ...(back ? { escape: back.onAction } : {}) })

    return (
        <div className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-12">
            <section className="pt-2 lg:sticky lg:top-8">
                <h1 className="text-sm text-ink-muted">{title}</h1>
                <p className="mt-2 text-ink">
                    <span className="text-5xl font-medium tabular-nums">{correct}</span>
                    <span className="ml-2 text-lg text-ink-muted tabular-nums">/ {total}問 正解</span>
                </p>
                <RatioStroke ratio={total > 0 ? correct / total : 0} drawOnMount className="mt-3 h-2.5" />
                <p className="text-phrase mt-3 text-sm leading-relaxed text-ink-soft">
                    {messageFor(total - correct, total)}
                </p>
                {/* スマホでは親指の届く下端に、いつも見えるように置く */}
                <div className="z-10 flex flex-col gap-2 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:mx-auto max-lg:max-w-[430px] max-lg:border-t max-lg:border-line max-lg:bg-paper max-lg:px-4 max-lg:pt-3 max-lg:pb-(--immersive-pad-bottom) lg:mt-6">
                    <Button size="lg" block onClick={primary.onAction} haptic="medium">
                        {primary.label}
                        <Kbd combo="enter" inverse />
                    </Button>
                    <div className="flex gap-2">
                        {secondary && (
                            <Button variant="secondary" block onClick={secondary.onAction}>
                                {secondary.label}
                            </Button>
                        )}
                        {back && (
                            <Button variant="ghost" block onClick={back.onAction}>
                                {back.label}
                            </Button>
                        )}
                    </div>
                </div>
            </section>

            <ul className="mt-6 divide-y divide-line border-t border-line max-lg:pb-36 lg:mt-0 lg:border-t-0">
                {items.map((item, index) => (
                    <li key={`${item.meaningId}-${index}`}>
                        <HapticButton
                            onClick={() => setOpenWordId(item.wordId)}
                            className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-wash active:bg-wash-strong lg:rounded-control lg:px-3"
                        >
                            <span
                                className={cn(
                                    'flex size-7 shrink-0 items-center justify-center rounded-full',
                                    item.correct ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
                                )}
                            >
                                {item.correct ? <LuCheck aria-hidden /> : <LuRotateCcw aria-hidden />}
                                <span className="sr-only">{item.correct ? '正解' : 'もう一度'}</span>
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className={cn('block truncate text-ink', isWordPrompt ? 'font-word text-lg' : 'text-sm')}>
                                    {item.prompt}
                                </span>
                                <span
                                    className={cn(
                                        'block truncate text-ink-soft',
                                        isWordPrompt ? 'text-[13px]' : 'font-word text-base',
                                    )}
                                >
                                    {item.correctText}
                                </span>
                                {!item.correct && item.selectedText && (
                                    <span className="block truncate text-xs text-ink-muted">
                                        選んだ答え: {item.selectedText}
                                    </span>
                                )}
                            </span>
                            <LuChevronRight aria-hidden className="shrink-0 text-ink-muted" />
                        </HapticButton>
                    </li>
                ))}
            </ul>

            <QuizExplainSheet wordSetId={wordSetId} wordId={openWordId} onClose={() => setOpenWordId(null)} />
        </div>
    )
}
