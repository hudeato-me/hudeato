import { useEffect, useRef } from 'react'
import { Button } from './Button'

export interface LoadMoreProps {
  hasMore: boolean
  isLoading: boolean
  /** 直前の読み込みが失敗した。自動では繰り返さず、ボタンで頼む */
  isError?: boolean
  onLoadMore: () => void
}

/** 一覧の末尾。近づいたら続きを読み、キーボードや読み上げではボタンで読める */
export function LoadMore({ hasMore, isLoading, isError = false, onLoadMore }: LoadMoreProps) {
  const ref = useRef<HTMLDivElement>(null)
  const loadRef = useRef(onLoadMore)
  loadRef.current = onLoadMore

  useEffect(() => {
    const element = ref.current
    if (!element || !hasMore || isLoading || isError) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadRef.current()
      },
      // 画面1枚ぶん手前から読み始め、待ち時間を見せない
      { rootMargin: '0px 0px 100% 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasMore, isLoading, isError])

  if (!hasMore) return null
  return (
    <div ref={ref} className="flex justify-center py-4">
      <Button variant="ghost" loading={isLoading} loadingLabel="読み込んでいます" onClick={onLoadMore}>
        {isError ? 'もう一度読み込む' : '続きを読み込む'}
      </Button>
    </div>
  )
}
