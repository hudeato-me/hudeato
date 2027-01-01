import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useCapture } from '~/components/shell/capture-context'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { parseCaptureParams, toCaptureSeed } from '~/lib/capture/draft'
import { useContentContext } from '~/lib/content-context'

// どこからでも言葉を持ち込める入口。共有メニュー（manifest の share_target）もここへ来る。
// ホームへ移り、その上に集める面を開く
export const Route = createFileRoute('/_content/capture')({
  ssr: false,
  validateSearch: parseCaptureParams,
  component: CapturePage,
})

function CapturePage() {
  const params = Route.useSearch()
  const navigate = useNavigate()
  const { openCapture } = useCapture()
  const { selectedWordSetId, wordSets, isWordSetsLoading } = useContentContext()
  // セットが選ばれる前に開くと、集める先が決まらない
  const isReady = !!selectedWordSetId || (!isWordSetsLoading && wordSets.length === 0)
  const openRef = useRef(openCapture)
  openRef.current = openCapture
  const hasOpenedRef = useRef(false)

  useEffect(() => {
    if (!isReady || hasOpenedRef.current) return
    hasOpenedRef.current = true
    const seed = toCaptureSeed(params)
    // 移ったあとに開く。開き直しや再読み込みで、同じ内容がもう一度出ないようにする
    void navigate({ to: '/dashboard', replace: true }).then(() =>
      openRef.current({ text: seed.text, source: seed.source }),
    )
  }, [isReady, params, navigate])

  return (
    <SkeletonRegion className="mx-auto max-w-[30rem] space-y-3 pt-4">
      <Skeleton className="h-10 w-40" />
      <Skeleton className="h-24 rounded-card" />
    </SkeletonRegion>
  )
}
