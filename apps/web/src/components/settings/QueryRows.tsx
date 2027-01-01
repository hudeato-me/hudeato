import { LuRotateCw } from 'react-icons/lu'
import { Button } from '~/components/ui/Button'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useOnline } from '~/hooks/use-online'

/** 一覧を読み込んでいる間の行 */
export function LoadingRows({ count = 2 }: { count?: number }) {
    return (
        <SkeletonRegion className="divide-y divide-line">
            {Array.from({ length: count }, (_, index) => (
                <div key={index} className="flex min-h-16 flex-col justify-center gap-2 px-4 lg:px-5">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-24" />
                </div>
            ))}
        </SkeletonRegion>
    )
}

/** 一覧を読み込めなかったときの行 */
export function ErrorRow({
    subject,
    onRetry,
    isRetrying,
}: {
    subject: string
    onRetry: () => void
    isRetrying: boolean
}) {
    const isOnline = useOnline()
    return (
        <div role="alert" className="flex min-h-16 items-center gap-3 px-4 py-3 lg:px-5">
            <p className="min-w-0 flex-1 text-phrase text-[13px] leading-relaxed text-ink-soft">
                {isOnline
                    ? `${subject}を読み込めませんでした。`
                    : `オフラインのため、${subject}を読み込めません。`}
            </p>
            <Button
                variant="secondary"
                size="sm"
                onClick={onRetry}
                loading={isRetrying}
                icon={<LuRotateCw aria-hidden />}
            >
                再読み込み
            </Button>
        </div>
    )
}
