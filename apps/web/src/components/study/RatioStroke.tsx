import { BrushStroke } from '~/components/motion/BrushStroke'
import { cn } from '~/lib/cn'

interface RatioStrokeProps {
    ratio: number
    /** 画面に出たときに引く */
    drawOnMount?: boolean
    /** 大きさは h-* で指定する */
    className?: string
}

/** 正解の割合。下書きの薄い線を敷き、少ない割合でも全体の中の長さとして読めるようにする */
export function RatioStroke({ ratio, drawOnMount, className }: RatioStrokeProps) {
    return (
        <span className={cn('relative block', className)}>
            <BrushStroke variant="progress" className="absolute inset-0 h-full text-ink/10" />
            <BrushStroke
                variant="progress"
                progress={ratio}
                drawOnMount={drawOnMount}
                className="absolute inset-0 h-full text-success"
            />
        </span>
    )
}
