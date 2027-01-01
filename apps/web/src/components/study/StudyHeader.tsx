import type { ReactNode } from 'react'
import { LuX } from 'react-icons/lu'
import { IconButton } from '~/components/ui/IconButton'
import { Progress } from '~/components/ui/Progress'
import { useOnline } from '~/hooks/use-online'

/** 出題中・めくっている最中の上端。やめる・進み具合・その画面の切り替え */
export function StudyHeader({
    closeLabel,
    onClose,
    done,
    position,
    total,
    unit,
    actions,
}: {
    closeLabel: string
    onClose: () => void
    /** 終わった数（線の長さ） */
    done: number
    /** いま何番目か */
    position: number
    total: number
    unit: '問' | '枚'
    actions?: ReactNode
}) {
    const isOnline = useOnline()
    return (
        <header className="relative flex h-11 shrink-0 items-center gap-3">
            <IconButton label={closeLabel} icon={<LuX />} onClick={onClose} className="-ml-2.5" />
            <Progress
                value={done}
                max={total}
                label="進み具合"
                valueText={`${total}${unit}中${done}${unit}終わりました`}
                className="flex-1"
            />
            <span className="min-w-12 text-right text-[13px] tabular-nums text-ink-muted">
                {position} / {total}
            </span>
            {actions && <div className="-mr-2.5 flex">{actions}</div>}
            {!isOnline && (
                <p role="status" className="absolute inset-x-0 top-full z-10 text-center text-xs text-ink-muted">
                    オフラインです。記録はつながったら送ります
                </p>
            )}
        </header>
    )
}
