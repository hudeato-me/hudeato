import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'

/** 問題を作っている間の場所取り。出題画面と同じ大きさにする */
export function QuizSkeleton() {
    return (
        <SkeletonRegion
            label="問題を用意しています"
            className="flex h-[calc(100dvh_-_var(--immersive-pad-top)_-_var(--immersive-pad-bottom))] flex-col gap-4 lg:mx-auto lg:max-w-[66rem]"
        >
            <Skeleton className="h-11 shrink-0" />
            <div className="flex min-h-0 flex-1 flex-col gap-4 lg:my-auto lg:max-h-[32rem] lg:flex-row lg:gap-8">
                <Skeleton className="min-h-48 flex-1 rounded-card" />
                <div className="flex shrink-0 flex-col justify-center gap-2 lg:w-[26rem]">
                    <Skeleton className="h-16 rounded-card" />
                    <Skeleton className="h-16 rounded-card" />
                    <Skeleton className="h-16 rounded-card" />
                    <Skeleton className="h-16 rounded-card" />
                    <div className="h-13" />
                </div>
            </div>
        </SkeletonRegion>
    )
}
