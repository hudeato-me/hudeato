import { motion } from 'motion/react'
import { HapticButton } from '~/components/ui/haptic'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { chromeTransition, SPRING_SNAP } from '~/lib/motion'

/** 入り切りの操作。押せる範囲は 44px を保つ */
export function Switch({
    label,
    checked,
    onChange,
}: {
    label: string
    checked: boolean
    onChange: (next: boolean) => void
}) {
    return (
        <HapticButton
            role="switch"
            aria-checked={checked}
            aria-label={label}
            onClick={() => {
                haptic('light')
                onChange(!checked)
            }}
            className="relative flex h-11 w-12 shrink-0 items-center justify-center rounded-full"
        >
            <span
                className={cn(
                    'flex h-7 w-12 rounded-full p-0.5 transition-colors duration-150',
                    // 切の状態も紙と見分けられる濃さにする
                    checked ? 'justify-end bg-ink' : 'justify-start bg-ink-faint',
                )}
            >
                <motion.span
                    layout
                    transition={chromeTransition(SPRING_SNAP)}
                    className="size-6 rounded-full bg-paper-raised shadow-paper"
                />
            </span>
        </HapticButton>
    )
}
