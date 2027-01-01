import { LayoutGroup, motion } from 'motion/react'
import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { LuPlus, LuSearch, LuX } from 'react-icons/lu'
import { HapticOverlay } from '~/components/ui/haptic'
import { IconButton } from '~/components/ui/IconButton'
import { ModalLayer, useModalInstant } from '~/components/ui/ModalLayer'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useIsDesktop } from '~/hooks/use-media-query'
import { useSearchWords } from '~/hooks/use-words'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import {
  chromeTransition,
  DURATION,
  EASE_OUT,
  OFFSET,
  SPRING_SNAP,
  TRANSITION,
} from '~/lib/motion'
import { useCapture } from './capture-context'

const SEARCH_DEBOUNCE_MS = 150

// 大きさは変えず、出てくる向きから少しだけ動かす。キーボードで開けば動かさない
const panelVariants = {
  closed: (motionStyle: PanelMotion) => ({ opacity: 0, y: motionStyle.from }),
  open: ({ instant }: PanelMotion) => ({
    opacity: 1,
    y: 0,
    transition: instant
      ? TRANSITION.instant
      : { duration: DURATION.paletteEnter, ease: EASE_OUT },
  }),
  exit: ({ instant, from }: PanelMotion) => ({
    opacity: 0,
    y: from / 2,
    transition: instant ? TRANSITION.instant : TRANSITION.exit,
  }),
}

interface PanelMotion {
  instant: boolean
  from: number
}

/** 選択中のセットから言葉を探す。無ければそのまま集められる。 */
export function SearchOverlay({
  open,
  onClose,
  wordSetId,
}: {
  open: boolean
  onClose: () => void
  wordSetId: string | null
}) {
  return (
    <ModalLayer
      open={open}
      onClose={onClose}
      aria-label="言葉を検索"
      className="items-stretch justify-center lg:items-start lg:px-6 lg:pt-[12vh]"
    >
      <SearchPanel onClose={onClose} wordSetId={wordSetId} />
    </ModalLayer>
  )
}

