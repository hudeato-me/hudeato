import type { WordSetPreset } from '@hudeato/schema'
import { useEffect, useRef } from 'react'
import { HapticButton } from '~/components/ui/haptic'
import { haptic } from '~/lib/haptic'

/** どんな言葉を集めるかを選ぶ。1回押すと、その紙がそのまま大きなカードになる */
export function PresetPicker({
    presets,
    selectedId,
    onPick,
}: {
    presets: WordSetPreset[]
    selectedId: string | null
    onPick: (preset: WordSetPreset, from: DOMRect) => void
}) {
    const listRef = useRef<HTMLUListElement>(null)
    // 選び直しに戻ったときは、選んでいた紙から続ける
    useEffect(() => {
        listRef.current?.querySelector<HTMLElement>('[data-selected]')?.focus({ preventScroll: true })
    }, [])

    return (
        // 登録直後は、ログイン画面の紙がこの枠に移ってくる
        <ul ref={listRef} data-enter-target className="grid w-full gap-3 rounded-card sm:grid-cols-2">
            {presets.map((preset) => (
                <li key={preset.id} className="flex">
                    <HapticButton
                        // 戻ってきたときは、選んでいた紙にフォーカスを置く
                        data-selected={preset.id === selectedId || undefined}
                        onClick={(event) => {
                            haptic('light')
                            onPick(preset, event.currentTarget.getBoundingClientRect())
                        }}
                        className="paper-grain flex w-full items-start gap-4 rounded-card border border-line bg-paper-raised p-4 text-left shadow-paper transition-[border-color,transform] hover:border-line-strong active:scale-[0.98] motion-reduce:active:scale-100 sm:flex-col sm:p-5"
                    >
                        <span
                            aria-hidden="true"
                            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-wash font-word text-lg"
                        >
                            {preset.symbol}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block font-medium">{preset.name}</span>
                            <span className="mt-0.5 block text-[13px] text-ink-muted">
                                {preset.description}
                            </span>
                            <span className="mt-2 block truncate font-word text-[15px] text-ink-soft">
                                {preset.examples.map((example) => example.text).join('　')}
                            </span>
                        </span>
                    </HapticButton>
                </li>
            ))}
        </ul>
    )
}
