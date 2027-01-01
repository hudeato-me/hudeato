import { WORD_FIELDS, type PresetExample, type WordSetPreset } from '@hudeato/schema'
import { useState, type KeyboardEvent } from 'react'
import { PaperCard } from '~/components/motion/PaperCard'
import { Phrases } from '~/components/ui/Phrases'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'

// 裏に並べる項目の数。1枚の紙に収まる量にする
const MAX_BACK_FIELDS = 3

const backFields = (preset: WordSetPreset, example: PresetExample) =>
    preset.visibleFields
        .filter((key) => !['meaning', 'partOfSpeech', 'phonetic', 'source'].includes(key))
        .flatMap((key) => {
            const value = example[key as keyof PresetExample]
            return value ? [{ key, label: WORD_FIELDS[key].label, value }] : []
        })
        .slice(0, MAX_BACK_FIELDS)

const wordSizeClass = (text: string) => {
    const length = Array.from(text).length
    if (length <= 6) return 'text-5xl'
    if (length <= 12) return 'text-4xl'
    return 'text-3xl'
}

/** 例の言葉のカード。押すと裏返って意味が出る */
export function ExampleCard({
    preset,
    example,
    onFlip,
}: {
    preset: WordSetPreset
    example: PresetExample
    onFlip?: () => void
}) {
    const [isFlipped, setFlipped] = useState(false)
    const flip = () => {
        haptic('light')
        setFlipped((current) => !current)
        onFlip?.()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        flip()
    }

    return (
        <>
            <PaperCard
                role="button"
                tabIndex={0}
                aria-pressed={isFlipped}
                data-flip-card
                onClick={flip}
                onKeyDown={handleKeyDown}
                flipped={isFlipped}
                thickness={2}
                className="h-full w-full cursor-pointer select-none rounded-card"
                faceClassName="flex h-full flex-col items-center justify-center overflow-hidden p-7 text-center"
                back={
                    <div className="flex w-full flex-col items-center">
                        <p className="font-word text-lg text-ink-muted">{example.text}</p>
                        <p className="mt-3 text-phrase text-xl leading-relaxed">
                            <Phrases text={example.meaning} />
                        </p>
                        {(example.partOfSpeech || example.phonetic) && (
                            <p className="mt-2 text-[13px] text-ink-muted">
                                {[example.partOfSpeech, example.phonetic].filter(Boolean).join('　')}
                            </p>
                        )}
                        <dl className="mt-5 w-full space-y-2.5 border-t border-line pt-4 text-left text-[13px] leading-relaxed">
                            {backFields(preset, example).map((field) => (
                                <div key={field.key} className="flex gap-3">
                                    <dt className="w-24 shrink-0 text-ink-muted">{field.label}</dt>
                                    <dd className="min-w-0 flex-1 text-ink-soft">
                                        <Phrases text={field.value ?? ''} />
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                }
            >
                <p className={cn('max-w-full break-words font-brush leading-tight', wordSizeClass(example.text))}>
                    {example.text}
                </p>
                <p className="mt-8 text-[13px] text-ink-muted">
                    <span className="pointer-coarse:hidden">クリック</span>
                    <span className="hidden pointer-coarse:inline">タップ</span>
                    して裏返す
                </p>
            </PaperCard>
            <span role="status" className="sr-only">
                {isFlipped ? `意味: ${example.meaning}` : ''}
            </span>
        </>
    )
}
