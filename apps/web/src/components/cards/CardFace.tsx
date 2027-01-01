import type { Card, QuizDirection } from '@hudeato/schema'
import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { LuPencil, LuVolume2 } from 'react-icons/lu'
import { Button } from '~/components/ui/Button'
import { IconButton } from '~/components/ui/IconButton'
import { Kbd } from '~/components/ui/Kbd'
import { Phrases } from '~/components/ui/Phrases'
import { FitWord } from '~/components/word/FitWord'
import { cn } from '~/lib/cn'
import { isWordSide, sideTexts, type CardSide } from './card-text'

const textSize = (text: string, isSingle: boolean) => {
    if (isSingle && text.length <= 10) return 'text-5xl leading-tight'
    if (isSingle && text.length <= 24) return 'text-3xl leading-snug'
    if (text.length <= 60) return 'text-2xl leading-relaxed'
    return 'text-lg leading-relaxed'
}

/** カードの片面。収まらないぶんは隠し、全文を別の面で読む（めくる操作と競合させない） */
export function CardFace({
    card,
    direction,
    side,
    onSpeak,
    onEdit,
    onReadAll,
}: {
    card: Card
    direction: QuizDirection
    side: CardSide
    onSpeak: () => void
    onEdit: () => void
    onReadAll: () => void
}) {
    const isWord = isWordSide(direction, side)
    const texts = sideTexts(card, direction, side)
    const first = card.meanings[0]
    const note = side === 'back' ? first?.example : null
    const bodyRef = useRef<HTMLDivElement>(null)
    const [isOverflowing, setOverflowing] = useState(false)

    useLayoutEffect(() => {
        const body = bodyRef.current
        if (!body) return
        // 観測の最初の通知（レイアウトの後・描く前）で測る。ここで直接読むと、めくる操作の中で計算させる
        const observer = new ResizeObserver(() =>
            flushSync(() => setOverflowing(body.scrollHeight > body.clientHeight + 1)),
        )
        observer.observe(body)
        return () => observer.disconnect()
    }, [texts])

    return (
        <div className="flex h-full min-h-0 flex-col p-5 lg:p-7">
            <div className="flex min-h-11 items-center justify-between gap-3">
                <p className="min-w-0 truncate text-[13px] text-ink-muted">
                    {[side === 'front' ? null : isWord ? '言葉' : '意味', first?.partOfSpeech]
                        .filter(Boolean)
                        .join('　')}
                </p>
                <IconButton label="読み上げる" icon={<LuVolume2 />} onClick={onSpeak} className="-mr-2" />
            </div>
            <div
                ref={bodyRef}
                className={cn(
                    '@container flex min-h-0 flex-1 flex-col items-center overflow-hidden text-center',
                    isOverflowing ? '[mask-image:linear-gradient(#000_75%,transparent)]' : 'justify-center',
                )}
            >
                {texts.map((text, index) => (
                    <p
                        key={index}
                        className={cn(
                            'max-w-full break-words py-1 text-ink',
                            textSize(text, texts.length === 1),
                            isWord ? 'font-word' : 'text-phrase',
                        )}
                    >
                        {isWord ? <FitWord text={text} /> : <Phrases text={text} />}
                    </p>
                ))}
                {note && (
                    <p className="mt-4 max-w-full break-words text-sm leading-relaxed text-ink-muted">
                        <Phrases text={note} />
                    </p>
                )}
            </div>
            <div className="flex min-h-11 items-center justify-between gap-2">
                {isOverflowing ? (
                    <Button variant="ghost" size="sm" onClick={onReadAll} className="-ml-3">
                        全文を読む
                    </Button>
                ) : (
                    <p className="text-xs text-ink-muted">
                        <span className="lg:hidden">タップで裏返す</span>
                        <span className="max-lg:hidden">
                            <Kbd>Space</Kbd> で裏返す
                        </span>
                    </p>
                )}
                {side === 'back' && (
                    <Button variant="ghost" size="sm" icon={<LuPencil aria-hidden />} onClick={onEdit} className="-mr-2">
                        直す
                        <Kbd>E</Kbd>
                    </Button>
                )}
            </div>
        </div>
    )
}
