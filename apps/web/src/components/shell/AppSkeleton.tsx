import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'

// ログイン確認中の画面。サーバーでも描くため、画面幅の判定は CSS だけで行う。
// 大きさは本物の骨格（サイドバー・ヘッダー・下部ナビ）と揃えて、切り替わりで動かないようにする
export function AppSkeleton() {
  return (
    <SkeletonRegion className="min-h-dvh lg:flex">
      <div className="hidden h-dvh w-64 shrink-0 flex-col gap-5 border-r border-line bg-paper-sunken px-3 pb-3 pt-5 lg:flex">
        <Skeleton className="mx-2 h-7 w-28" />
        <Skeleton className="h-14" />
        <div className="space-y-2">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
        <Skeleton className="h-13 rounded-full" />
        <Skeleton className="mt-auto h-12" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[430px] px-4 pt-[env(safe-area-inset-top)] lg:max-w-[calc(60rem+5rem)] lg:px-10 lg:pt-8">
          <div className="flex h-14 items-center justify-between lg:hidden">
            <Skeleton className="h-8 w-32 rounded-full" />
            <Skeleton className="size-8 rounded-full" />
          </div>
          <Skeleton className="mb-8 hidden h-8 w-40 lg:block" />
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <Skeleton className="h-24 rounded-card" />
              <Skeleton className="h-24 rounded-card" />
              <Skeleton className="h-24 rounded-card" />
            </div>
            <Skeleton className="h-40 rounded-card" />
            <Skeleton className="h-20 rounded-card" />
            <Skeleton className="h-20 rounded-card" />
          </div>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:hidden">
        <Skeleton className="mx-auto h-16 max-w-[406px] rounded-full" />
      </div>
    </SkeletonRegion>
  )
}