function SearchPanel({ onClose, wordSetId }: { onClose: () => void; wordSetId: string | null }) {
  const listId = useId()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const { openCapture, openWord } = useCapture()
  const isDesktop = useIsDesktop()
  const instant = useModalInstant()
  const panelMotion = { instant, from: isDesktop ? -OFFSET.palette : OFFSET.palette }

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])

  const { data, isError } = useSearchWords(
    wordSetId ?? '',
    debouncedQuery,
    !!wordSetId && debouncedQuery.length > 0,
  )
  const trimmed = query.trim()
  const results = trimmed && debouncedQuery ? (data ?? []) : []
  const isSearching = !!trimmed && !!wordSetId && !isError && (!data || !debouncedQuery)
  // 同じ言葉を集めていれば、集め直す選択肢は出さない
  const hasExactMatch = results.some(
    (item) => item.text.normalize('NFC').toLowerCase() === trimmed.normalize('NFC').toLowerCase(),
  )
  const canCapture = !!trimmed && !hasExactMatch
  const optionCount = results.length + (canCapture ? 1 : 0)
  const currentIndex = Math.min(activeIndex, Math.max(optionCount - 1, 0))
  const optionId = (index: number) => `${listId}-${index}`

  const choose = (index: number) => {
    if (index < 0 || index >= optionCount) return
    haptic('medium')
    onClose()
    const item = results[index]
    if (item) openWord(item.id)
    else openCapture({ text: trimmed })
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (optionCount === 0) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = (currentIndex + step + optionCount) % optionCount
      setActiveIndex(next)
      document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(currentIndex)
    }
  }

  const optionClass = (index: number) =>
    cn(
      'relative isolate flex min-h-14 w-full items-center gap-3 rounded-control px-4 py-2.5 text-left active:bg-wash',
      index === currentIndex && 'text-ink',
    )

  // 選んでいる行の下を滑る面（広い画面だけ）。検索語が変わったら滑らせずに置き直す
  const highlight = (index: number) =>
    index === currentIndex && (
      <motion.span
        layoutId="search-active"
        aria-hidden="true"
        transition={chromeTransition(SPRING_SNAP)}
        className="absolute inset-0 -z-10 hidden rounded-control bg-wash lg:block"
      />
    )

  return (
    <motion.div
      variants={panelVariants}
      custom={panelMotion}
      // スマホは入力欄を親指の届く下に置く
      className="relative flex min-h-0 w-full flex-col-reverse bg-paper lg:max-h-[70vh] lg:max-w-[560px] lg:flex-col lg:self-start lg:overflow-hidden lg:rounded-card lg:shadow-overlay"
    >
      <div className="flex shrink-0 items-center gap-1 border-t border-line px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 lg:border-b lg:border-t-0 lg:pb-3">
        <div className="relative flex min-w-0 flex-1 items-center">
          <LuSearch aria-hidden className="pointer-events-none absolute left-4 text-ink-muted" />
          <input
            data-autofocus
            type="search"
            role="combobox"
            aria-label="言葉を検索"
            aria-expanded={optionCount > 0}
            aria-controls={listId}
            aria-activedescendant={optionCount > 0 ? optionId(currentIndex) : undefined}
            aria-autocomplete="list"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="言葉を検索"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleKeyDown}
            className="h-12 w-full rounded-full bg-wash pl-11 pr-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-accent/60 [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
        <IconButton label="検索を閉じる" icon={<LuX />} onClick={onClose} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)] lg:pt-2">
        {/* スマホは結果を入力欄の側（下）に寄せる。件数が多ければ上へ伸びてスクロールする */}
        <div className="flex min-h-full flex-col justify-end">
        {!trimmed && (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">
            集めた言葉を探します。まだ無い言葉は、そのまま集められます。
          </p>
        )}
        {isError && (
          <p role="alert" className="px-4 py-3 text-sm text-danger">
            検索できませんでした。通信環境を確認して、もう一度お試しください。
          </p>
        )}
        {isSearching && results.length === 0 && (
          <SkeletonRegion label="検索しています" className="space-y-2 pb-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </SkeletonRegion>
        )}
        <LayoutGroup id={`search-${debouncedQuery}`}>
        <ul id={listId} role="listbox" aria-label="検索結果" className="space-y-0.5">
          {results.map((item, index) => (
            <li
              key={item.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === currentIndex}
              onPointerMove={(event) => {
                if (event.pointerType === 'mouse') setActiveIndex(index)
              }}
            >
              <button
                type="button"
                tabIndex={-1}
                onClick={() => choose(index)}
                className={optionClass(index)}
              >
                {highlight(index)}
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate font-word text-lg">{item.text}</span>
                    {item.meanings[0]?.partOfSpeech && (
                      <span className="shrink-0 text-xs text-ink-muted">
                        {item.meanings[0].partOfSpeech}
                      </span>
                    )}
                    {item.isMastered && (
                      <span className="shrink-0 text-xs text-success">覚えた</span>
                    )}
                  </span>
                  <span className="block truncate text-[13px] text-ink-muted">
                    {item.meanings[0]?.meaning ?? '意味は未登録'}
                  </span>
                </span>
                <HapticOverlay />
              </button>
            </li>
          ))}
          {canCapture && (
            <li
              id={optionId(results.length)}
              role="option"
              aria-selected={results.length === currentIndex}
              onPointerMove={(event) => {
                if (event.pointerType === 'mouse') setActiveIndex(results.length)
              }}
            >
              <button
                type="button"
                tabIndex={-1}
                onClick={() => choose(results.length)}
                className={optionClass(results.length)}
              >
                {highlight(results.length)}
                <LuPlus aria-hidden className="shrink-0 text-lg text-accent" />
                <span className="min-w-0 flex-1 truncate text-sm">
                  「<span className="font-word text-base">{trimmed}</span>」を集める
                </span>
                <HapticOverlay />
              </button>
            </li>
          )}
        </ul>
        </LayoutGroup>
        </div>
      </div>
    </motion.div>
  )
}
