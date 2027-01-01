import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { haptic } from '~/lib/haptic'

// 指を置いたまま選択肢をなぞり、離した所で決める。
// 中の選択肢には data-choice を付け、囲みには touch-action: none を指定する

// 指で決めた直後に届く click は数えない
const CLICK_AFTER_RELEASE_MS = 500

const choiceAt = (container: Element, x: number, y: number) => {
    const choice = document.elementFromPoint(x, y)?.closest('[data-choice]')
    return choice && container.contains(choice) ? choice.getAttribute('data-choice') : null
}

export function useSlideSelect({ enabled, onCommit }: { enabled: boolean; onCommit: (choice: string) => void }) {
    const [armed, setArmed] = useState<string | null>(null)
    const pressRef = useRef<{ pointerId: number; armed: string | null; toggle: HTMLInputElement | null } | null>(null)
    const releasedAtRef = useRef(Number.NEGATIVE_INFINITY)

    const disarm = () => {
        pressRef.current = null
        setArmed(null)
    }

    useEffect(() => {
        if (!enabled) disarm()
    }, [enabled])

    return {
        armed,
        /** click が指の操作の後始末なら true（もう決めてある） */
        isReleaseClick: () => performance.now() - releasedAtRef.current < CLICK_AFTER_RELEASE_MS,
        handlers: {
            onPointerDown(event: PointerEvent<HTMLElement>) {
                // マウスは普通のクリックで選ぶ
                if (!enabled || event.pointerType === 'mouse' || !event.isPrimary) return
                const target = event.target as Element
                const choice = target.closest('[data-choice]')?.getAttribute('data-choice')
                if (!choice) return
                pressRef.current = {
                    pointerId: event.pointerId,
                    armed: choice,
                    toggle: target instanceof HTMLInputElement ? target : null,
                }
                setArmed(choice)
            },
            onPointerMove(event: PointerEvent<HTMLElement>) {
                const press = pressRef.current
                if (press?.pointerId !== event.pointerId) return
                const choice = choiceAt(event.currentTarget, event.clientX, event.clientY)
                if (choice === press.armed) return
                press.armed = choice
                setArmed(choice)
                if (!choice) return
                haptic('light')
                // iOS は指を置いたままのスイッチの向きが変わると、つまみが動いて鳴る
                if (press.toggle) {
                    press.toggle.style.direction = press.toggle.style.direction === 'rtl' ? 'ltr' : 'rtl'
                }
            },
            onPointerUp(event: PointerEvent<HTMLElement>) {
                if (pressRef.current?.pointerId !== event.pointerId) return
                const choice = choiceAt(event.currentTarget, event.clientX, event.clientY)
                disarm()
                releasedAtRef.current = performance.now()
                if (choice) onCommit(choice)
            },
            onPointerCancel: disarm,
        },
    }
}
